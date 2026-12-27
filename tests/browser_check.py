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
    expect(button("Get My Recommendation")).to_be_visible()
    visit("Settings", "Settings")
    field("Phone Number").fill("555-0199")
    button("Save Changes").click()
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
    expect(button("Change Time")).to_be_visible()
    expect(button("Cancel")).to_be_visible()
    visit("Customers", "Customer Data")
    expect(page.get_by_text("Customer Details", exact=True)).to_be_visible()
    visit("Settings", "Settings")
    expect(page.get_by_text("Availability",exact=True)).to_be_visible()
    expect(button("Save Availability")).to_be_visible()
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
    visit("Customer Punches", "Customer Punches")
    expect(button("Dismiss")).to_be_visible()
    button("✓ Check This Off").click()
    expect(page.get_by_text("No haircuts waiting",exact=False)).to_be_visible()
    print("Owner calendar, notes, clients, hours, style and punch OK",flush=True)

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
