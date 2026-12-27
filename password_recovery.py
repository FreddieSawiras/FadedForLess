"""Self-service customer password recovery with single-use email codes."""
import hashlib
import secrets
import threading
import time
import re
import streamlit as st
import device_login as devices

TTL = 15 * 60
SCHEMA = """CREATE TABLE IF NOT EXISTS ffl_password_resets (
    customer INTEGER PRIMARY KEY, email TEXT NOT NULL,
    code_hash TEXT NOT NULL, old_hash TEXT NOT NULL,
    expires INTEGER NOT NULL)"""
RATE_SCHEMA = """CREATE TABLE IF NOT EXISTS ffl_reset_requests (
    customer INTEGER NOT NULL, requested INTEGER NOT NULL)"""
TRIGGER = """CREATE TRIGGER IF NOT EXISTS ffl_revoke_after_password_reset
AFTER UPDATE OF password_hash ON users
WHEN OLD.password_hash <> NEW.password_hash
BEGIN
    DELETE FROM ffl_password_resets WHERE customer = NEW.id;
    DELETE FROM ffl_devices WHERE customer = NEW.id;
END"""
RATE_INDEX = """CREATE INDEX IF NOT EXISTS ffl_reset_requests_time
ON ffl_reset_requests(requested, customer)"""
_workers = threading.BoundedSemaphore(4)

def setup(db):
    for sql in (SCHEMA, RATE_SCHEMA, RATE_INDEX, TRIGGER,
                """CREATE TRIGGER IF NOT EXISTS ffl_count_reset_insert
                AFTER INSERT ON ffl_password_resets BEGIN
                    INSERT INTO ffl_reset_requests VALUES(NEW.customer,NEW.expires-900);
                END""",
                """CREATE TRIGGER IF NOT EXISTS ffl_count_reset_update
                AFTER UPDATE ON ffl_password_resets BEGIN
                    INSERT INTO ffl_reset_requests VALUES(NEW.customer,NEW.expires-900);
                END"""):
        db.execute(sql)
    db.commit()

def digest(code):
    return hashlib.sha256(code.encode("ascii")).hexdigest()

def issue(db, email, now, admin_email):
    if email == admin_email.strip().lower():
        return None
    db.execute("DELETE FROM ffl_reset_requests WHERE requested <= ?", (now-86400,))
    db.execute("DELETE FROM ffl_password_resets WHERE expires <= ?", (now,))
    code = secrets.token_hex(10).upper()
    rows = db.execute("""INSERT INTO ffl_password_resets(customer,email,code_hash,old_hash,expires)
        SELECT u.id,u.email,?,u.password_hash,? FROM users u WHERE u.email=?
        AND (SELECT COUNT(*) FROM ffl_reset_requests)<30
        AND (SELECT COUNT(*) FROM ffl_reset_requests WHERE customer=u.id AND requested>?)<4
        AND NOT EXISTS (SELECT 1 FROM ffl_reset_requests WHERE customer=u.id AND requested>?)
        ON CONFLICT(customer) DO UPDATE SET
        email=excluded.email,code_hash=excluded.code_hash,old_hash=excluded.old_hash,expires=excluded.expires
        RETURNING email""", (digest(code),now+TTL,email,now-3600,now-120)).fetchall()
    db.commit()
    return (rows[0][0],code) if rows else None

def consume(db, email, code, password, now, hash_password):
    if not re.fullmatch(r"[0-9A-F]{20}", code) or not (8 <= len(password) <= 128):
        return False
    salt, password_hash = hash_password(password)
    # A single conditional update consumes a code exactly once, even with concurrent requests.
    # The trigger revokes all saved logins and clears the reset for this customer.
    rows = db.execute("""UPDATE users SET salt=?,password_hash=?
        WHERE email=? AND EXISTS (
            SELECT 1 FROM ffl_password_resets r WHERE r.customer=users.id
            AND r.email=users.email AND r.old_hash=users.password_hash
            AND r.code_hash=? AND r.expires>?
        ) RETURNING id""", (salt,password_hash,email,digest(code),now)).fetchall()
    db.commit()
    return bool(rows)

def database():
    db, lock = devices.initialize_devices()
    # This cached flag is tied to the connection object; schema remains durable.
    with lock:
        setup(db)
    return db, lock

def request_async(email, admin_email, send, wrap):
    if not _workers.acquire(blocking=False):
        return
    def worker():
        try:
            # Dedicated DB connection avoids crossing Streamlit threads with a cached connection.
            import libsql, os
            db = libsql.connect(database=os.environ["TURSO_DATABASE_URL"],
                                auth_token=os.environ["TURSO_AUTH_TOKEN"])
            try:
                setup(db)
                result = issue(db, email, int(time.time()), admin_email)
                db.commit()
            finally:
                db.close()
            if result:
                recipient, code = result
                send(recipient, "Reset your FADEDFORLESS password",
                    wrap("<p>You requested to reset your FadedForLess password.</p>"
                         "<p>Copy this verification code into the Forgot password form:</p>"
                         f"<p style='font-size:22px;letter-spacing:2px'><strong>{code}</strong></p>"
                         "<p>This code expires in 15 minutes and can be used once. "
                         "If you didn't request it, ignore this email.</p>"))
        except Exception:
            # Do not log codes, passwords or customer emails.
            print("[password recovery] request could not complete")
        finally:
            _workers.release()
    threading.Thread(target=worker, daemon=True).start()

