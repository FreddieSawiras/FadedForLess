"""Build a Render entry point without changing the original Community Cloud app."""
from pathlib import Path
import re

src = Path("app.py").read_text(encoding="utf-8")
def replace(pattern, value):
    global src
    src, count = re.subn(pattern, lambda m: value, src, flags=re.M)
    if count != 1:
        raise RuntimeError(f"Check app.py before deploying: {pattern}")

replace(r"^ADMIN_PASSWORD = .*", 'ADMIN_PASSWORD = os.environ["BARBER_ADMIN_PASSWORD"]')
replace(r"^SITE_URL = .*", 'SITE_URL = os.environ["RENDER_EXTERNAL_URL"].rstrip("/")')
replace(r"^    return bool\(GMAIL_ADDRESS and GMAIL_APP_PASSWORD\)", '''    return bool((os.getenv("MAIL_WEBHOOK") and os.getenv("MAIL_SECRET")) or GMAIL_APP_PASSWORD)''')
replace(r"^        msg = EmailMessage\(\)", '''        if os.getenv("MAIL_WEBHOOK"):
            import urllib.request
            import hmac
            import uuid
            url = os.environ["MAIL_WEBHOOK"]
            if not url.startswith("https://script.google.com/macros/s/") or not url.endswith("/exec"):
                return False, "Invalid mail deployment URL"
            payload = json.dumps(dict(to=to_email, subject=subject, html=html_body,
                                      nonce=uuid.uuid4().hex, ts=int(time.time())))
            mac = hmac.new(os.environ["MAIL_SECRET"].encode(), payload.encode(), "sha256").hexdigest()
            req = urllib.request.Request(url, data=json.dumps(dict(payload=payload, mac=mac)).encode(),
                                         headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=25) as response:
                if response.read(128).strip() == b"sent":
                    return True, ""
            return False, "Mail service rejected the request"
        msg = EmailMessage()''')
replace(r'^        return False, "Not configured: GMAIL_APP_PASSWORD.*', '        return False, "Configure the mail service in the hosting dashboard."')

replace(r'^if "user" not in st.session_state:\n    st.session_state.user = None$', '''import device_login
device_login.restore(ADMIN_EMAIL)
if st.session_state.pop("_device_warning", False):
    st.warning("Signed in for this visit only. This browser could not be remembered.")''')
for form, label in (("login","Log In"), ("signup","Create Account")):
    button = f'                    submitted = st.form_submit_button("{label}")'
    replace("^" + re.escape(button) + "$",
            f'                    save_device = st.checkbox("Keep me signed in", value=True, key="remember_{form}", help="Owner: 365 days. Customers: 30 days. Only enable on a trusted, private device.")\n' + button)

replace(r'^                    email = st.text_input\("Email", key="login_email"\)$',
        '                    email = st.text_input("Email", key="login_email", autocomplete="username")')
replace(r'^                    password = st.text_input\("Password", type="password", key="login_password"\)$',
        '                    password = st.text_input("Password", type="password", key="login_password", autocomplete="current-password")')

owner_login_anchor = '                            st.success("Welcome back, Freddie!")'
assert src.count(owner_login_anchor) == 1
src = src.replace(owner_login_anchor, '                            device_login.remember(st.session_state.user, save_device)\n' + owner_login_anchor)
assignment = '                                st.session_state.user = user'
assert src.count(assignment + '\n') == 2
src = src.replace(assignment + '\n', assignment + '\n                                device_login.remember(user, save_device)\n')
replace(r'^def logout_studio\(\):\n(?:    .*\n)+', 'def logout_studio():\n    device_login.logout()\n')

replace(r'^            with tab_signup:$', '''                with st.expander("Forgot password?"):
                    import password_recovery
                    password_recovery.render(ADMIN_EMAIL, _send_email_raw, email_wrapper, hash_password, email_is_configured)

            with tab_signup:''')

# Add change password to the customer-only Settings section.
settings_start = src.index("def render_settings():")
settings_end = settings_start + 1 + re.search(r"(?m)^def ", src[settings_start + 1:]).start()
settings = src[settings_start:settings_end]
anchor = """    st.markdown("<div style='height:60px;'></div>", unsafe_allow_html=True)"""
assert settings.count(anchor) == 1
settings = settings.replace(anchor, """        import password_recovery
        password_recovery.render_change(user, hash_password)

""" + anchor)
src = src[:settings_start] + settings + src[settings_end:]


