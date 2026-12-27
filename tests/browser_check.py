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

def check(page, outbox):
    subprocess.run([sys.executable, "tests/check_features.py"], check=True)
    page.set_default_timeout(12000)
    expect.set_options(timeout=12000)
    def button(name):
        return page.get_by_role("button", name=name, exact=True)
    def field(name):
        return page.get_by_label(name, exact=True).filter(visible=True).first
    def visit(name, heading):
        print("Opening", name, flush=True)
        page.locator(f'.shortcuts [data-page="{name}"]:not(.who)').click()
        expect(page.locator(".section-title")).to_have_text(heading)
        expect(page.locator('[data-testid="stException"]')).to_have_count(0)
    def no_overflow():
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        assert page.locator("#ffl").evaluate("el=>el.scrollWidth<=el.clientWidth+2")
    page.goto(URL)
    expect(page.locator("#ffl h1")).to_be_visible(timeout=20000)
    for width in (320,390,768,1440,390):
        page.set_viewport_size({"width":width,"height":844})
        no_overflow()
    assert page.locator(".hero-photo").evaluate("async i=>{await i.decode();return i.naturalWidth}") == 1600
    page.locator('[data-photo="0"]').click()
    expect(page.locator('dialog')).to_be_visible()
    page.keyboard.press("Escape")
    button("View pricing").click()
    page.locator('[data-compare="2"]').click()
    page.locator("#compare button").click()
    expect(page.locator('[data-service="1"]')).to_have_attribute("aria-pressed", "true")
    page.locator("[data-days='5']").click()
    page.locator("[data-slot]").first.click()
    when = page.locator("#summary p").inner_text()
    no_overflow()
    button("Sign in to book").click()
    page.get_by_role("tab", name="Sign Up").click()
    field("Full Name").fill("Demo Visitor")
    field("Email *").fill("visitor@example.invalid")
    field("Phone Number *").fill("555-0100")
    page.locator('.st-key-signup_password input').fill("test-example")
    field("Confirm Password").fill("test-example")
    button("Create Account").click()
    expect(page.locator("#summary p")).to_have_text(when)
    page.locator("aside summary").click()
    page.locator("aside textarea").fill("Leave length on top")
    button("Confirm appointment").click()
    expect(page.locator(".celebrate")).to_be_visible()
    expect(page.locator(".ticket")).to_contain_text("Leave length on top")
    with page.expect_download() as download:
        page.locator(".ticket a").click()
    assert "BEGIN:VEVENT" in download.value.path().read_text().upper()
    button("Change time").click()
    page.locator("[data-slot]").nth(1).click()
    button("Save new time").click()
    expect(page.locator(".notice")).to_contain_text("Appointment updated")
    button("Cancel appointment").click()
    button("Keep it").click()
    page.reload()
    expect(page.locator(".ticket")).to_be_visible()
    print("Customer booking, calendar, notes, edit, remembered login OK", flush=True)
    visit("Rewards", "Your Loyalty & Referrals")
    expect(page.locator(".punch")).to_have_count(3)
    expect(page.locator(".referral-code")).to_be_visible()
    visit("Style", "Your Virtual AI Consultation")
    page.get_by_text("Upload Photo", exact=True).click()
    page.locator('input[type=file]').set_input_files(ROOT/"assets"/"logo.png")
    button("Get My Recommendation").click()
    expect(page.get_by_text("Test style recommendation",exact=True)).to_be_visible()
    field("Ask a follow-up question").fill("Length?")
    button("Send").click()
    expect(page.get_by_text("Test style response",exact=True)).to_be_visible()
    visit("Settings", "Settings")
    page.locator("input[type=file]").set_input_files(ROOT/"assets"/"logo.png")
    expect(page.get_by_text("logo.png",exact=False).first).to_be_visible()
    field("Phone Number").fill("555-0199")
    button("Save Changes").click()
    expect(page.locator('img[alt="Profile picture"]')).to_be_visible()
    expect(button("Change password")).to_be_visible()
    expect(field("Phone Number")).to_have_value("555-0199")
    page.locator('.shortcuts [data-do="logout"]').click()
    expect(page.get_by_role("tab",name="Log In")).to_be_visible()
    print("Rewards, profile, photo upload and logout OK",flush=True)
    page.locator('.st-key-login_email input').fill("owner@example.invalid")
    page.locator('.st-key-login_password input').fill("owner-test-only")
    button("Log In").click()
    expect(page.locator(".cal-grid")).to_be_visible()
    expect(page.locator(".cal-dow")).to_have_count(7)
    page.locator('[data-testid="stExpander"] summary').filter(has_text="Demo Visitor").first.click()
    expect(page.get_by_text("Leave length on top").last).to_be_visible()
    button("Change Time").click()
    expect(button("Save New Time")).to_be_visible()
    button("Nevermind").click()
    expect(button("Save New Time")).to_have_count(0)
    expect(button("Cancel")).to_be_visible()
    with page.expect_download() as exported:
        page.get_by_text("Add Whole Calendar",exact=False).first.click()
    assert "Demo Visitor" in exported.value.path().read_text()
    visit("Customers", "Customer Data")
    expect(page.get_by_text("Customer Details", exact=True)).to_be_visible()
    visit("Settings", "Settings")
    expect(page.get_by_text("Availability",exact=True)).to_be_visible()
    button("Save Availability").click()
    expect(page.get_by_text("Availability saved",exact=False)).to_be_visible()
    visit("Style", "Virtual AI Consultation — Owner Tool")
    for index in range(3):
        page.get_by_text("Upload Photo", exact=True).click()
        page.locator("input[type=file]").set_input_files(ROOT/"assets"/"logo.png")
        button("Use This Photo").click()
        expect(page.get_by_text("captured ✓",exact=False)).to_have_count(index+1)
    expect(button("Get Cutting Plan")).to_be_visible()
    button("Retake Back").click()
    page.get_by_text("Upload Photo",exact=True).click()
    page.locator("input[type=file]").set_input_files(ROOT/"assets"/"logo.png")
    button("Use This Photo").click()
    expect(button("Get Cutting Plan")).to_be_visible()
    button("Get Cutting Plan").click()
    expect(page.get_by_text("Test style recommendation",exact=True)).to_be_visible()
    visit("Customer Punches", "Customer Punches")
    expect(button("Dismiss")).to_be_visible()
    assert page.request.post(URL+"/ffl-jobs/punch-mail").status == 204
    assert page.request.post(URL+"/ffl-jobs/punch-mail?to=ignored").status == 400
    card = page.locator('[class*="st-key-visit_card_"]').filter(has_text="Demo Visitor")
    money = card.get_by_role("button").nth(1)
    paid = card.get_by_role("button").first
    expect(paid).to_contain_text("Check off")
    expect(money).to_contain_text("Unpaid")
    for width in (320,390):
        page.set_viewport_size({"width":width,"height":844})
        for target in (paid, money, card.get_by_role("button").last):
            expect(target).to_be_visible()
            target.scroll_into_view_if_needed()
            box = target.bounding_box()
            print(width,target.inner_text(),box,flush=True)
            assert box is not None
            assert box["x"] >= 0 and box["x"]+box["width"] <= width+1, box
            assert box["height"] >= 44
    money.click()
    expect(paid).to_contain_text("Paid")
    expect(money).to_contain_text("Stop")
    def wait_mail(kind):
        path = outbox.parent/kind
        for _ in range(100):
            if path.exists() and path.stat().st_size:
                return path.read_text()
            time.sleep(.1)
        raise AssertionError(f"Missing {kind} in offline outbox")
    assert "$15.00" in wait_mail("payment")
    money.click()
    expect(money).to_contain_text("Unpaid")
    money.click()
    expect(paid).to_contain_text("Paid")
    start = time.monotonic()
    paid.click()
    expect(page.get_by_text("No haircuts waiting",exact=False)).to_be_visible()
    duration = time.monotonic()-start
    print(f"Paid confirmation visible after {duration:.2f}s with delayed test mail")
    assert duration < 4
    assert "1/3 punches" in wait_mail("thanks")
    print("Owner calendar, notes, clients, hours, style and punch OK",flush=True)
    page.reload()
    expect(page.locator(".shortcuts")).to_be_visible()
    page.locator('.shortcuts [data-do="logout"]').click()
    expect(page.get_by_role("tab",name="Log In")).to_be_visible()
    page.get_by_text("Forgot password?",exact=True).click()
    field("Your account email").fill("visitor@example.invalid")
    button("Send verification code").click()
    expect(page.get_by_text("If an account matches",exact=False)).to_be_visible()
    for _ in range(100):
        if outbox.exists() and outbox.stat().st_size:
            break
        time.sleep(.1)
    field("Account email").fill("visitor@example.invalid")
    field("Verification code").fill(outbox.read_text())
    field("New password (8 or more characters)").fill("changed-password")
    field("Confirm new password").fill("changed-password")
    button("Reset password").click()
    expect(page.get_by_text("Password reset.",exact=False)).to_be_visible()
    def login(secret):
        page.locator('.st-key-login_email input').fill("visitor@example.invalid")
        page.locator('.st-key-login_password input').fill(secret)
        button("Log In").click()
        expect(page.locator("#times")).to_be_visible()
    login("changed-password")
    page.locator(".history summary").click()
    expect(page.locator(".history")).to_contain_text("Leave length on top")
    page.locator(".history [data-manage]").click()
    expect(page.locator(".ticket a")).to_be_visible()
    button("Change time").click()
    button("Keep current time").click()
    button("Back to appointments").click()
    expect(page.locator("#times")).to_be_visible()
    visit("Settings","Settings")
    field("Current password").fill("changed-password")
    field("New password (8 or more characters)").fill("another-example")
    field("Confirm new password").fill("another-example")
    button("Change password").click()
    button("Return to sign in").click()
    login("another-example")
    page.locator("[data-slot]").first.click()
    button("Confirm appointment").click()
    button("Cancel appointment").click()
    button("Yes, cancel").click()
    expect(page.locator(".notice")).to_contain_text("Appointment cancelled")
    print("Reset code, password change, new login, history and cancellation OK",flush=True)

