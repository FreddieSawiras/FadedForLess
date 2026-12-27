"""Shared delivery for the Render app and the optional reminder job."""
import os
import time
import json


def send_webhook(to_email, subject, html_body):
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