def render(admin_email, send, wrap, hash_password, configured):
    if not configured():
        st.info("Password recovery is temporarily unavailable. Please contact FadedForLess.")
        return
    st.caption("Enter the email you used to sign up. If you forgot it, try your usual email addresses or contact us.")
    with st.form("ffl_request_reset", clear_on_submit=False):
        email = st.text_input("Your account email", key="ffl_recovery_email", max_chars=254)
        request = st.form_submit_button("Send verification code")
    if request:
        normalized = email.strip().lower()
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+",normalized):
            st.error("Please enter a valid email address.")
        else:
            request_async(normalized, admin_email, send, wrap)
            st.success("If an account matches, a verification code will be sent. Check your inbox and spam folder. Allow a minute for delivery.")
    with st.form("ffl_confirm_reset", clear_on_submit=True):
        account = st.text_input("Account email", value=st.session_state.get("ffl_recovery_email",""), max_chars=254)
        code = st.text_input("Verification code", type="password", max_chars=40)
        new = st.text_input("New password (8 or more characters)", type="password", max_chars=128)
        confirm = st.text_input("Confirm new password", type="password", max_chars=128)
        submit = st.form_submit_button("Reset password")
    if submit:
        if new != confirm or len(new) < 8:
            st.error("Use at least 8 characters and make sure both passwords match.")
            return
        if time.monotonic() < st.session_state.get("_ffl_reset_next",0):
            st.error("Please wait a moment before trying again.")
            return
        st.session_state["_ffl_reset_next"] = time.monotonic()+2
        try:
            normalized = account.strip().lower()
            if normalized == admin_email.strip().lower():
                st.error("Invalid or expired verification code.")
                return
            db,lock = database()
            with lock:
                ok = consume(db, normalized, code.strip().upper(), new, int(time.time()), hash_password)
        except Exception:
            devices.initialize_devices.clear()
            st.error("Password recovery is temporarily unavailable. Try again shortly.")
            return
        if ok:
            st.success("Password reset. You can now log in using your new password.")
        else:
            st.error("Invalid or expired verification code. Double-check your email and code, or request a new code.")



def change_password(db, user_id, current, new, hash_password):
    """Verify current password and atomically replace it for this customer."""
    if user_id is None or not (8 <= len(new) <= 128) or current == new:
        return False
    row = db.execute("SELECT salt,password_hash FROM users WHERE id=?", (user_id,)).fetchone()
    if not row:
        return False
    old_salt, old_hash = row
    _, check = hash_password(current, old_salt)
    if not secrets.compare_digest(check, old_hash):
        return False
    salt, password_hash = hash_password(new)
    rows = db.execute("""UPDATE users SET salt=?,password_hash=?
        WHERE id=? AND salt=? AND password_hash=? RETURNING id""",
        (salt,password_hash,user_id,old_salt,old_hash)).fetchall()
    db.commit()
    return bool(rows)


def render_change(user, hash_password):
    if not user or user.get("is_admin") or user.get("id") is None:
        return
    st.markdown("#### Change password")
    st.caption("Changing your password signs you out and revokes remembered logins on other devices.")
    with st.form("ffl_change_password", clear_on_submit=True):
        current = st.text_input("Current password", type="password")
        new = st.text_input("New password (8 or more characters)", type="password", max_chars=128)
        confirm = st.text_input("Confirm new password", type="password", max_chars=128)
        submit = st.form_submit_button("Change password")
    if not submit:
        return
    if not current or len(new) < 8 or new != confirm or current == new:
        st.error("Enter your current password and a different new password of at least 8 characters. Both new passwords must match.")
        return
    if time.monotonic() < st.session_state.get("_ffl_change_next", 0):
        st.error("Please wait a moment before trying again.")
        return
    st.session_state["_ffl_change_next"] = time.monotonic() + 2
    try:
        db, lock = database()
        with lock:
            ok = change_password(db, user["id"], current, new, hash_password)
    except Exception:
        devices.initialize_devices.clear()
        st.error("Could not change your password. Please try again shortly.")
        return
    if not ok:
        st.error("Incorrect current password. If you forgot it, sign out and use Forgot password.")
        return
    # The trigger revoked reset codes and remembered logins.
    st.session_state.clear()
    st.session_state.user = None
    st.session_state["_sync_device"] = ""
    st.success("Password changed. Please sign in again with your new password.")
    st.button("Return to sign in", key="ffl_change_return")
    st.stop()