# Public images are identical files served with content-addressed browser caching.
replace(r'^def load_image_b64\(filename\):\n(?:    .*\n)+', '''def load_image_b64(filename):
    from ffl_performance import asset_url
    return asset_url(filename)
''')
# Defer remote DB connection + schema setup until a page actually needs data.
replace(r'^def get_conn\(\):\n    return _ResilientConn\(_raw_connect\)$', '''def _get_conn():
    return _ResilientConn(_raw_connect)

def get_conn():
    init_db()
    return _get_conn()''')
start = src.index("def init_db():")
end = start + 1 + re.search(r"(?m)^def ", src[start+1:]).start()
region = src[start:end]
assert region.count("    conn = get_conn()") == 1
region = region.replace("    conn = get_conn()", r'''    conn = _get_conn()
    columns = {}
    def ensure_column(stmt):
        table, col = re.match(r"ALTER TABLE (\w+) ADD COLUMN (\w+)", stmt).groups()
        if table not in columns:
            columns[table] = {r[1] for r in conn.execute("PRAGMA table_info(" + table + ")").fetchall()}
        if col not in columns[table]:
            try:
                conn.execute(stmt)
                conn.commit()
            except Exception as exc:
                if "duplicate column" not in str(exc).lower():
                    raise
            columns[table].add(col)''')
region, direct_count = re.subn(r'(?m)^(\s*)conn\.execute\(("ALTER TABLE [^"\n]+")\)\n\1conn\.commit\(\)', r'\1ensure_column(\2)', region)
region, loop_count = re.subn(r'(?m)^(\s*)conn\.execute\(stmt\)\n\1conn\.commit\(\)', r'\1ensure_column(stmt)', region)
# The helper itself must keep the actual ALTER; the loop substitution also
# matches its two lines, so recover those lines using its indentation.
region = region.replace("                ensure_column(stmt)", "                conn.execute(stmt)\n                conn.commit()", 1)
assert direct_count >= 4 and loop_count >= 3, (direct_count,loop_count)
# Add indexes after existing schema is initialized.
index_at = region.rfind("    conn.commit()")
assert index_at >= 0
region = region[:index_at] + region[index_at:].replace("    conn.commit()", "    conn.commit()\n    from ffl_performance import ensure_indexes\n    ensure_indexes(conn)", 1)
src = src[:start] + region + src[end:]
replace(r'^init_db\(\)$', '# Hosted app initializes database lazily in get_conn().')

# Batch the owner-only Customers page without caching sensitive records.
replace(r'^def get_customer_stats\(\):$', 'def get_customer_stats(snapshot=None):')
start=src.index("def get_customer_stats(")
end=start+1+re.search(r"(?m)^def ",src[start+1:]).start()
region=src[start:end]
assert region.count("    conn = get_conn()")==1
region=region.replace("    conn = get_conn()", "    if snapshot is not None:\n        from ffl_performance import customer_stats\n        return customer_stats(snapshot)\n    conn = get_conn()",1)
src=src[:start]+region+src[end:]

replace(r'^def get_customer_frequency\(user_id\):$', 'def get_customer_frequency(user_id, snapshot=None):')
start=src.index("def get_customer_frequency(")
end=start+1+re.search(r"(?m)^def ",src[start+1:]).start()
region=src[start:end]
query_start=region.index("    conn = get_conn()")
query_end=region.index("    if not rows:",query_start)
query=region[query_start:query_end]
region=region[:query_start]+'''    if snapshot is not None:
        rows = [(row[3],) for row in snapshot["appointments"].get(user_id, ()) if row[6] == "Confirmed"]
    else:
'''+ "".join("    "+line if line.strip() else line for line in query.splitlines(keepends=True))+region[query_end:]
src=src[:start]+region+src[end:]

