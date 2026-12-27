"""Browser tests for the hosted entry point. Uses a local disposable DB only."""
import os
import sys
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
URL = "http://127.0.0.1:8743"

def check(page):
    page.goto(URL)
    expect(page.get_by_role("heading", name="FADED FOR LESS")).to_be_visible(timeout=20000)
    page.get_by_role("button", name="Book a cut", exact=True).click()
    expect(page.locator("[data-slot]").first).to_be_visible()
    page.locator("[data-service='1']").click()
    page.locator("[data-slot]").first.click()
    page.get_by_role("button", name="Sign in to book").click()
    expect(page.get_by_role("tab", name="Sign Up")).to_be_visible()

if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        env = dict(os.environ, RENDER_EXTERNAL_URL=URL, TURSO_DATABASE_URL=str(Path(tmp)/'test.db'),
                   TURSO_AUTH_TOKEN='test-only', BARBER_ADMIN_PASSWORD='owner-test-only',
                   BARBER_ADMIN_EMAIL='owner@example.invalid', GMAIL_APP_PASSWORD='',
                   MAIL_WEBHOOK='', GEMINI_API_KEY='')
        process = subprocess.Popen([sys.executable, "-m", "streamlit", "run", "hosted.py",
            "--server.address=127.0.0.1", "--server.port=8743", "--server.headless=true",
            "--browser.gatherUsageStats=false"], cwd=ROOT, env=env)
        try:
            for i in range(50):
                try:
                    urllib.request.urlopen(URL + "/_stcore/health", timeout=1).close()
                    break
                except OSError:
                    time.sleep(.2)
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={"width":390,"height":844})
            page.on('pageerror', lambda error: print("Browser error", error))
            try:
                check(page)
            except Exception:
                print(page.locator("body").inner_text()[:2500])
                raise
            finally:
                browser.close()
        finally:
            process.terminate()
            process.wait(timeout=10)
