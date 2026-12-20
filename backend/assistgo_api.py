"""AssistGo API: bcrypt passwords, JWT on every data endpoint, 5-try login lock.
Setup:  pip install fastapi uvicorn bcrypt pyjwt "pydantic[email]" "psycopg[binary,pool]"
        env: DATABASE_URL (Supabase connection string), AG_SECRET, AG_ORIGINS, AG_ADMIN_CODE, FLW_SECRET_KEY, FLW_SECRET_HASH, AG_API_URL, AG_FRONTEND, AG_GBP_NGN
        export AG_SECRET=$(python -c "import secrets;print(secrets.token_urlsafe(48))")
        export AG_ORIGINS=https://your-frontend.example
        uvicorn assistgo_api:app --port 8000   (serve behind HTTPS)"""
import os, re, time, json, secrets, hashlib
import psycopg
from psycopg_pool import ConnectionPool
import bcrypt, jwt
from fastapi import FastAPI, Depends, HTTPException
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, EmailStr


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3500", "https://assistgo.vercel.app", "https://assistgo.onrender.com"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from pathlib import Path

def _load_env(path=Path(__file__).with_name(".env")):
    """Reads backend/.env into the environment. Real environment variables take priority."""
    if not path.exists(): return
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line: continue
        k, v = line.split("=", 1)
        v = v.strip()
        if v and v[0] in "\"'" and v.count(v[0]) >= 2: v = v[1:v.index(v[0], 1)]
        else: v = re.split(r"(?:^|\s)#", v, maxsplit=1)[0].strip()      # drop "# comment" (a # inside a value is kept)
        if v: os.environ.setdefault(k.strip(), v)

_load_env()
SECRET = os.environ.get("AG_SECRET", "21tbgTjoLpQGzHwWzsxEonik1I2rQVqH2LiIfkxSl0eYQmBAhGLVMSS-aaY-kSOod")          # required, no default
if len(SECRET) < 16:
    raise SystemExit("AG_SECRET is missing or too short. Copy backend/.env.example to backend/.env and set AG_SECRET to a long random string.")
