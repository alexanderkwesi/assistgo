"""AssistGo database layer for PostgreSQL / Supabase.

Set DATABASE_URL in backend/.env (Supabase: Connect > Session pooler, URI).
From the API:   from db_schema import init_db;  db = init_db()
From the shell: python backend/db_schema.py      (creates or updates the tables)

`db` keeps the small interface the API already uses (execute / fetchone / fetchall / commit, with ? placeholders).
Each web request gets one connection; anything not committed is rolled back when the request ends."""
import os, re, sys, contextvars
import psycopg
from psycopg_pool import ConnectionPool

HERE = os.path.dirname(os.path.abspath(__file__))
SCHEMA = os.path.join(HERE, "schema.sql")
_ctx = contextvars.ContextVar("assistgo_db", default=None)


def load_env():
    """Read backend/.env (or backend/_env); variables already in the environment win."""
    for name in (".env", "_env"):
        path = os.path.join(HERE, name)
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8-sig") as f:
            for line in f:
                m = re.match(r"\s*([A-Za-z_]\w*)\s*=\s*(.*?)\s*$", line)
                if not m:
                    continue
                key, val = m.groups()
                q = re.match(r"""(["'])(.*?)\1""", val)
                val = q.group(2) if q else re.split(r"(?:^|\s+)#", val)[0]   # drop inline comments
                os.environ.setdefault(key, val)
        return


def database_url():
    load_env()
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        raise SystemExit("DATABASE_URL is not set. Add your Supabase connection string to backend/.env")
    if "[YOUR-PASSWORD]" in url or "YOUR-PASSWORD" in url:
        raise SystemExit("DATABASE_URL still contains [YOUR-PASSWORD]. Put your database password in it.")
    if "sslmode=" not in url and "supabase" in url:
        url += ("&" if "?" in url else "?") + "sslmode=require"     # Supabase only accepts encrypted connections
    return url


def _row(r):
    return tuple(bytes(v) if isinstance(v, memoryview) else v for v in r)   # bytea arrives as memoryview


def _q(sql):
    return sql.replace("%", "%%").replace("?", "%s")


class _Result:
    def __init__(self, rows, rowcount):
        self.rows, self.rowcount = rows, rowcount
    def fetchone(self):
        return self.rows[0] if self.rows else None
    def fetchall(self):
        return self.rows


class DB:
    def __init__(self, url):
        self.pool = ConnectionPool(
            url, min_size=1, max_size=int(os.getenv("AG_DB_POOL", "5")), timeout=15, open=False,
            # prepare_threshold=None keeps Supabase's transaction pooler (port 6543) working
            kwargs={"prepare_threshold": None, "autocommit": False})
        self.pool.open(wait=True, timeout=20)

    # One connection per request: begin() before the endpoint runs, end() afterwards.
    def begin(self):
        _ctx.set({"conn": None})

    def end(self):
        h = _ctx.get()
        _ctx.set(None)
        if h and h["conn"] is not None:
            try:
                h["conn"].rollback()          # discards anything the endpoint did not commit
            finally:
                self.pool.putconn(h["conn"])

    @staticmethod
    def _run(conn, sql, params):
        cur = conn.execute(_q(sql), params)
        rows = [_row(r) for r in cur.fetchall()] if cur.description else []
        return _Result(rows, cur.rowcount)

    def execute(self, sql, params=()):
        h = _ctx.get()
        if h is None:                         # outside a request (scripts): run and commit at once
            with self.pool.connection() as conn:
                return self._run(conn, sql, params)
        if h["conn"] is None:
            h["conn"] = self.pool.getconn()
        return self._run(h["conn"], sql, params)

    def commit(self):
        h = _ctx.get()
        if h and h["conn"] is not None:
            h["conn"].commit()

    def close(self):
        self.pool.close()


def init_db():
    url = database_url()
    with psycopg.connect(url, prepare_threshold=None) as conn:      # commits when the block ends
        conn.execute("SELECT pg_advisory_xact_lock(727274)")        # two servers starting together will not clash
        with open(SCHEMA, encoding="utf-8") as f:
            conn.execute(f.read())
    return DB(url)


if __name__ == "__main__":
    d = init_db()
    info = psycopg.conninfo.conninfo_to_dict(database_url())
    names = [r[0] for r in d.execute(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1").fetchall()]
    print(f"Database ready: {info.get('dbname')} on {info.get('host')}")
    print("Tables:", ", ".join(names))
    d.close()