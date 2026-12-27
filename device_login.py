"""Owner and customer revocable device sessions. No passwords in cookies."""
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
import streamlit as st
from starlette.responses import Response
from starlette.routing import Route

COOKIE = "__Host-ffl_device"
TTL = 30 * 86400
OWNER_TTL = 365 * 86400
SCHEMA = """CREATE TABLE IF NOT EXISTS ffl_devices (
    digest TEXT PRIMARY KEY, customer INTEGER NOT NULL, expires INTEGER NOT NULL
)"""

# Owner devices are deliberately separate from customer devices. The generation
# binds remembered owner logins to the current Render password without storing it.
OWNER_PREFIX = "owner."
OWNER_SCHEMA = """CREATE TABLE IF NOT EXISTS ffl_owner_devices (
    digest TEXT PRIMARY KEY, generation TEXT NOT NULL, expires INTEGER NOT NULL
)"""


def owner_generation(password, signing_secret):
    return hmac.new(signing_secret.encode(), b"ffl-owner-session-v1\0" + password.encode(),
                    hashlib.sha256).hexdigest()


def current_owner_generation():
    return owner_generation(os.environ["BARBER_ADMIN_PASSWORD"],
                            os.environ.get("MAIL_SECRET") or os.environ["TURSO_AUTH_TOKEN"])


def owner_issue(db, now, generation):
    token = OWNER_PREFIX + secrets.token_urlsafe(32)
    db.execute("DELETE FROM ffl_owner_devices WHERE expires <= ? OR generation <> ?", (now,generation))
    db.execute("INSERT INTO ffl_owner_devices(digest,generation,expires) VALUES (?,?,?)",
               (digest(token),generation,now+OWNER_TTL))
    db.commit()
    return token


def owner_lookup(db, key, now, generation):
    row = db.execute("SELECT 1 FROM ffl_owner_devices WHERE digest=? AND generation=? AND expires>?",
                     (key,generation,now)).fetchone()
    if not row:
        db.execute("DELETE FROM ffl_owner_devices WHERE expires <= ? OR generation <> ?", (now,generation))
        db.commit()
    return bool(row)


def owner_revoke(db, key):
    db.execute("DELETE FROM ffl_owner_devices WHERE digest=?", (key,))
    db.commit()

_grants = {}
_lock = threading.Lock()


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def issue(db, uid, now):
    token = secrets.token_urlsafe(32)
    db.execute("DELETE FROM ffl_devices WHERE expires <= ?", (now,))
    db.execute("INSERT INTO ffl_devices (digest,customer,expires) VALUES (?,?,?)",
               (digest(token), uid, now + TTL))
    db.commit()
    return token


def lookup(db, key, now):
    return db.execute("""SELECT u.id,u.name,u.email,u.phone,u.profile_pic
        FROM ffl_devices d JOIN users u ON u.id=d.customer
        WHERE d.digest=? AND d.expires>?""", (key, now)).fetchone()


def revoke(db, key):
    db.execute("DELETE FROM ffl_devices WHERE digest=?", (key,))
    db.commit()


@st.cache_resource
def initialize_devices():
    import libsql
    db = libsql.connect(database=os.environ["TURSO_DATABASE_URL"],
                        auth_token=os.environ["TURSO_AUTH_TOKEN"])
    db.execute(SCHEMA)
    db.execute(OWNER_SCHEMA)
    db.commit()
    return db, threading.RLock()


def grant(token):
    ticket = secrets.token_urlsafe(32)
    now = time.monotonic()
    with _lock:
        for k in list(_grants):
            if _grants[k][0] <= now:
                del _grants[k]
        _grants[ticket] = (now + 60, token)
    return ticket


async def exchange(request):
    if (request.headers.get("origin") != os.environ["RENDER_EXTERNAL_URL"].rstrip("/")
            or request.headers.get("x-ffl-action") != "device"):
        return Response(status_code=403)
    ticket = request.headers.get("x-ffl-ticket", "")
    with _lock:
        item = _grants.pop(ticket, None)
    if not item or item[0] <= time.monotonic():
        return Response(status_code=403)
    token = item[1]
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    response.set_cookie(COOKIE, token, secure=True, httponly=True, samesite="lax",
                        path="/", max_age=(OWNER_TTL if token.startswith(OWNER_PREFIX) else TTL) if token else 0)
    return response


