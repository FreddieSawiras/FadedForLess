"""Customer-only, revocable device sessions. No passwords in cookies."""
import hashlib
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
SCHEMA = """CREATE TABLE IF NOT EXISTS ffl_devices (
    digest TEXT PRIMARY KEY, customer INTEGER NOT NULL, expires INTEGER NOT NULL
)"""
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
                        path="/", max_age=TTL if token else 0)
    return response


routes = [Route("/ffl-device", exchange, methods=["POST"])]


def sync_browser(token):
    ticket = grant(token)
    destination = "/?page=Book+Now" if token else "/?page=Log+In"
    st.html("""<div id="ffl-sync" style="color:#d4af37;padding:2rem">Updating sign-in...</div>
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


def restore():
    state = st.session_state
    if "_sync_device" in state:
        sync_browser(state.pop("_sync_device"))
    if "user" not in state:
        state.user = None
        token = st.context.cookies.get(COOKIE)
        if token:
            state["_device_key"] = digest(token)
    key = state.get("_device_key")
    if not key:
        return
    try:
        db, lock = initialize_devices()
        with lock:
            row = lookup(db, key, int(time.time()))
    except Exception:
        initialize_devices.clear()
        st.error("Could not check your saved login. Refresh to retry.")
        st.stop()
    if row is None:
        state.clear()
        state.user = None
        return
    state.user = dict(zip(("id","name","email","phone","profile_pic"), row))
    state.user["is_admin"] = False


def remember(user, enabled):
    if not enabled or user.get("is_admin") or user.get("id") is None:
        return
    try:
        db, lock = initialize_devices()
        with lock:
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
                revoke(db, key)
        except Exception:
            initialize_devices.clear()
            st.error("Could not sign out. Please retry before leaving this device.")
            st.stop()
    state.clear()
    state.user = None
    state["_sync_device"] = ""
    st.rerun()
