"""Opt-in one-way sync of FadedForLess appointments into the owner's primary calendar.

Only standard user-consented OAuth credentials are accepted. No credentials are
created here. The database remains authoritative even when Google is unavailable.
"""
from datetime import datetime, timedelta, timezone
import hashlib
import json
import logging
import os
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, quote
from urllib.request import Request, urlopen
import schedule

LOG = logging.getLogger(__name__)
ZONE = "America/New_York"
KEYS = ("FFL_GOOGLE_CLIENT_ID", "FFL_GOOGLE_CLIENT_SECRET", "FFL_GOOGLE_REFRESH_TOKEN")
SOURCE = "fadedforless-v1"
LEASE = 300

def enabled():
    return os.getenv("FFL_CALENDAR_ENABLED") == "1" and all(os.getenv(k) for k in KEYS)

def setup(db, today=None):
    """Idempotent migration. Triggers enqueue in the same transaction as a booking."""
    today = today or schedule.today().isoformat()
    db.execute("""CREATE TABLE IF NOT EXISTS ffl_calendar_jobs (
        appointment INTEGER PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 1,
        synced INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL DEFAULT 0,
        lease INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
        remote_id TEXT NOT NULL DEFAULT ''
    )""")
    for verb, suffix, ident in (
        ("INSERT", "insert", "NEW.id"),
        ("UPDATE OF appt_date, appt_time, status, price, service", "change", "NEW.id"),
        ("DELETE", "delete", "OLD.id"),
    ):
        db.execute(f"""CREATE TRIGGER IF NOT EXISTS ffl_calendar_{suffix}
            AFTER {verb} ON appointments BEGIN
            INSERT INTO ffl_calendar_jobs(appointment) VALUES ({ident})
            ON CONFLICT(appointment) DO UPDATE SET revision=revision+1, due=0, attempts=0;
            END""")
    # Import upcoming bookings when the integration is first enabled. Already
    # tracked appointments retain their revision, including synced cancellations.
    db.execute("""INSERT OR IGNORE INTO ffl_calendar_jobs(appointment)
        SELECT id FROM appointments WHERE status='Confirmed' AND appt_date>=?""", (today,))
    db.commit()

def event_id(appointment):
    return "ffl" + hashlib.sha256(f"fadedforless/visit/{appointment}".encode()).hexdigest()

def payload(appointment, name, price, day, label):
    if price not in ("$10", "$15"):
        raise ValueError("Unknown service price")
    full = price == "$15"
    start = datetime.strptime(f"{day} {label}", "%Y-%m-%d %I:%M %p").replace(tzinfo=schedule.SHOP)
    if datetime.fromtimestamp(start.timestamp(), schedule.SHOP) != start:
        raise ValueError("Invalid Eastern wall time")
    end = datetime.fromtimestamp(start.timestamp() + schedule.duration(price)*60, schedule.SHOP)
    return {
        "summary": f"{name} - {'Full Haircut' if full else 'Trim'}",
        "start": {"dateTime": start.isoformat(), "timeZone": ZONE},
        "end": {"dateTime": end.isoformat(), "timeZone": ZONE},
        "visibility": "private",
        "extendedProperties": {"private": {"fflSource": SOURCE, "fflAppointment": str(appointment)}},
    }

class GoogleError(Exception):
    def __init__(self, status):
        self.status = status
        super().__init__(f"Google Calendar request failed ({status})")

