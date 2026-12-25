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
compile(src, "hosted.py", "exec")
Path("hosted.py").write_text(src, encoding="utf-8")
