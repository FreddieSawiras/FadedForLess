"""Regression checks for the owner-calendar snapshot and authoritative writes."""
import ast
import sqlite3
import sys
import unittest
from pathlib import Path
from datetime import datetime, timedelta
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import schedule as shop

class OwnerScheduleTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript("""
            CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT, email TEXT,
                credit_cents INTEGER, loyalty_free_earned INTEGER);
            CREATE TABLE appointments(id INTEGER PRIMARY KEY, user_id INTEGER,
                service TEXT, price TEXT, appt_date TEXT, appt_time TEXT, status TEXT,
                reminder_sent INTEGER, credit_applied_cents INTEGER,
                used_free_reward INTEGER, loyalty_checked INTEGER);
            CREATE TABLE settings(key TEXT,value TEXT);
            INSERT INTO users VALUES(1,'Test','test@example.invalid',0,0);
        """)
        self.day = shop.today() + timedelta(days=1)
        self.db.execute("INSERT INTO appointments VALUES(1,1,'Full Haircut','$15',?,'9:00 AM','Confirmed',1,100,0,0)",
                        (self.day.isoformat(),))
        self.db.execute("INSERT INTO appointments VALUES(2,1,'Fade or Trim','$10',?,'10:00 AM','Confirmed',1,0,0,0)",
                        (self.day.isoformat(),))
        self.db.commit()
        self.calls = []
        source = Path(__file__).resolve().parents[1] / "app.py"
        names = {"_cancel_visit","admin_cancel_appointment","admin_reschedule_appointment","_move_owner"}
        body = [node for node in ast.parse(source.read_text(encoding="utf8")).body
                if isinstance(node, ast.FunctionDef) and node.name in names]
        self.ns = {"get_conn":lambda:self.db, "shop":shop,
                   "calendar_sync":SimpleNamespace(wake=lambda:self.calls.append("sync")),
                   "refresh_schedule":lambda:self.calls.append("refresh"),
                   "notify_cancel":lambda *a, **k:self.calls.append("cancel"),
                   "notify_reschedule":lambda *a, **k:self.calls.append("move")}
        exec(compile(ast.Module(body=body,type_ignores=[]),str(source),"exec"), self.ns)

    def tearDown(self):
        self.db.close()

    def test_snapshot_and_authoritative_availability_agree(self):
        now = datetime.now(shop.SHOP)
        rows = self.db.execute("SELECT appt_date,appt_time,price,id FROM appointments").fetchall()
        for length in (30,60):
            for exclude in (None,1,2):
                self.assertEqual(shop.openings(self.db,length,exclude,now,single=self.day),
                                 shop.openings_from_data({},rows,length,exclude,now,single=self.day))
        available = shop.openings_from_data({},rows,60,1,now,single=self.day)[self.day.isoformat()]
        self.assertIn(18,available)
        self.assertNotIn(19,available)
        self.assertNotIn(20,available)

    def test_move_validates_stale_and_overlapping_requests_then_syncs(self):
        move = self.ns["admin_reschedule_appointment"]
        expected = (self.day.isoformat(),"9:00 AM")
        self.assertFalse(move(1,self.day,"11:00 AM",expected=("2000-01-01","9:00 AM"))[0])
        self.assertFalse(move(1,self.day,"9:30 AM",expected=expected)[0])
        self.assertTrue(move(1,self.day,"11:00 AM",expected=expected)[0])
        self.assertEqual(self.db.execute("SELECT appt_time,reminder_sent FROM appointments WHERE id=1").fetchone(),
                         ("11:00 AM",0))
        self.assertEqual(self.calls,["sync","refresh","move"])

    def test_cancel_revalidates_and_preserves_credit_and_sync(self):
        cancel = self.ns["admin_cancel_appointment"]
        self.assertFalse(cancel(1,expected=(self.day.isoformat(),"11:00 AM")))
        self.assertTrue(cancel(1,expected=(self.day.isoformat(),"9:00 AM")))
        self.assertFalse(cancel(1,expected=(self.day.isoformat(),"9:00 AM")))
        self.assertEqual(self.db.execute("SELECT status FROM appointments WHERE id=1").fetchone()[0],"Cancelled")
        self.assertEqual(self.db.execute("SELECT credit_cents FROM users WHERE id=1").fetchone()[0],100)
        self.assertEqual(self.calls,["sync","refresh","cancel"])

if __name__ == "__main__":
    unittest.main()