class Calendar:
    """Google Calendar REST API, using only the authorized user's primary calendar."""
    root = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
    def __init__(self):
        self.token = ""
        self.expires = 0

    def _send(self, url, method, data=None, headers=None):
        try:
            with urlopen(Request(url, data=data, headers=headers or {}, method=method), timeout=15) as response:
                raw = response.read()
                return json.loads(raw) if raw else {}
        except HTTPError as exc:
            # Never expose OAuth responses, customer data, or tokens in logs.
            raise GoogleError(exc.code) from None
        except (URLError, TimeoutError):
            raise GoogleError("network") from None

    def _refresh(self):
        client_id, secret, token = (os.environ[k] for k in KEYS)
        data = urlencode({"client_id": client_id, "client_secret": secret,
                          "refresh_token": token, "grant_type": "refresh_token"}).encode()
        result = self._send("https://oauth2.googleapis.com/token", "POST", data,
                            {"Content-Type": "application/x-www-form-urlencoded"})
        self.token = result["access_token"]
        self.expires = time.monotonic() + int(result.get("expires_in", 3600)) - 60

    def request(self, method, ident="", params=None, body=None):
        if time.monotonic() >= self.expires or not self.token:
            self._refresh()
        url = self.root + ("/" + quote(ident, safe="") if ident else "")
        if params:
            url += "?" + urlencode(params)
        data = json.dumps(body).encode() if body is not None else None
        try:
            return self._send(url, method, data, {"Authorization": "Bearer " + self.token,
                                                 "Content-Type": "application/json"})
        except GoogleError as exc:
            if exc.status == 401:
                self.token = ""
                self.expires = 0
            raise

    def get(self, ident):
        try:
            item = self.request("GET", ident)
            return item if item.get("status") != "cancelled" else None
        except GoogleError as exc:
            if exc.status in (404, 410):
                return None
            raise

    def list(self, **params):
        result = []
        while True:
            response = self.request("GET", params={**params, "maxResults": "250"})
            result.extend(x for x in response.get("items", []) if x.get("status") != "cancelled")
            if not response.get("nextPageToken"):
                return result
            params["pageToken"] = response["nextPageToken"]

    def create(self, ident, body):
        return self.request("POST", params={"sendUpdates": "none"}, body={"id": ident, **body})

    def update(self, ident, body):
        return self.request("PATCH", ident, params={"sendUpdates": "none"}, body=body)

    def delete(self, ident):
        try:
            self.request("DELETE", ident, params={"sendUpdates": "none"})
        except GoogleError as exc:
            if exc.status not in (404, 410):
                raise

def owned(item, appointment):
    private = item.get("extendedProperties", {}).get("private", {})
    return (private.get("fflSource") == SOURCE and private.get("fflAppointment") == str(appointment))

def imported(item, appointment):
    return item.get("iCalUID") == f"visit-{appointment}@fadedforless" and not item.get("recurringEventId")

def normalized(title):
    title = title.replace("–", "-").replace("—", "-").strip()
    for suffix in (" - Trim/Fade", " - Fade or Trim", " - Fade", " - Full Haircut (Fade + Trim)"):
        if title.lower().endswith(suffix.lower()):
            title = title[:-len(suffix)] + (" - Full Haircut" if "Full Haircut" in suffix else " - Trim")
    return title.casefold()

def same_slot(item, body):
    try:
        return (not item.get("recurringEventId") and not item.get("recurrence")
                and normalized(item.get("summary", "")) == normalized(body["summary"])
                and datetime.fromisoformat(item["start"]["dateTime"].replace("Z", "+00:00"))
                    == datetime.fromisoformat(body["start"]["dateTime"])
                and datetime.fromisoformat(item["end"]["dateTime"].replace("Z", "+00:00"))
                    == datetime.fromisoformat(body["end"]["dateTime"]))
    except (KeyError, ValueError, TypeError):
        return False

def legacy(item):
    desc = item.get("description", "")
    return ("FADEDFORLESS_AUTO" in desc or desc == "FadedForLess | Gmail booking sync v1")

class Conflict(Exception):
    pass