replace(r'^def check_customer_frequencies\(\):$', 'def check_customer_frequencies(snapshot=None):')
start=src.index("def check_customer_frequencies(")
end=src.index('import device_login',start)
region=src[start:end]
assert region.count('    customers = conn.execute("SELECT id, name, email FROM users").fetchall()')==1
region=region.replace('    conn = get_conn()\n    customers = conn.execute("SELECT id, name, email FROM users").fetchall()', '''    if snapshot is None:
        conn = get_conn()
        customers = conn.execute("SELECT id, name, email FROM users").fetchall()
    else:
        customers = [(uid,name,email) for uid,name,_phone,email in snapshot["customers"]]''')
region=region.replace('get_customer_frequency(user_id)','get_customer_frequency(user_id, snapshot)')
src=src[:start]+region+src[end:]

start=src.index("def render_customers():")
end=src.index("def render_settings():",start)
region=src[start:end]
assert region.count("customer_stats = get_customer_stats()")==1
region=region.replace("customer_stats = get_customer_stats()", "from ffl_performance import customer_snapshot\n        snapshot = customer_snapshot(get_conn())\n        customer_stats = get_customer_stats(snapshot)")
region=region.replace("check_customer_frequencies()", "check_customer_frequencies(snapshot)")
pattern=r'(?m)^            conn = get_conn\(\)\n            customers = conn\.execute\(\n                "SELECT id, name, phone FROM users ORDER BY name COLLATE NOCASE ASC"\n            \)\.fetchall\(\)'
region,n=re.subn(pattern,'            customers = [(uid,name,phone) for uid,name,phone,_email in snapshot["customers"]]',region)
assert n==1
for old,new in [('get_appointments(cust_id)','snapshot["appointments"].get(cust_id, [])'),('get_style_notes(cust_id)','snapshot["notes"].get(cust_id, [])'),('get_customer_frequency(cust_id)','get_customer_frequency(cust_id, snapshot)')]:
    assert region.count(old)==1
    region=region.replace(old,new)
src=src[:start]+region+src[end:]

compile(src, "customer_app.py", "exec")
Path("customer_app.py").write_text(src, encoding="utf-8")
Path("hosted.py").write_text('''import streamlit as st
from device_login import routes
from ffl_performance import routes as asset_routes
app = st.App("customer_app.py", routes=routes + asset_routes)
''', encoding="utf-8")

# Isolated build checks. No customer records, network requests or emails.
import asyncio
import sqlite3
from starlette.requests import Request
import device_login as dl

def check_devices():
    db = sqlite3.connect(":memory:")
    db.execute(dl.SCHEMA)
    db.execute("CREATE TABLE users (id INTEGER PRIMARY KEY,name,email,phone,profile_pic)")
    db.execute("INSERT INTO users VALUES (1,'Test','test@example.org',NULL,NULL)")
    a = dl.issue(db, 1, 100)
    b = dl.issue(db, 1, 100)
    assert dl.lookup(db, dl.digest(a), 101)[0] == 1
    assert not dl.lookup(db, dl.digest(a), 100+dl.TTL)
    assert not dl.lookup(db, dl.digest("unknown"), 101)
    dl.revoke(db, dl.digest(a))
    assert not dl.lookup(db, dl.digest(a), 101)
    assert dl.lookup(db, dl.digest(b), 101)[0] == 1
    db.close()
    import os
    origin = os.environ.setdefault("RENDER_EXTERNAL_URL","https://example.org").rstrip("/")
    def post(ticket, url=origin):
        return asyncio.run(dl.exchange(Request({"type":"http","method":"POST",
            "headers":[(b"origin",url.encode()),(b"x-ffl-action",b"device"),
                       (b"x-ffl-ticket",ticket.encode())]})))
    ticket = dl.grant(b)
    assert post(ticket, "https://other.invalid").status_code == 403
    cookie = post(ticket).headers["set-cookie"].lower()
    assert all(p in cookie for p in ["httponly","secure","samesite=lax","max-age=2592000","path=/"])
    owner_cookie = post(dl.grant("owner.test-token")).headers["set-cookie"].lower()
    assert all(p in owner_cookie for p in ["httponly","secure","samesite=lax","max-age=31536000","path=/"])
    assert post(ticket).status_code == 403
    assert "max-age=0" in post(dl.grant("")).headers["set-cookie"].lower()
    print("Device login tests passed: restore, expiry, revocation, isolation, cookie flags and single-use exchange.")