routes = [Route("/ffl-device", exchange, methods=["POST"])]


def sync_browser(token):
    ticket = grant(token)
    destination = ("/?page=Your+Appointments" if token.startswith(OWNER_PREFIX) else "/?page=Book+Now") if token else "/?page=Log+In"
    st.html("""<style>
    #ffl-sync{background:#080809;color:white;display:grid;justify-items:center;align-content:center;gap:14px;
      text-align:center;font:16px Arial;position:fixed;inset:0;z-index:2000}
    #ffl-sync .ring{border:2px solid #454546;border-top-color:white;border-radius:50%;width:22px;height:22px;
      animation:ffl-wait .8s linear infinite}
    @keyframes ffl-wait{to{transform:rotate(360deg)}}
    @media(prefers-reduced-motion:reduce){#ffl-sync .ring{animation:none}}
    </style><div id="ffl-sync" role="status"><img width="92" alt="FFL" src="/ffl-assets/logo.png">
    <span class="ring" aria-hidden="true"></span>Updating sign-in…</div>
    <script>
    (async () => {
      try {
        const r = await fetch('/ffl-device', {method:'POST', credentials:'same-origin',
          headers:{'X-FFL-Action':'device','X-FFL-Ticket':TICKET}});
        if (!r.ok) throw Error();
        location.replace(DEST);
      } catch (_) {
        const el = document.getElementById('ffl-sync');
        if (el) el.textContent = 'Could not update this browser. Refresh to try again.';
      }
    })();
    </script>""".replace("TICKET", json.dumps(ticket)).replace("DEST", json.dumps(destination)),
            unsafe_allow_javascript=True)
    st.stop()



def restore(admin_email):
    state = st.session_state
    if "_sync_device" in state:
        sync_browser(state.pop("_sync_device"))
    if "user" not in state:
        state.user = None
        token = st.context.cookies.get(COOKIE)
        if token:
            state["_device_key"] = digest(token)
            state["_device_owner"] = token.startswith(OWNER_PREFIX)
    key = state.get("_device_key")
    if not key:
        return
    is_owner = state.get("_device_owner", False)
    try:
        db, lock = initialize_devices()
        with lock:
            if is_owner:
                row = owner_lookup(db, key, int(time.time()), current_owner_generation())
            else:
                row = lookup(db, key, int(time.time()))
    except Exception:
        initialize_devices.clear()
        st.error("Could not check your saved login. Refresh to retry.")
        st.stop()
    if not row:
        state.clear()
        state.user = None
        return
    if is_owner:
        state.user = {"id": None, "name": "Freddie", "email": admin_email,
                      "phone": None, "is_admin": True}
    else:
        state.user = dict(zip(("id","name","email","phone","profile_pic"), row))
        state.user["is_admin"] = False


def remember(user, enabled):
    if not enabled or (not user.get("is_admin") and user.get("id") is None):
        return
    try:
        db, lock = initialize_devices()
        with lock:
            if user.get("is_admin"):
                token = owner_issue(db, int(time.time()), current_owner_generation())
            else:
                token = issue(db, user["id"], int(time.time()))
        st.session_state["_sync_device"] = token
    except Exception:
        initialize_devices.clear()
        st.session_state["_device_warning"] = True


def logout():
    state = st.session_state
    key = state.get("_device_key")
    if key:
        try:
            db, lock = initialize_devices()
            with lock:
                if state.get("_device_owner", False):
                    owner_revoke(db, key)
                else:
                    revoke(db, key)
        except Exception:
            initialize_devices.clear()
            st.error("Could not sign out. Please retry before leaving this device.")
            st.stop()
    state.clear()
    state.user = None
    state["_sync_device"] = ""
    st.rerun()