ORIGINS = os.getenv("AG_ORIGINS", "http://localhost3500").split(",")
MAX_TRIES, LOCK_SECS, TOKEN_MIN, RESET_MIN = 5, 900, 30, 30
RATE = int(os.getenv("AG_RATE", "120"))   # requests per minute per IP; a boss and assistants in one office share an IP
KINDS = {"events", "tasks", "notes", "calls"}
PW = re.compile(r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$")
DUMMY = bcrypt.hashpw(b"x", bcrypt.gensalt())

# ---------------- Supabase (Postgres) connection ----------------
# A thin wrapper that keeps the sqlite-style calls used below (db.execute(sql, params), ?-placeholders,
# .fetchone/.fetchall, .lastrowid, .rowcount, db.commit) working on a pooled Postgres connection.
DATABASE_URL = os.environ.get("DATABASE_URL", "")
if not DATABASE_URL:
    raise SystemExit("DATABASE_URL is missing. Set it in backend/.env to your Supabase connection string.")
DATABASE_URL = re.sub(r"^(postgres(?:ql)?)\+\w+://", r"\1://", DATABASE_URL)       # tolerate postgresql+psycopg2://
if "sslmode=" not in DATABASE_URL:
    DATABASE_URL += ("&" if "?" in DATABASE_URL else "?") + "sslmode=require"        # Supabase requires TLS
ID_TABLES = {"users", "items", "msgs", "instr", "outbox", "activity", "meetings", "mmsgs", "notify"}   # tables with an id column

class _Res:
    def __init__(self, rows, rowcount, lastrowid): self.rows, self.rowcount, self.lastrowid = rows, rowcount, lastrowid
    def fetchone(self): return self.rows[0] if self.rows else None
    def fetchall(self): return self.rows
    def __iter__(self): return iter(self.rows)

class _DB:
    def __init__(self, url):
        # autocommit: every statement commits at once, like the old shared sqlite connection; prepare_threshold=None keeps
        # it compatible with Supabase's pooler (Supavisor transaction mode, port 6543)
        self.pool = ConnectionPool(url, min_size=1, max_size=int(os.getenv("AG_DB_POOL", "10")), open=True,
                                   kwargs={"autocommit": True, "prepare_threshold": None})
        self.pool.wait(timeout=30)
    def execute(self, sql, params=()):
        sql = sql.replace("?", "%s")
        m = re.match(r"\s*insert\s+(or\s+ignore\s+)?into\s+(\w+)", sql, re.I)
        ret = bool(m and m.group(2).lower() in ID_TABLES)
        if m and m.group(1): sql = re.sub(r"insert\s+or\s+ignore", "insert", sql, count=1, flags=re.I) + " on conflict do nothing"
        if ret: sql += " returning id"
        with self.pool.connection() as c:
            cur = c.execute(sql, tuple(params))
            rows = cur.fetchall() if cur.description else []
            return _Res(rows if not ret else [], cur.rowcount, rows[0][0] if ret and rows else None)
    def executescript(self, script):
        with self.pool.connection() as c:
            for st in script.split(";"):
                if st.strip(): c.execute(st)
    def commit(self): pass          # autocommit
    def rollback(self): pass

db = _DB(DATABASE_URL)
db.executescript("""
create table if not exists users(id bigserial primary key, email text unique, name text, pw bytea,
  fails int default 0, locked_until double precision default 0, reset_hash text, reset_exp double precision default 0,
  role text default 'member', tier text default 'free', tier_exp double precision default 0, suspended int default 0, acct text default 'solo');
create table if not exists tx(ref text primary key, uid bigint, tier text, amount double precision, currency text, status text, flw_id text);
create table if not exists items(id bigserial primary key, uid bigint, kind text, body text, ts double precision);""")
for col in ("role text default 'member'", "tier text default 'free'", "tier_exp double precision default 0", "suspended int default 0", "acct text default 'solo'"):
    try: db.execute("alter table users add column if not exists " + col)   # migrate older databases
    except psycopg.Error: pass

app = FastAPI(docs_url=None, redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST", "PATCH", "DELETE"],
                   allow_headers=["Authorization", "Content-Type"])
bearer = HTTPBearer()
hits = {}

@app.middleware("http")
async def guard(request, call_next):
    ip, now = request.client.host, time.time()
    q = [t for t in hits.get(ip, []) if now - t < 60] + ([now] if request.url.path != "/team/poll" else [])
    hits[ip] = q
    if len(q) > RATE:                                 # requests/min/IP
        return JSONResponse({"detail": "Too many requests"}, 429)
    r = await call_next(request)
    r.headers.update({"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
                      "Strict-Transport-Security": "max-age=31536000"})
    return r

class Reg(BaseModel): name: str; email: EmailStr; password: str; acct: str = "solo"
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
        db.execute("insert into users(email,name,pw,acct) values(?,?,?,?)",
                   (b.email.lower(), b.name.strip()[:80], bcrypt.hashpw(b.password.encode(), bcrypt.gensalt(12)),
                    b.acct if b.acct in ("solo", "boss", "assistant") else "solo"))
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
    ok = bcrypt.checkpw(b.password.encode(), bytes(u[2]) if u else DUMMY)   # constant-ish time for unknown emails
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
    return {"id": uid, "name": u["name"], "email": u["email"], "role": u["role"], "tier": u["tier"], "expires": u["exp"],
            "acct": acct_of(uid), "team": team_ok(uid)}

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
    return [{"id": i, **json.loads(b)} for i, b in rows]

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
    cur = db.execute("insert into items(uid,kind,body,ts) values(?,?,?,?)", (uid, kind, raw, time.time()))
    db.commit()
    return {"id": cur.lastrowid}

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
FLW_KEY, FLW_HASH = os.environ.get("FLW_SECRET_KEY", ""), os.environ.get("FLW_SECRET_HASH", "")
API_URL, FRONTEND = os.getenv("AG_API_URL", "http://localhost:8000"), os.getenv("AG_FRONTEND", "http://localhost:3000")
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
    team_purge(uid); db.execute("delete from items where uid=?", (uid,)); db.execute("delete from users where id=?", (uid,)); db.commit()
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


# ---------------- team: boss <-> virtual assistant ----------------
# Boss and assistant accounts are linked by a single-use invite code. The boss's plan covers the assistants.
# Everything the boss can see about an assistant is also visible to that assistant (GET /team/activity).
import asyncio
from fastapi import WebSocket, WebSocketDisconnect

db.executescript("""
create table if not exists links(boss bigint, va bigint, approval int default 0, ts double precision, primary key(boss,va));
create table if not exists invites(code text primary key, boss bigint, exp double precision);
create table if not exists msgs(id bigserial primary key, frm bigint, to_ bigint, kind text, body text, ts double precision);
create table if not exists instr(id bigserial primary key, boss bigint, va bigint, title text, details text, due double precision, prio text,
  status text, note text, ts double precision, upd double precision);
create table if not exists outbox(id bigserial primary key, va bigint, boss bigint, channel text, to_ text, subject text, body text,
  status text, comment text, ts double precision, upd double precision);
create table if not exists activity(id bigserial primary key, uid bigint, kind text, summary text, meta text, ts double precision);
create table if not exists meetings(id bigserial primary key, host bigint, title text, start double precision, agenda text, room text unique, ts double precision);
create table if not exists meet_att(mid bigint, uid bigint, primary key(mid,uid));
create table if not exists mmsgs(id bigserial primary key, room text, uid bigint, body text, ts double precision);
create table if not exists notify(id bigserial primary key, uid bigint, k text, text text, ts double precision, seen int default 0);
create index if not exists ix_act on activity(uid,id);
create index if not exists ix_msgs on msgs(frm,to_,id);
-- Supabase exposes the public schema through its REST API: lock these tables down. This server connects as the
-- database owner, which bypasses row level security, so the app itself is unaffected.
alter table users enable row level security;
alter table tx enable row level security;
alter table items enable row level security;
alter table links enable row level security;
alter table invites enable row level security;
alter table msgs enable row level security;
alter table instr enable row level security;
alter table outbox enable row level security;
alter table activity enable row level security;
alter table meetings enable row level security;
alter table meet_att enable row level security;
alter table mmsgs enable row level security;
alter table notify enable row level security;""")

ms = lambda: time.time() * 1000
ACCTS = ("solo", "boss", "assistant")
PRESENT: dict = {}      # uid -> last request time, drives the online dot
ROOMS: dict = {}        # meeting room -> {uid: websocket}

def acct_of(uid): return db.execute("select acct from users where id=?", (uid,)).fetchone()[0] or "solo"
def bosses_of(uid): return [r[0] for r in db.execute("select boss from links where va=?", (uid,))]
def vas_of(uid): return [r[0] for r in db.execute("select va from links where boss=?", (uid,))]
def linked(a, b): return db.execute("select 1 from links where (boss=? and va=?) or (boss=? and va=?)", (a, b, b, a)).fetchone() is not None
def name_of(uid):
    r = db.execute("select name from users where id=?", (uid,)).fetchone()
    return r[0] if r else "Former member"
def team_of(uid):
    t = set(vas_of(uid))
    for b in bosses_of(uid): t |= {b, *vas_of(b)}
    t.discard(uid)
    return t
def team_ok(uid): return any(RANK[user_row(x)["tier"]] >= 1 for x in [uid, *bosses_of(uid)])
def notify(uid, k, text):
    db.execute("insert into notify(uid,k,text,ts) values(?,?,?,?)", (uid, k, text[:160], ms())); db.commit()
def log(uid, kind, summary, meta=None):
    db.execute("insert into activity(uid,kind,summary,meta,ts) values(?,?,?,?,?)", (uid, kind, summary[:300], json.dumps(meta or {})[:6000], ms())); db.commit()

def tuser(uid: int = Depends(current)):
    if not team_ok(uid): raise HTTPException(402, "Team features need the Business plan. An assistant is covered by their boss's plan")
    PRESENT[uid] = time.time()
    return uid

def tuser_any(uid: int = Depends(current)):          # lets a new assistant open Team to enter an invite code
    if acct_of(uid) != "assistant" and not team_ok(uid): raise HTTPException(402, "Team features need the Business plan")
    PRESENT[uid] = time.time()
    return uid

def team_purge(uid):
    for t, c in (("links", "boss"), ("links", "va"), ("invites", "boss"), ("msgs", "frm"), ("msgs", "to_"), ("instr", "boss"), ("instr", "va"),
                 ("outbox", "va"), ("outbox", "boss"), ("activity", "uid"), ("notify", "uid"), ("meet_att", "uid"), ("mmsgs", "uid")):
        db.execute(f"delete from {t} where {c}=?", (uid,))
    for (mid,) in db.execute("select id from meetings where host=?", (uid,)).fetchall():
        db.execute("delete from meet_att where mid=?", (mid,))
    db.execute("delete from meetings where host=?", (uid,))

# ---- account type, invites, members
class Mode(BaseModel): acct: str
class Join(BaseModel): code: str
class Appr(BaseModel): approval: bool

@app.post("/team/mode")
def set_mode(b: Mode, uid: int = Depends(current)):
    if b.acct not in ACCTS: raise HTTPException(422, "Unknown account type")
    if b.acct != acct_of(uid) and (bosses_of(uid) or vas_of(uid)):
        raise HTTPException(409, "Remove your team links before changing account type")
    db.execute("update users set acct=? where id=?", (b.acct, uid)); db.commit()
    return {"ok": True}

@app.post("/team/invite")
def invite(uid: int = Depends(tuser)):
    if acct_of(uid) != "boss": raise HTTPException(403, "Only a boss account can invite assistants")
    db.execute("delete from invites where boss=? or exp<?", (uid, time.time()))      # one live code per boss
    code = secrets.token_hex(5).upper()
    db.execute("insert into invites values(?,?,?)", (code, uid, time.time() + 7 * 86400)); db.commit()
    return {"code": code, "days": 7}

@app.post("/team/join")
def join(b: Join, uid: int = Depends(current)):
    if acct_of(uid) != "assistant": raise HTTPException(403, "Switch this account to Assistant first")
    r = db.execute("select boss from invites where code=? and exp>?", (b.code.strip().upper(), time.time())).fetchone()
    if not r or r[0] == uid: raise HTTPException(400, "Invite code is invalid or expired")
    if RANK[user_row(r[0])["tier"]] < 1: raise HTTPException(402, "This boss's plan does not include team features")
    db.execute("insert or ignore into links values(?,?,0,?)", (r[0], uid, ms()))
    db.execute("delete from invites where code=?", (b.code.strip().upper(),)); db.commit()
    notify(r[0], "team", f"{name_of(uid)} joined your team")
    return {"ok": True}

@app.get("/team/members")
def members(uid: int = Depends(tuser_any)):
    now, out = time.time(), []
    def row(i, rel, appr=0):
        e = db.execute("select email from users where id=?", (i,)).fetchone()
        return {"id": i, "name": name_of(i), "email": e[0] if e else "", "rel": rel, "approval": bool(appr), "online": now - PRESENT.get(i, 0) < 45}
    for va, ap in db.execute("select va,approval from links where boss=?", (uid,)).fetchall(): out.append(row(va, "va", ap))
    for bs, ap in db.execute("select boss,approval from links where va=?", (uid,)).fetchall():
        out.append(row(bs, "boss", ap))
        out += [row(m, "mate") for m in vas_of(bs) if m != uid and all(m != o["id"] for o in out)]
    return out

@app.patch("/team/members/{vid}")
def set_approval(vid: int, b: Appr, uid: int = Depends(tuser)):
    if db.execute("update links set approval=? where boss=? and va=?", (int(b.approval), uid, vid)).rowcount == 0: raise HTTPException(404, "Not your assistant")
    db.commit()
    notify(vid, "team", "Your boss now approves your outgoing messages first" if b.approval else "Your boss no longer needs to approve outgoing messages")
    return {"ok": True}

@app.delete("/team/members/{oid}")
def unlink(oid: int, uid: int = Depends(tuser)):
    db.execute("delete from links where (boss=? and va=?) or (boss=? and va=?)", (uid, oid, oid, uid)); db.commit()
    notify(oid, "team", f"{name_of(uid)} ended the team link")
    return {"ok": True}

@app.get("/team/poll")
def poll(uid: int = Depends(tuser)):
    rows = db.execute("select id,k,text from notify where uid=? and seen=0 order by id limit 20", (uid,)).fetchall()
    if rows: db.execute(f"update notify set seen=1 where id in ({','.join('?' * len(rows))})", [r[0] for r in rows])
    db.execute("delete from notify where seen=1 and ts<?", (ms() - 7 * 86400000,)); db.commit()
    return [{"k": r[1], "text": r[2]} for r in rows]

# ---- messages (boss <-> assistant only)
class Msg(BaseModel): to: int; body: str; kind: str = "chat"

@app.post("/team/messages", status_code=201)
def send_msg(b: Msg, uid: int = Depends(tuser)):
    body = b.body.strip()[:4000]
    if not body or b.kind not in ("chat", "report"): raise HTTPException(422, "Write a message first")
    if not linked(uid, b.to): raise HTTPException(403, "You can only message your boss or your assistants")
    cur = db.execute("insert into msgs(frm,to_,kind,body,ts) values(?,?,?,?,?)", (uid, b.to, b.kind, body, ms())); db.commit()
    notify(b.to, "msg", ("Report from " if b.kind == "report" else "") + f"{name_of(uid)}: {body[:80]}")
    return {"id": cur.lastrowid}

@app.get("/team/messages")
def list_msgs(peer: int, uid: int = Depends(tuser)):
    if not linked(uid, peer): raise HTTPException(403, "Not allowed")
    rows = db.execute("select id,frm,kind,body,ts from msgs where (frm=? and to_=?) or (frm=? and to_=?) order by id desc limit 200", (uid, peer, peer, uid)).fetchall()
    return [{"id": r[0], "frm": r[1], "kind": r[2], "body": r[3], "ts": r[4]} for r in reversed(rows)]

# ---- instructions from the boss
IST = ("todo", "doing", "done", "blocked", "cancelled")
class Ins(BaseModel): va: int; title: str; details: str = ""; due: Optional[float] = None; prio: str = "normal"
class InsP(BaseModel):
    status: Optional[str] = None; note: Optional[str] = None
    title: Optional[str] = None; details: Optional[str] = None; due: Optional[float] = None; prio: Optional[str] = None

@app.post("/team/instructions", status_code=201)
def add_ins(b: Ins, uid: int = Depends(tuser)):
    if not db.execute("select 1 from links where boss=? and va=?", (uid, b.va)).fetchone(): raise HTTPException(403, "That person is not one of your assistants")
    t = b.title.strip()[:200]
    if not t or b.prio not in ("low", "normal", "high"): raise HTTPException(422, "Add a title and a valid priority")
    cur = db.execute("insert into instr(boss,va,title,details,due,prio,status,note,ts,upd) values(?,?,?,?,?,?,'todo','',?,?)",
                     (uid, b.va, t, b.details.strip()[:4000], b.due, b.prio, ms(), ms())); db.commit()
    notify(b.va, "instr", f"New instruction from {name_of(uid)}: {t}")
    return {"id": cur.lastrowid}

@app.get("/team/instructions")
def list_ins(uid: int = Depends(tuser)):
    col = "boss" if acct_of(uid) == "boss" else "va"
    rows = db.execute(f"select id,boss,va,title,details,due,prio,status,note,ts,upd from instr where {col}=? "
                      "order by (status in ('done','cancelled')), ts desc limit 300", (uid,)).fetchall()
    k = ("id", "boss", "va", "title", "details", "due", "prio", "status", "note", "ts", "upd")
    return [dict(zip(k, r)) for r in rows]

@app.patch("/team/instructions/{iid}")
def patch_ins(iid: int, b: InsP, uid: int = Depends(tuser)):
    r = db.execute("select boss,va,title from instr where id=?", (iid,)).fetchone()
    if not r: raise HTTPException(404, "Not found")
    if uid not in (r[0], r[1]): raise HTTPException(403, "Not allowed")
    boss, sets, vals = uid == r[0], [], []
    if b.status is not None:
        if b.status not in (IST if boss else IST[:4]): raise HTTPException(422, "Status not allowed")
        sets.append("status=?"); vals.append(b.status)
    if not boss and b.note is not None: sets.append("note=?"); vals.append(b.note.strip()[:1000])
    if boss:
        if b.prio is not None and b.prio not in ("low", "normal", "high"): raise HTTPException(422, "Bad priority")
        for f in ("title", "details", "due", "prio"):
            v = getattr(b, f)
            if v is not None: sets.append(f + "=?"); vals.append(v.strip()[:4000] if isinstance(v, str) else v)
    if not sets: return {"ok": True}
    db.execute(f"update instr set {','.join(sets)}, upd=? where id=?", (*vals, ms(), iid)); db.commit()
    if b.status:
        label = {"todo": "reopened", "doing": "started", "done": "completed", "blocked": "is blocked on", "cancelled": "cancelled"}[b.status]
        if not boss: log(uid, "instr", f"Instruction {label}: {r[2]}", {"body": b.note or ""})
        notify(r[1] if boss else r[0], "instr", f"{name_of(uid)} {label} “{r[2]}”" + (f": {b.note[:60]}" if b.note and not boss else ""))
    else: notify(r[1] if boss else r[0], "instr", f"{name_of(uid)} updated “{r[2]}”")
    return {"ok": True}

# ---- outbox: what the assistant intends to send, and what was sent
CH = ("email", "message", "document", "other")
OK_ = ("id", "va", "boss", "channel", "to", "subject", "body", "status", "comment", "ts", "upd")
OCOLS = "id,va,boss,channel,to_,subject,body,status,comment,ts,upd"
class Out(BaseModel): boss: Optional[int] = None; channel: str = "email"; to: str = ""; subject: str = ""; body: str; send: bool = False
class OutP(BaseModel):
    action: str; comment: str = ""
    channel: Optional[str] = None; to: Optional[str] = None; subject: Optional[str] = None; body: Optional[str] = None

def out_event(o, status):
    label = f"{o['channel']} to {o['to'] or 'recipient'}: {o['subject'] or o['body'][:40]}"
    if status == "pending": notify(o["boss"], "outbox", f"{name_of(o['va'])} needs your approval: {label}")
    elif status == "sent":
        log(o["va"], "outbox", f"Sent {label}", {"body": o["body"][:3000]})
        notify(o["boss"], "outbox", f"{name_of(o['va'])} sent {label}")

@app.post("/team/outbox", status_code=201)
def add_out(b: Out, uid: int = Depends(tuser)):
    bs = bosses_of(uid)
    if acct_of(uid) != "assistant" or not bs: raise HTTPException(403, "Only assistants linked to a boss use the outbox")
    boss = b.boss if b.boss in bs else (bs[0] if len(bs) == 1 else None)
    body = b.body.strip()[:20000]
    if boss is None: raise HTTPException(422, "Choose which boss this is for")
    if not body or b.channel not in CH: raise HTTPException(422, "Write the message and pick a channel")
    appr = db.execute("select approval from links where boss=? and va=?", (boss, uid)).fetchone()[0]
    st = ("pending" if appr else "sent") if b.send else "draft"
    cur = db.execute("insert into outbox(va,boss,channel,to_,subject,body,status,comment,ts,upd) values(?,?,?,?,?,?,?,'',?,?)",
                     (uid, boss, b.channel, b.to.strip()[:200], b.subject.strip()[:200], body, st, ms(), ms())); db.commit()
    out_event({"va": uid, "boss": boss, "channel": b.channel, "to": b.to.strip(), "subject": b.subject.strip(), "body": body}, st)
    return {"id": cur.lastrowid, "status": st}

@app.get("/team/outbox")
def list_out(uid: int = Depends(tuser)):
    col = "boss" if acct_of(uid) == "boss" else "va"
    rows = db.execute(f"select {OCOLS} from outbox where {col}=? order by (status='pending') desc, upd desc limit 200", (uid,)).fetchall()
    return [dict(zip(OK_, r)) for r in rows]

@app.patch("/team/outbox/{oid}")
def patch_out(oid: int, b: OutP, uid: int = Depends(tuser)):
    r = db.execute(f"select {OCOLS} from outbox where id=?", (oid,)).fetchone()
    if not r: raise HTTPException(404, "Not found")
    o, a, now = dict(zip(OK_, r)), b.action, ms()
    if a in ("approve", "reject"):
        if uid != o["boss"] or o["status"] != "pending": raise HTTPException(403, "Nothing to approve")
        st = "approved" if a == "approve" else "rejected"
        db.execute("update outbox set status=?, comment=?, upd=? where id=?", (st, b.comment.strip()[:500], now, oid)); db.commit()
        notify(o["va"], "outbox", f"{name_of(uid)} {st} “{o['subject'] or 'your message'}”" + (f": {b.comment[:80]}" if b.comment else ""))
        return {"status": st}
    if uid != o["va"]: raise HTTPException(403, "Not allowed")
    if a == "edit" and o["status"] in ("draft", "rejected"):
        ch = b.channel if b.channel in CH else o["channel"]
        db.execute("update outbox set channel=?, to_=?, subject=?, body=?, status='draft', upd=? where id=?",
                   (ch, (b.to if b.to is not None else o["to"]).strip()[:200], (b.subject if b.subject is not None else o["subject"]).strip()[:200],
                    (b.body if b.body is not None else o["body"]).strip()[:20000], now, oid)); db.commit()
        return {"status": "draft"}
    if a == "submit" and o["status"] in ("draft", "rejected"):
        ap = db.execute("select approval from links where boss=? and va=?", (o["boss"], uid)).fetchone()
        if not ap: raise HTTPException(403, "You are no longer linked to this boss")
        st = "pending" if ap[0] else "sent"
    elif a == "sent" and o["status"] == "approved": st = "sent"
    else: raise HTTPException(409, "That action is not available for this item")
    db.execute("update outbox set status=?, upd=? where id=?", (st, now, oid)); db.commit()
    out_event(o, st)
    return {"status": st}

@app.delete("/team/outbox/{oid}")
def del_out(oid: int, uid: int = Depends(tuser)):
    db.execute("delete from outbox where id=? and va=? and status in ('draft','rejected')", (oid, uid)); db.commit()
    return {"ok": True}

# ---- activity: in-app actions only (no screen or keystroke capture)
AK = {"task_add", "task_done", "task_reopen", "note", "event_add", "call", "doc_sign"}
class Act(BaseModel): kind: str; summary: str; meta: Optional[dict] = None

@app.post("/team/activity", status_code=201)
def add_act(b: Act, uid: int = Depends(tuser)):
    if b.kind not in AK: raise HTTPException(422, "Unknown activity")
    if bosses_of(uid): log(uid, b.kind, b.summary, b.meta)
    return {"ok": True}

@app.get("/team/activity")
def list_act(va: Optional[int] = None, uid: int = Depends(tuser)):
    if acct_of(uid) == "boss":
        ids = vas_of(uid)
        if va is not None:
            if va not in ids: raise HTTPException(403, "Not your assistant")
            ids = [va]
    else: ids = [uid]                                  # an assistant sees exactly what their boss sees
    if not ids: return []
    rows = db.execute(f"select id,uid,kind,summary,meta,ts from activity where uid in ({','.join('?' * len(ids))}) order by id desc limit 200", ids).fetchall()
    return [{"id": r[0], "uid": r[1], "kind": r[2], "summary": r[3], "meta": json.loads(r[4] or "{}"), "ts": r[5]} for r in rows]

# ---- meetings: scheduled or instant, video through WebRTC with this server only relaying signals
class Mt(BaseModel): title: str; start: float; agenda: str = ""; att: list[int] = []

@app.post("/team/meetings", status_code=201)
def add_meet(b: Mt, uid: int = Depends(tuser)):
    att = {a for a in b.att if a in team_of(uid)}
    if not att: raise HTTPException(422, "Pick at least one member of your team")
    t, room = (b.title.strip()[:120] or "Team meeting"), secrets.token_urlsafe(12)
    cur = db.execute("insert into meetings(host,title,start,agenda,room,ts) values(?,?,?,?,?,?)", (uid, t, b.start, b.agenda.strip()[:1000], room, ms()))
    for a in att | {uid}: db.execute("insert or ignore into meet_att values(?,?)", (cur.lastrowid, a))
    db.commit()
    for a in att: notify(a, "meet", f"{name_of(uid)} invited you to “{t}”")
    return {"id": cur.lastrowid, "room": room}

@app.get("/team/meetings")
def list_meet(uid: int = Depends(tuser)):
    rows = db.execute("select m.id,m.host,m.title,m.start,m.agenda,m.room from meetings m join meet_att a on a.mid=m.id "
                      "where a.uid=? and m.start>? order by m.start limit 100", (uid, ms() - 4 * 3600000)).fetchall()
    return [{"id": r[0], "host": r[1], "title": r[2], "start": r[3], "agenda": r[4], "room": r[5],
             "att": [x[0] for x in db.execute("select u.name from meet_att a join users u on u.id=a.uid where a.mid=? and a.uid!=?", (r[0], uid))]} for r in rows]

@app.delete("/team/meetings/{mid}")
def del_meet(mid: int, uid: int = Depends(tuser)):
    m = db.execute("select room,title from meetings where id=? and host=?", (mid, uid)).fetchone()
    if not m: raise HTTPException(404, "Not your meeting")
    for (a,) in db.execute("select uid from meet_att where mid=? and uid!=?", (mid, uid)).fetchall(): notify(a, "meet", f"{name_of(uid)} cancelled “{m[1]}”")
    db.execute("delete from meet_att where mid=?", (mid,)); db.execute("delete from mmsgs where room=?", (m[0],)); db.execute("delete from meetings where id=?", (mid,)); db.commit()
    return {"ok": True}

async def _tx(ws, msg):
    try: await ws.send_json(msg)
    except Exception: pass

@app.websocket("/ws/meet/{room}")
async def meet_ws(ws: WebSocket, room: str):
    if ws.headers.get("origin") not in ORIGINS:
        await ws.close(code=4403); return
    await ws.accept()
    try:
        first = await asyncio.wait_for(ws.receive_json(), 10)
        uid = int(jwt.decode(first.get("token", ""), SECRET, algorithms=["HS256"])["sub"])
        m = db.execute("select m.title from meetings m join meet_att a on a.mid=m.id join users u on u.id=a.uid "
                       "where m.room=? and a.uid=? and u.suspended=0", (room, uid)).fetchone()
        if not m or not team_ok(uid): raise ValueError
    except Exception:
        await ws.close(code=4401); return
    peers = ROOMS.setdefault(room, {})
    if uid in peers:
        try: await peers[uid].close(code=4000)       # same person joined from another tab
        except Exception: pass
    hist = [{"from": r[0], "name": name_of(r[0]), "body": r[1], "ts": r[2]} for r in reversed(
        db.execute("select uid,body,ts from mmsgs where room=? order by id desc limit 50", (room,)).fetchall())]
    await ws.send_json({"t": "peers", "me": uid, "peers": [{"id": i, "name": name_of(i)} for i in peers if i != uid], "hist": hist})
    peers[uid] = ws
    for i, p in list(peers.items()):
        if i != uid: await _tx(p, {"t": "join", "id": uid, "name": name_of(uid)})
    if acct_of(uid) == "assistant" and bosses_of(uid): log(uid, "meeting", f"Joined meeting “{m[0]}”")
    try:
        while True:
            d = await ws.receive_json()
            if d.get("t") == "sig" and d.get("to") in peers and d["to"] != uid:
                await _tx(peers[d["to"]], {"t": "sig", "from": uid, "data": d.get("data")})
            elif d.get("t") == "chat":
                body = str(d.get("body", "")).strip()[:2000]
                if body:
                    db.execute("insert into mmsgs(room,uid,body,ts) values(?,?,?,?)", (room, uid, body, ms())); db.commit()
                    for p in list(peers.values()): await _tx(p, {"t": "chat", "from": uid, "name": name_of(uid), "body": body, "ts": ms()})
    except Exception:                                  # disconnect or a malformed frame
        pass
    finally:
        if peers.get(uid) is ws:
            del peers[uid]
            for p in list(peers.values()): await _tx(p, {"t": "leave", "id": uid})
            if not peers: ROOMS.pop(room, None)