check_devices()


# Isolated reset flow test. Never connects to Turso or sends mail.
import password_recovery as recovery
import hashlib
def check_recovery():
    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE users (id INTEGER PRIMARY KEY,name,email,phone,profile_pic,salt,password_hash)")
    db.execute("INSERT INTO users VALUES (1,'Test','test@example.org',NULL,NULL,'salt','old')")
    db.execute("INSERT INTO users VALUES (2,'Other','other@example.org',NULL,NULL,'salt','other-secret')")
    db.execute(dl.SCHEMA)
    recovery.setup(db)
    def hashed(p): return ("fresh",hashlib.sha256(p.encode()).hexdigest())
    first = recovery.issue(db, "test@example.org", 1000, "owner@example.org")
    assert first and first[0] == "test@example.org"
    assert recovery.issue(db, "test@example.org", 1050, "owner@example.org") is None
    assert recovery.issue(db, "unknown@example.org", 1000, "owner@example.org") is None
    assert recovery.issue(db, "test@example.org", 1200, "test@example.org") is None
    assert not recovery.consume(db,"other@example.org",first[1],"safe-password",1001,hashed)
    assert not recovery.consume(db,"test@example.org",first[1],"safe-password",1900,hashed)
    next_code = recovery.issue(db,"test@example.org",1901,"owner@example.org")[1]
    assert not recovery.consume(db,"test@example.org",first[1],"safe-password",1902,hashed)
    old_device = dl.issue(db,1,1901)
    other_device = dl.issue(db,2,1901)
    assert recovery.consume(db,"test@example.org",next_code,"safe-password",1902,hashed)
    assert not recovery.consume(db,"test@example.org",next_code,"second-password",1903,hashed)
    assert db.execute("SELECT password_hash FROM users WHERE id=1").fetchone()[0] == hashed("safe-password")[1]
    assert db.execute("SELECT password_hash FROM users WHERE id=2").fetchone()[0] == "other-secret"
    assert not dl.lookup(db,dl.digest(old_device),1903)
    assert dl.lookup(db,dl.digest(other_device),1903)
    db.close()
    print("Password recovery tests passed: expiry, resend, one-time code, owner exclusion, account isolation and saved login revocation.")
check_recovery()


def check_password_change():
    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE users (id INTEGER PRIMARY KEY,name,email,phone,profile_pic,salt,password_hash)")
    import secrets
    def hashed(p, salt=None):
        salt = salt or secrets.token_hex(16)
        return salt, hashlib.pbkdf2_hmac("sha256", p.encode(), bytes.fromhex(salt), 120000).hex()
    salt, old = hashed("old-password")
    db.execute("INSERT INTO users VALUES (1,'Test','test@example.org',NULL,NULL,?,?)", (salt,old))
    db.execute("INSERT INTO users VALUES (2,'Other','other@example.org',NULL,NULL,?,?)", (salt,old))
    db.execute(dl.SCHEMA)
    recovery.setup(db)
    token = dl.issue(db, 1, 1000)
    other = dl.issue(db, 2, 1000)
    code = recovery.issue(db, "test@example.org", 1000, "owner@example.org")[1]
    assert not recovery.change_password(db, 1, "wrong-password", "new-password", hashed)
    assert not recovery.change_password(db, None, "old-password", "new-password", hashed)
    assert not recovery.change_password(db, 1, "old-password", "short", hashed)
    assert recovery.change_password(db, 1, "old-password", "new-password", hashed)
    new_salt, new_hash = db.execute("SELECT salt,password_hash FROM users WHERE id=1").fetchone()
    assert new_salt != salt and hashed("new-password", new_salt)[1] == new_hash
    assert not recovery.change_password(db, 1, "old-password", "another-password", hashed)
    assert not recovery.consume(db, "test@example.org", code, "reset-password", 1001, hashed)
    assert not dl.lookup(db, dl.digest(token), 1001)
    assert dl.lookup(db, dl.digest(other), 1001)
    assert db.execute("SELECT password_hash FROM users WHERE id=2").fetchone()[0] == old
    db.close()
    print("Password change tests passed: current password, new password, customer isolation, reset code and remembered login revocation.")

