"""Test outgoing transactional email without contacting Gmail."""
import hashlib
import hmac
import io
import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mail_delivery import plain_text, prepare_html, send_webhook

HTML = """<div><img src="https://fadedforless.onrender.com/ffl-assets/logo.png" alt="FadedForLess">
<style>body {color:red}</style>
<p>Hey Test Customer,</p><p>You're booked for:<br><strong>Full Haircut on Mon, Jan 4 at 3:30 PM</strong></p>
<p>Price: $15 &amp; 60 minutes</p><p><a href="https://fadedforless.onrender.com/?page=Book+Now">Manage appointment</a></p>
<p>Verification code: <strong>123456</strong></p></div>"""


class DeliveryTests(unittest.TestCase):
    def test_message_contains_usable_text_and_links(self):
        html = prepare_html(HTML)
        self.assertNotIn("<img", html)
        self.assertIn("FadedForLess", html)
        self.assertIn("<strong>Full Haircut", html)
        body = plain_text(html)
        self.assertIn("You're booked for:\nFull Haircut on Mon, Jan 4 at 3:30 PM", body)
        self.assertIn("Price: $15 & 60 minutes", body)
        self.assertIn("Manage appointment (https://fadedforless.onrender.com/?page=Book+Now)", body)
        self.assertIn("Verification code: 123456", body)
        self.assertNotIn("color:red", body)

    def test_signed_request_preserves_subject_and_html(self):
        env = {"MAIL_WEBHOOK": "https://script.google.com/macros/s/test/exec",
               "MAIL_SECRET": "test-only-key-for-signed-requests"}
        with patch.dict(os.environ, env), patch("urllib.request.urlopen", return_value=io.BytesIO(b"sent")) as send:
            self.assertEqual(send_webhook("customer@example.invalid", "Appointment Confirmed - FADEDFORLESS", HTML),
                             (True, ""))
        req = send.call_args.args[0]
        data = json.loads(req.data)
        signed = hmac.new(env["MAIL_SECRET"].encode(), data["payload"].encode(), hashlib.sha256).hexdigest()
        self.assertEqual(data["mac"], signed)
        payload = json.loads(data["payload"])
        self.assertEqual(payload["to"], "customer@example.invalid")
        self.assertEqual(payload["subject"], "Appointment Confirmed - FADEDFORLESS")
        self.assertEqual(payload["text"], plain_text(payload["html"]))
        self.assertIn("123456", payload["text"])
        self.assertNotIn("<img", payload["html"])
        self.assertEqual(len(payload["nonce"]), 32)

    def test_disallow_other_webhook_host(self):
        with patch.dict(os.environ, {"MAIL_WEBHOOK": "https://untrusted.example/exec"}), patch("urllib.request.urlopen") as send:
            self.assertFalse(send_webhook("customer@example.invalid", "Test", HTML)[0])
            send.assert_not_called()


if __name__ == "__main__":
    unittest.main()
