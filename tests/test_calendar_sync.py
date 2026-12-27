"""Offline calendar lifecycle checks. No live Google or production database."""
import os
import sqlite3
import sys
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import calendar_sync as sync

class FakeGoogle:
    def __init__(self):
        self.events = {}
        self.writes = []
        self.fail_after_create = False
        self.before_update = None

    def get(self, ident):
        return self.events.get(ident)

    def list(self, **params):
        if "iCalUID" in params:
            return [x for x in self.events.values() if x.get("iCalUID") == params["iCalUID"]]
        return list(self.events.values())

    def create(self, ident, body):
        if ident in self.events:
            raise sync.GoogleError(409)
        self.events[ident] = {"id": ident, **body}
        self.writes.append(("create", ident))
        if self.fail_after_create:
            self.fail_after_create = False
            raise sync.GoogleError("network")

    def update(self, ident, body):
        if self.before_update:
            callback, self.before_update = self.before_update, None
            callback()
        self.events[ident].update(body)
        self.writes.append(("update", ident))

    def delete(self, ident):
        self.events.pop(ident, None)
        self.writes.append(("delete", ident))

class CalendarTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT);
            CREATE TABLE appointments(id INTEGER PRIMARY KEY, user_id INTEGER,service TEXT,price TEXT,
                appt_date TEXT,appt_time TEXT,status TEXT DEFAULT 'Confirmed');
            INSERT INTO users VALUES (1,'Example Customer');
        """)
        self.now = int(datetime(2027, 3, 12, 12, tzinfo=sync.schedule.SHOP).timestamp())
        self.api = FakeGoogle()
        sync.setup(self.db, "2027-03-12")

    def book(self, ident, price="$15", day="2027-03-13", label="3:30 PM"):
        self.db.execute("INSERT INTO appointments VALUES (?,1,'service',?,?,?,'Confirmed')",
                        (ident,price,day,label))
        self.db.commit()

    def change(self, ident, day, label):
        self.db.execute("UPDATE appointments SET appt_date=?,appt_time=? WHERE id=?", (day,label,ident))
        self.db.commit()

    def cancel(self, ident):
        self.db.execute("UPDATE appointments SET status='Cancelled' WHERE id=?", (ident,))
        self.db.commit()

    def drain(self):
        sync.drain(self.db, self.api, clock=lambda: self.now)

    def test_booking_move_cancel_and_idempotence(self):
        self.book(1)
        self.drain()
        ident = sync.event_id(1)
        event = self.api.events[ident]
        self.assertEqual(event["summary"], "Example Customer - Full Haircut")
        self.assertEqual(event["visibility"], "default")
        self.assertEqual(event["start"]["dateTime"], "2027-03-13T15:30:00-05:00")
        self.assertEqual(event["end"]["dateTime"], "2027-03-13T16:30:00-05:00")
        self.drain()
        self.assertEqual(len(self.api.writes), 1)
        self.change(1, "2027-03-15", "3:30 PM")
        self.drain()
        self.assertEqual(len(self.api.events), 1)
        self.assertEqual(event["start"]["dateTime"], "2027-03-15T15:30:00-04:00")
        self.cancel(1)
        self.drain()
        self.drain()
        self.assertEqual(self.api.events, {})
        self.assertEqual([w[0] for w in self.api.writes], ["create","update","delete"])

    def test_trim_duration_and_no_past_import(self):
        self.book(2, "$10")
        self.book(3, "$10", "2027-03-10")
        self.drain()
        self.assertEqual(len(self.api.events), 1)
        event = self.api.events[sync.event_id(2)]
        self.assertEqual(event["summary"], "Example Customer - Trim")
        self.assertEqual(event["end"]["dateTime"], "2027-03-13T16:00:00-05:00")

    def test_timeout_after_insert(self):
        self.book(1)
        self.api.fail_after_create = True
        self.drain()
        self.assertEqual(len(self.api.events), 1)
        self.now += 60
        self.drain()
        self.assertEqual(len(self.api.events), 1)
        self.assertEqual([x[0] for x in self.api.writes].count("create"), 1)
        self.assertEqual(self.db.execute("SELECT synced=revision FROM ffl_calendar_jobs").fetchone()[0], 1)

    def test_change_during_sync(self):
        self.book(1)
        self.drain()
        self.change(1,"2027-03-15","3:30 PM")
        self.api.before_update = lambda: self.change(1,"2027-03-16","4:00 PM")
        self.drain()
        self.assertEqual(self.api.events[sync.event_id(1)]["start"]["dateTime"], "2027-03-16T16:00:00-04:00")

    def test_legacy_import_keeps_id(self):
        self.book(1)
        self.api.events["already-imported"] = {"id":"already-imported","iCalUID":"visit-1@fadedforless"}
        self.drain()
        self.assertEqual(set(self.api.events), {"already-imported"})
        self.cancel(1)
        self.drain()
        self.assertFalse(self.api.events)

    def test_unmanaged_event_protected_without_duplicate(self):
        self.book(1)
        item = sync.payload(1,"Example Customer","$15","2027-03-13","3:30 PM")
        item.pop("extendedProperties")
        self.api.events["manual"] = {"id":"manual", **item}
        self.drain()
        self.assertEqual(set(self.api.events), {"manual"})
        self.assertEqual(self.api.writes, [])
        self.cancel(1)
        self.drain()
        self.assertEqual(set(self.api.events), {"manual"})

    def test_old_email_script_event_adopted(self):
        self.book(1)
        item = sync.payload(1,"Example Customer","$15","2027-03-13","3:30 PM")
        item.pop("extendedProperties")
        self.api.events["oldscript"] = {"id":"oldscript","description":"FADEDFORLESS_AUTO", **item}
        self.drain()
        self.assertEqual(set(self.api.events), {"oldscript"})
        self.assertTrue(sync.owned(self.api.events["oldscript"],1))
        self.cancel(1)
        self.drain()
        self.assertFalse(self.api.events)

    def test_disabled_without_explicit_enable_and_oauth(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertFalse(sync.enabled())
        with patch.dict(os.environ, {k:"test" for k in sync.KEYS}, clear=True):
            self.assertFalse(sync.enabled())
        with patch.dict(os.environ, {"FFL_CALENDAR_ENABLED":"1"}, clear=True):
            self.assertFalse(sync.enabled())

    def test_activation_seeds_prior_confirmed(self):
        self.db.execute("DROP TRIGGER ffl_calendar_insert")
        self.book(6)
        self.cancel(6)
        self.book(7)
        self.db.commit()
        sync.setup(self.db,"2027-03-12")
        self.drain()
        self.assertEqual(set(self.api.events), {sync.event_id(7)})

if __name__ == "__main__":
    unittest.main()
