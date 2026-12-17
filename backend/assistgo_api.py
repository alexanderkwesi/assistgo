"""AssistGo API: bcrypt passwords, JWT on every data endpoint, 5-try login lock.
Setup:  pip install fastapi uvicorn bcrypt pyjwt "pydantic[email]" "psycopg[binary,pool]"
        env: DATABASE_URL (Supabase), AG_SECRET, AG_ORIGINS, AG_ADMIN_CODE, FLW_SECRET_KEY, FLW_SECRET_HASH, AG_API_URL, AG_FRONTEND, AG_GBP_NGN
        export AG_SECRET=$(python -c "import secrets;print(secrets.token_urlsafe(48))")
        export AG_ORIGINS=https://your-frontend.example
        uvicorn assistgo_api:app --port 8000   (serve behind HTTPS)"""
import os, re, time, json, secrets, hashlib
import bcrypt, jwt
import psycopg

from db_schema import init_db, load_env
load_env()                              # backend/.env
from fastapi import FastAPI, Depends, HTTPException
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, EmailStr

if not os.environ.get("AG_SECRET"):
    raise SystemExit("AG_SECRET is not set. Put AG_SECRET=<random string> in backend/.env")
SECRET = os.environ["AG_SECRET"]          # required, no default
ORIGINS = os.getenv("AG_ORIGINS", "http://localhost:5500,http://127.0.0.1:5500").split(",")
MAX_TRIES, LOCK_SECS, TOKEN_MIN, RESET_MIN = 5, 900, 30, 30
KINDS = {"events", "tasks", "notes", "calls"}
PW = re.compile(r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$")
DUMMY = bcrypt.hashpw(b"x", bcrypt.gensalt())

db = init_db()          # connects to Supabase Postgres and creates the tables from schema.sql

app = FastAPI(docs_url=None, redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST", "PATCH", "DELETE"],
                   allow_headers=["Authorization", "Content-Type"])
bearer = HTTPBearer()
hits = {}

@app.middleware("http")
async def guard(request, call_next):
    ip, now = request.client.host, time.time()
    q = [t for t in hits.get(ip, []) if now - t < 60] + [now]
    hits[ip] = q
    if len(q) > 60:                                   # 60 requests/min/IP
        return JSONResponse({"detail": "Too many requests"}, 429)
    db.begin()                                        # one database connection per request
    try:
        r = await call_next(request)
    finally:
        db.end()                                      # rolls back anything not committed
    r.headers.update({"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
                      "Strict-Transport-Security": "max-age=31536000"})
    return r

class Reg(BaseModel): name: str; email: EmailStr; password: str
class Login(BaseModel): email: EmailStr; password: str
class Forgot(BaseModel): email: EmailStr
class Reset(BaseModel): token: str; password: str
class Item(BaseModel): body: dict

def make_token(uid):
    now = int(time.time())
    return jwt.encode({"sub": str(uid), "iat": now, "exp": now + TOKEN_MIN * 60, "jti": secrets.token_hex(8)},
                      SECRET, algorithm="HS256")

def current(c: HTTPAuthorizationCredentials = Depends(bearer)):
    try:
        uid = int(jwt.decode(c.credentials, SECRET, algorithms=["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Invalid or expired token")
    if not db.execute("select 1 from users where id=? and suspended=0", (uid,)).fetchone():
        raise HTTPException(401, "Invalid or expired token")
    return uid

@app.post("/auth/register", status_code=201)
def register(b: Reg):
    if not PW.match(b.password):
        raise HTTPException(422, "Use 10+ characters with upper case, lower case and a number")
    try:
        db.execute("insert into users(email,name,pw) values(?,?,?)",
                   (b.email.lower(), b.name.strip()[:80], bcrypt.hashpw(b.password.encode(), bcrypt.gensalt(12))))
        db.commit()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "An account with this email already exists")
    return {"ok": True}

@app.post("/auth/login")
def login(b: Login):
    u = db.execute("select id,name,pw,fails,locked_until from users where email=? and suspended=0", (b.email.lower(),)).fetchone()
    now = time.time()
    if u and u[4] > now:
        raise HTTPException(429, f"Locked. Try again in {int((u[4] - now) / 60) + 1} min")
    ok = bcrypt.checkpw(b.password.encode(), u[2] if u else DUMMY)   # constant-ish time for unknown emails
    if not (u and ok):
        if u:
            f = u[3] + 1
            lock = now + LOCK_SECS if f >= MAX_TRIES else 0
            db.execute("update users set fails=?, locked_until=? where id=?", (0 if lock else f, lock, u[0]))
            db.commit()
            if lock:
                raise HTTPException(429, "Too many attempts. Account locked for 15 minutes")
            raise HTTPException(401, f"Wrong email or password. {MAX_TRIES - f} attempts left")
        raise HTTPException(401, "Wrong email or password")
    db.execute("update users set fails=0, locked_until=0 where id=?", (u[0],))
    db.commit()
    ur = user_row(u[0])
    return {"access_token": make_token(u[0]), "token_type": "bearer", "name": u[1], "role": ur["role"], "tier": ur["tier"]}

@app.post("/auth/forgot")
def forgot(b: Forgot):
    code = secrets.token_urlsafe(16)
    db.execute("update users set reset_hash=?, reset_exp=? where email=?",
               (hashlib.sha256(code.encode()).hexdigest(), time.time() + RESET_MIN * 60, b.email.lower()))
    db.commit()
    print(f"[reset code for {b.email}] {code}")   # replace with your email provider
    return {"ok": True}                            # same reply whether or not the account exists

@app.post("/auth/reset")
def reset(b: Reset):
    if not PW.match(b.password):
        raise HTTPException(422, "Use 10+ characters with upper case, lower case and a number")
    h = hashlib.sha256(b.token.encode()).hexdigest()
    u = db.execute("select id from users where reset_hash=? and reset_exp>?", (h, time.time())).fetchone()
    if not u:
        raise HTTPException(400, "Reset code is invalid or expired")
    db.execute("update users set pw=?, reset_hash=null, reset_exp=0, fails=0, locked_until=0 where id=?",
               (bcrypt.hashpw(b.password.encode(), bcrypt.gensalt(12)), u[0]))
    db.commit()
    return {"ok": True}

@app.get("/me")
def me(uid: int = Depends(current)):
    u = user_row(uid)
    return {"name": u["name"], "email": u["email"], "role": u["role"], "tier": u["tier"], "expires": u["exp"]}

def kind_ok(k, uid):
    if k not in KINDS:
        raise HTTPException(404, "Unknown collection")
    t = user_row(uid)["tier"]
    if k == "calls" and RANK[t] < 1:
        raise HTTPException(402, "Upgrade to Business to use call records")

@app.get("/data/{kind}")
def list_items(kind: str, uid: int = Depends(current)):
    kind_ok(kind, uid)
    rows = db.execute("select id,body from items where uid=? and kind=? order by ts desc", (uid, kind)).fetchall()
    return [{"id": i, **b} for i, b in rows]

@app.post("/data/{kind}", status_code=201)
def add_item(kind: str, it: Item, uid: int = Depends(current)):
    kind_ok(kind, uid)
    if user_row(uid)["tier"] == "free" and kind in FREE_CAP:
        n = db.execute("select count(*) from items where uid=? and kind=?", (uid, kind)).fetchone()[0]
        if n >= FREE_CAP[kind]:
            raise HTTPException(402, f"Free plan limit reached ({FREE_CAP[kind]}). Upgrade for unlimited")
    raw = json.dumps(it.body)
    if len(raw) > 20000:
        raise HTTPException(413, "Item too large")
    cur = db.execute("insert into items(uid,kind,body,ts) values(?,?,?::jsonb,?) returning id", (uid, kind, raw, time.time()))
    iid = cur.fetchone()[0]
    db.commit()
    return {"id": iid}

@app.delete("/data/{kind}/{iid}")
def del_item(kind: str, iid: int, uid: int = Depends(current)):
    kind_ok(kind, uid)
    db.execute("delete from items where id=? and uid=? and kind=?", (iid, uid, kind))
    db.commit()
    return {"ok": True}


# ---------------- plans, roles, admin, Flutterwave ----------------
import urllib.request
from typing import Optional
from fastapi.responses import RedirectResponse
from fastapi import Request

RANK = {"free": 0, "business": 1, "full": 2}
FREE_CAP = {"events": 5, "tasks": 10, "notes": 10}
PRICE_GBP = {"business": 12.99, "full": 24.99}
GBP_NGN = float(os.getenv("AG_GBP_NGN", "1800"))        # update from a live rate; the server is the price authority
FLW_KEY, FLW_HASH = os.environ.get("FLW_SECRET_KEY", ""), os.environ.get("FLW_SECRET_HASH", "******")
API_URL, FRONTEND = os.getenv("AG_API_URL", "http://localhost:8900"), os.getenv("AG_FRONTEND", "http://localhost:5500")
ADMIN_CODE = os.environ.get("AG_ADMIN_CODE", "")

def eff_tier(role, tier, exp):
    if role == "admin": return "full"
    return tier if tier != "free" and exp > time.time() else "free"

def user_row(uid):
    r = db.execute("select id,name,email,role,tier,tier_exp,suspended from users where id=?", (uid,)).fetchone()
    return {"id": r[0], "name": r[1], "email": r[2], "role": r[3], "tier": eff_tier(r[3], r[4], r[5]), "exp": r[5], "suspended": r[6]}

def need_role(*roles):
    def dep(uid: int = Depends(current)):
        u = user_row(uid)
        if u["role"] not in roles:
            raise HTTPException(403, "Not allowed")
        return u
    return dep

class RegAdmin(Reg): code: str
class Patch(BaseModel):
    role: Optional[str] = None
    tier: Optional[str] = None
    suspended: Optional[bool] = None
    days: int = 31
class Checkout(BaseModel): tier: str; currency: str = "GBP"

@app.post("/auth/register-admin", status_code=201)
def register_admin(b: RegAdmin):
    if not ADMIN_CODE or not secrets.compare_digest(b.code, ADMIN_CODE):
        raise HTTPException(403, "Invalid admin invite code")
    register(b)
    db.execute("update users set role='admin' where email=?", (b.email.lower(),))
    db.commit()
    return {"ok": True}

@app.get("/admin/users")
def admin_users(me=Depends(need_role("admin", "manager"))):
    rows = db.execute("select id,name,email,role,tier,tier_exp,suspended from users order by id").fetchall()
    return [{"id": r[0], "name": r[1], "email": r[2], "role": r[3], "tier": eff_tier(r[3], r[4], r[5]), "suspended": r[6]} for r in rows]

@app.patch("/admin/users/{uid}")
def admin_edit(uid: int, b: Patch, me=Depends(need_role("admin"))):
    if uid == me["id"] and ((b.role and b.role != "admin") or b.suspended):
        raise HTTPException(400, "You cannot demote or suspend yourself")
    if b.role is not None:
        if b.role not in ("member", "manager", "admin"): raise HTTPException(422, "Unknown role")
        db.execute("update users set role=? where id=?", (b.role, uid))
    if b.tier is not None:
        if b.tier not in RANK: raise HTTPException(422, "Unknown plan")
        db.execute("update users set tier=?, tier_exp=? where id=?", (b.tier, time.time() + max(1, min(b.days, 366)) * 86400, uid))
    if b.suspended is not None:
        db.execute("update users set suspended=? where id=?", (int(b.suspended), uid))
    db.commit()
    return {"ok": True}

@app.delete("/admin/users/{uid}")
def admin_delete(uid: int, me=Depends(need_role("admin"))):
    if uid == me["id"]: raise HTTPException(400, "You cannot delete yourself")
    db.execute("delete from items where uid=?", (uid,)); db.execute("delete from users where id=?", (uid,)); db.commit()
    return {"ok": True}

def price(tier, cur):
    return round(PRICE_GBP[tier], 2) if cur == "GBP" else int(round(PRICE_GBP[tier] * GBP_NGN, -2))

@app.get("/billing/prices")
def prices():
    return {"gbp": PRICE_GBP, "rate": GBP_NGN, "ngn": {t: price(t, "NGN") for t in PRICE_GBP}}

def flw(method, path, body=None):
    req = urllib.request.Request("https://api.flutterwave.com/v3" + path, method=method,
        data=json.dumps(body).encode() if body else None,
        headers={"Authorization": "Bearer " + FLW_KEY, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)

@app.post("/billing/checkout")
def checkout(b: Checkout, uid: int = Depends(current)):
    if b.tier not in PRICE_GBP or b.currency not in ("GBP", "NGN"): raise HTTPException(422, "Bad plan or currency")
    u, ref, amt = user_row(uid), "ag_" + secrets.token_urlsafe(12), price(b.tier, b.currency)
    db.execute("insert into tx(ref,uid,tier,amount,currency,status) values(?,?,?,?,?,'pending')", (ref, uid, b.tier, amt, b.currency)); db.commit()
    body = {"tx_ref": ref, "amount": amt, "currency": b.currency, "redirect_url": API_URL + "/billing/return",
            "customer": {"email": u["email"], "name": u["name"]}, "meta": {"uid": uid, "tier": b.tier},
            "customizations": {"title": "AssistGo " + b.tier.title(), "description": "31 days of access"}}
    plan = os.getenv(f"AG_PLAN_{b.tier}_{b.currency}".upper())      # optional Flutterwave payment plan for auto-renewal
    if plan: body["payment_plan"] = plan
    try: return {"link": flw("POST", "/payments", body)["data"]["link"]}
    except Exception: raise HTTPException(502, "Payment provider unavailable")

def settle(tid):
    d = flw("GET", f"/transactions/{tid}/verify")["data"]          # never trust the redirect or webhook body alone
    t = db.execute("select uid,tier,amount,currency,status from tx where ref=?", (d["tx_ref"],)).fetchone()
    if not t: return False
    if t[4] == "paid": return True
    if d["status"] != "successful" or d["currency"] != t[3] or float(d["amount"]) < t[2] - 0.01: return False
    exp = db.execute("select tier_exp from users where id=?", (t[0],)).fetchone()[0]
    db.execute("update tx set status='paid', flw_id=? where ref=?", (str(tid), d["tx_ref"]))
    db.execute("update users set tier=?, tier_exp=? where id=?", (t[1], max(exp, time.time()) + 31 * 86400, t[0]))
    db.commit()
    return True

@app.get("/billing/return")
def billing_return(transaction_id: str = "", status: str = ""):
    ok = False
    if status == "successful" and transaction_id:
        try: ok = settle(transaction_id)
        except Exception: ok = False
    return RedirectResponse(FRONTEND + ("#billing-ok" if ok else "#billing-failed"))

@app.post("/billing/webhook")
async def webhook(request: Request):
    if not FLW_HASH or not secrets.compare_digest(request.headers.get("verif-hash", ""), FLW_HASH):
        raise HTTPException(401, "Bad signature")
    ev = await request.json()
    if ev.get("event") == "charge.completed" and ev.get("data", {}).get("id"):
        try: settle(ev["data"]["id"])
        except Exception: raise HTTPException(500, "Verify failed")   # Flutterwave retries
    return {"ok": True}



if __name__ == '__main__':
    import uvicorn  # type: ignore[import-not-found]
    uvicorn.run("assistgo_api:app", host="127.0.0.1", port=8900, reload=True)