def reconcile(db, api, appointment, remote_id, row, now):
    """Never modify an unrelated event. Persist adopted IDs before writing Google."""
    ident = remote_id or event_id(appointment)
    item = api.get(ident)
    if item and not (owned(item, appointment) or imported(item, appointment)):
        # A previously recorded legacy script event may not yet be tagged if a
        # previous process crashed immediately before updating it.
        if not (remote_id and legacy(item)):
            raise Conflict("Calendar event ownership conflict")
    if not item:
        candidates = api.list(iCalUID=f"visit-{appointment}@fadedforless")
        candidates = [x for x in candidates if imported(x, appointment)]
        if len(candidates) > 1:
            raise Conflict("Multiple imported appointment events")
        if candidates:
            item = candidates[0]
            ident = item["id"]
    if not row or row[0] != "Confirmed":
        if item:
            api.delete(ident)
        return ident

    _, name, price, day, label = row
    body = payload(appointment, name, price, day, label)
    if not item and datetime.fromisoformat(body["start"]["dateTime"]).timestamp() <= now:
        return ""  # Do not create appointments that already started.
    if not item:
        nearby = api.list(timeMin=body["start"]["dateTime"], timeMax=body["end"]["dateTime"],
                          singleEvents="true")
        matches = [x for x in nearby if same_slot(x, body)]
        if len(matches) > 1 or (matches and not legacy(matches[0])):
            raise Conflict("Matching unmanaged calendar event; review before syncing")
        if matches:
            item = matches[0]
            ident = item["id"]
    # Remember the exact remote ID even if the network fails after the write.
    db.execute("UPDATE ffl_calendar_jobs SET remote_id=? WHERE appointment=?", (ident, appointment))
    db.commit()
    if item:
        private = item.get("extendedProperties", {}).get("private", {})
        body["extendedProperties"]["private"] = {**private, **body["extendedProperties"]["private"]}
        api.update(ident, body)
    else:
        try:
            api.create(ident, body)
        except GoogleError as exc:
            if exc.status != 409:
                raise
            existing = api.get(ident)
            if not existing or not owned(existing, appointment):
                raise Conflict("Calendar event ID conflict") from None
            api.update(ident, body)
    return ident

def drain(db, api, clock=time.time, limit=20):
    """Claim one revision at a time, retry and do not lose concurrent changes."""
    for _ in range(limit):
        now = int(clock())
        lease = now + LEASE
        jobs = db.execute("""UPDATE ffl_calendar_jobs SET lease=?
            WHERE appointment=(SELECT appointment FROM ffl_calendar_jobs
              WHERE synced<revision AND due<=? AND lease<=? ORDER BY due,appointment LIMIT 1)
            RETURNING appointment,revision,remote_id,attempts""", (lease, now, now)).fetchall()
        db.commit()
        if not jobs:
            return
        appointment, revision, remote_id, attempts = jobs[0]
        row = db.execute("""SELECT a.status,u.name,a.price,a.appt_date,a.appt_time
            FROM appointments a JOIN users u ON u.id=a.user_id WHERE a.id=?""", (appointment,)).fetchone()
        try:
            ident = reconcile(db, api, appointment, remote_id, row, now)
        except (GoogleError, Conflict, ValueError) as exc:
            delay = min(3600, 30 * 2**min(attempts, 7))
            db.execute("""UPDATE ffl_calendar_jobs SET lease=0,
                due=CASE WHEN revision=? THEN ? ELSE 0 END,
                attempts=CASE WHEN revision=? THEN attempts+1 ELSE attempts END
                WHERE appointment=? AND lease=?""", (revision, now+delay, revision, appointment, lease))
            LOG.warning("Calendar sync deferred for appointment %s: %s", appointment,
                        exc if isinstance(exc, GoogleError) else type(exc).__name__)
            db.commit()
            if isinstance(exc, GoogleError) and exc.status in (400, 401, 403, 429, "network"):
                return  # Avoid hammering Google during a global outage or consent failure.
            continue
        db.execute("""UPDATE ffl_calendar_jobs SET synced=?,remote_id=?,lease=0,attempts=0,due=0
            WHERE appointment=? AND lease=?""", (revision, ident, appointment, lease))
        db.commit()

_signal = threading.Event()
_guard = threading.Lock()
_started = False

def _worker():
    import libsql
    api = Calendar()
    while enabled():
        _signal.wait(60)
        _signal.clear()
        try:
            db = libsql.connect(database=os.environ["TURSO_DATABASE_URL"], auth_token=os.environ["TURSO_AUTH_TOKEN"])
            try:
                setup(db)
                drain(db, api)
            finally:
                db.close()
        except Exception as exc:
            LOG.warning("Calendar worker deferred (%s).", type(exc).__name__)

def wake():
    global _started
    if not enabled() or not os.getenv("TURSO_DATABASE_URL"):
        return
    with _guard:
        _signal.set()
        if not _started:
            _started = True
            threading.Thread(target=_worker, name="calendar-sync", daemon=True).start()