if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        env = dict(os.environ, RENDER_EXTERNAL_URL=URL, TURSO_DATABASE_URL=str(Path(tmp)/'test.db'),
                   TURSO_AUTH_TOKEN='test-only', BARBER_ADMIN_PASSWORD='owner-test-only',
                   BARBER_ADMIN_EMAIL='owner@example.invalid', GMAIL_APP_PASSWORD='',
                   MAIL_WEBHOOK='https://script.google.com/macros/s/test/exec', MAIL_SECRET='test-only',
                   GEMINI_API_KEY='offline', OUTBOX=str(Path(tmp)/"sample-reset"))
        # Only replace the external HTTP transport in the disposable process.
        # No customer database, inbox, production keys or real photos are used.
        fixture = """
import io, json, os, re, runpy, urllib.request, time
from pathlib import Path
def offline(request, **kwargs):
    data = json.loads(request.data)
    if request.full_url.startswith("https://script.google.com/macros/s/test/"):
        mail = json.loads(data["payload"])
        if "payment reminder" in mail["subject"]:
            (Path(os.environ["OUTBOX"]).parent/"payment").write_text(mail["html"])
        if "Thanks for coming through" in mail["subject"]:
            time.sleep(4)
            (Path(os.environ["OUTBOX"]).parent/"thanks").write_text(mail["html"])
        if mail["subject"].startswith("Reset your"):
            Path(os.environ["OUTBOX"]).write_text(re.search("<strong>([^<]+)</strong>", mail["html"])[1])
        return io.BytesIO(b"sent")
    if request.full_url.startswith("https://generativelanguage.googleapis.com/"):
        reply = "Test style response" if len(data["contents"]) > 1 else "Test style recommendation"
        return io.BytesIO(json.dumps({"candidates":[{"content":{"parts":[{"text":reply}]}}]}).encode())
    raise RuntimeError("No external requests allowed in feature test")
urllib.request.urlopen = offline
runpy.run_module("streamlit", run_name="__main__")
"""
        process = subprocess.Popen([sys.executable, "-c", fixture, "run", "hosted.py",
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
                check(page, Path(env["OUTBOX"]))
            except Exception:
                print(page.locator("body").inner_text()[:2500])
                raise
            finally:
                browser.close()
        finally:
            process.terminate()
            process.wait(timeout=10)