check_password_change()




# Owner test uses fabricated passwords and isolated data only.
def check_owner_devices():
    db = sqlite3.connect(":memory:")
    db.execute(dl.SCHEMA)
    db.execute(dl.OWNER_SCHEMA)
    db.execute("CREATE TABLE users (id INTEGER PRIMARY KEY,name,email,phone,profile_pic)")
    db.execute("INSERT INTO users VALUES (1,'Test','test@example.org',NULL,NULL)")
    g1 = dl.owner_generation("test-password-one","test-key")
    g2 = dl.owner_generation("test-password-two","test-key")
    assert g1 != g2
    customer = dl.issue(db,1,100)
    owner = dl.owner_issue(db,100,g1)
    second = dl.owner_issue(db,100,g1)
    assert owner.startswith(dl.OWNER_PREFIX)
    assert dl.owner_lookup(db,dl.digest(owner),101,g1)
    assert not dl.lookup(db,dl.digest(owner),101)
    assert not dl.owner_lookup(db,dl.digest(customer),101,g1)
    assert not dl.owner_lookup(db,dl.digest("owner.invalid"),101,g1)
    dl.owner_revoke(db,dl.digest(second))
    assert not dl.owner_lookup(db,dl.digest(second),101,g1)
    assert not dl.owner_lookup(db,dl.digest(owner),102,g2)
    assert not dl.owner_lookup(db,dl.digest(owner),103,g1)
    new_owner = dl.owner_issue(db,103,g2)
    assert dl.owner_lookup(db,dl.digest(new_owner),104,g2)
    assert dl.lookup(db,dl.digest(customer),104)[0] == 1
    assert dl.owner_lookup(db,dl.digest(new_owner),103+dl.TTL,g2)
    assert dl.owner_lookup(db,dl.digest(new_owner),103+dl.OWNER_TTL-1,g2)
    assert not dl.owner_lookup(db,dl.digest(new_owner),103+dl.OWNER_TTL,g2)
    db.close()
    print("Owner device tests passed: restore, expiry, isolation, sign-out, and password rotation.")

check_owner_devices()




# Pure tests with synthetic data; no real customer records or email.
import ffl_performance as perf
def check_performance():
    db = sqlite3.connect(":memory:")
    db.executescript("""
      CREATE TABLE users(id INTEGER,name,email,phone,referral_code);
      CREATE TABLE appointments(id INTEGER,user_id,service,price,appt_date,appt_time,notes,status,used_free_reward,loyalty_checked);
      CREATE TABLE style_notes(user_id,note,created_at);
      INSERT INTO users VALUES(1,'Alpha','a@example.invalid',NULL,NULL),(2,'Beta','b@example.invalid','555-0000',NULL);
      INSERT INTO appointments VALUES
       (1,1,'Fade','$10','2026-01-01','9:00 AM',NULL,'Confirmed',0,1),
       (2,1,'Full','$15','2026-02-01','9:00 AM',NULL,'Confirmed',0,1),
       (3,1,'Fade','$10','2026-03-01','9:00 AM',NULL,'Cancelled',0,0),
       (4,2,'Fade','$10','2026-02-01','9:00 AM',NULL,'Confirmed',1,1);
      INSERT INTO style_notes VALUES(1,'note 1','2026-01-01'),(1,'note 2','2026-02-01');
    """)
    perf.ensure_indexes(db)
    perf.ensure_indexes(db)
    snapshot=perf.customer_snapshot(db)
    stats=perf.customer_stats(snapshot)
    assert stats[0]=={"Full Name":"Alpha","Phone":"-","Total Cuts":2,"Cut Type(s)":"Full, Fade","Last Cut":"Full"}
    assert stats[1]["Total Cuts"]==1 and len(snapshot["appointments"][1])==3
    assert snapshot["notes"][1][0][0]=="note 2"
    assert len(snapshot["customers"])==2
    for asset in perf.PUBLIC:
        assert perf.asset_url(asset).startswith("/ffl-assets/"+asset+"?v=")
    db.close()
    print("Performance tests passed: unchanged asset bytes, batched customer data and index setup.")
check_performance()

