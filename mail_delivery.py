"""Shared delivery for the Render app and the optional reminder job."""
import os
import time
import json
import re
from html.parser import HTMLParser


# Branding stays visible without depending on an external image fetch.
_LOGO = re.compile(
    r"""<img\b(?=[^>]*\bsrc\s*=\s*["']https://[^"']+/ffl-assets/logo\.png(?:\?[^"']*)?["'])[^>]*>""",
    re.IGNORECASE,
)


def prepare_html(html_body):
    return _LOGO.sub(
        '<p style="font-size:20px;font-weight:bold;color:#fafafa;margin:0 0 14px">FadedForLess</p>',
        html_body,
    )


class _PlainEmail(HTMLParser):
    """Build a readable alternative with the same information and usable links."""
    BLOCKS = {"p", "div", "section", "h1", "h2", "h3", "h4", "ul", "ol", "tr", "blockquote"}
    HIDDEN = {"head", "style", "script", "title"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.chunks = []
        self.hidden = 0
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag in self.HIDDEN:
            self.hidden += 1
        if self.hidden:
            return
        if tag in self.BLOCKS:
            self.chunks.append("\n\n")
        elif tag == "br":
            self.chunks.append("\n")
        elif tag == "li":
            self.chunks.append("\n- ")
        elif tag in ("td", "th"):
            self.chunks.append(" ")
        elif tag == "a":
            href = dict(attrs).get("href") or ""
            self.links.append((href if href.startswith(("https://", "http://", "mailto:")) else "", len(self.chunks)))

    def handle_endtag(self, tag):
        if tag in self.HIDDEN:
            self.hidden = max(0, self.hidden - 1)
            return
        if self.hidden:
            return
        if tag in self.BLOCKS or tag == "li":
            self.chunks.append("\n\n")
        if tag == "a" and self.links:
            href, begin = self.links.pop()
            if href and href not in "".join(self.chunks[begin:]):
                self.chunks.append(" (" + href + ")")

    def handle_data(self, data):
        if not self.hidden:
            self.chunks.append(re.sub(r"\s+", " ", data))

    def result(self):
        lines = [" ".join(line.split()) for line in "".join(self.chunks).splitlines()]
        return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def plain_text(html_body):
    parser = _PlainEmail()
    parser.feed(html_body)
    parser.close()
    return parser.result()


def send_webhook(to_email, subject, html_body):
    import urllib.request
    import hmac
    import uuid
    url = os.environ["MAIL_WEBHOOK"]
    if not url.startswith("https://script.google.com/macros/s/") or not url.endswith("/exec"):
        return False, "Invalid mail deployment URL"
    html_body = prepare_html(html_body)
    payload = json.dumps(dict(to=to_email, subject=subject, html=html_body,
                              text=plain_text(html_body) or subject,
                              nonce=uuid.uuid4().hex, ts=int(time.time())))
    mac = hmac.new(os.environ["MAIL_SECRET"].encode(), payload.encode(), "sha256").hexdigest()
    req = urllib.request.Request(url, data=json.dumps(dict(payload=payload, mac=mac)).encode(),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=25) as response:
        if response.read(128).strip() == b"sent":
            return True, ""
    return False, "Mail service rejected the request"
