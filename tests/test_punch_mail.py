"""Payment and loyalty invariants with disposable records and an offline mailbox."""
import sqlite3
import sys
import unittest
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import punch_mail as pm


class MailTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE users(id INTEGER PRIMARY KEY,name,email,loyalty_punches DEFAULT 0,
                loyalty_free_earned DEFAULT 0,credit_cents DEFAULT 0,referral_code,referred_by,
                referral_credit_awarded DEFAULT 0);
            CREATE TABLE appointments(id INTEGER PRIMARY KEY,user_id,service,price,appt_date,
                appt_time,status DEFAULT 'Confirmed',loyalty_checked DEFAULT 0,
                used_free_reward DEFAULT 0,credit_applied_cents DEFAULT 0);
            INSERT INTO users(id,name,email,referral_code) VALUES
                (1,'A&B Test','a@example.invalid','FIRST'),(2,'Visitor','b@example.invalid','SECOND');
        """)
        pm.setup(self.db)
        pm.setup(self.db)
        self.now = int(datetime(2027,3,13,22,30,tzinfo=pm.SHOP).timestamp())
        self.mail = []
        self.visit(1)

    def visit(self, ident):
        self.db.execute("""INSERT INTO appointments(id,user_id,service,price,appt_date,appt_time)
            VALUES (?,1,'Full Haircut','$15','2027-03-13','1:00 PM')""",(ident,))
        self.db.commit()

    def remind(self, enabled=True):
        return pm.set_unpaid(self.db, 1, 1, enabled, self.now)

    def flush(self, send=None):
        pm.drain(self.db, send or (lambda *args: self.mail.append(args) or True),
                 "https://example.invalid",lambda:self.now)

    def advance(self):
        self.now=pm.tomorrow(self.now)

    def test_daily_stops_at_payment(self):
        self.db.execute("UPDATE appointments SET credit_applied_cents=1000")
        self.assertFalse(pm.set_unpaid(self.db,1,2,True,self.now))
        self.assertTrue(self.remind())
        self.assertFalse(self.remind())
        self.flush()
        self.flush()
        self.assertEqual(len(self.mail),1)
        self.assertIn("$5.00", self.mail[0][2])
        self.assertIn("A&amp;B", self.mail[0][2])
        self.assertEqual(self.db.execute("SELECT loyalty_punches FROM users WHERE id=1").fetchone()[0],0)
        self.advance()
        self.assertEqual(datetime.fromtimestamp(self.now,pm.SHOP).hour,11)
        self.now-=1
        self.flush()
        self.assertEqual(len(self.mail),1)
        self.now+=1
        self.flush()
        self.flush()
        self.assertEqual(len(self.mail),2)
        self.assertEqual(pm.check_off(self.db,1,1,self.now),(1,None))
        self.assertIsNone(pm.check_off(self.db,1,1,self.now))
        self.assertFalse(self.remind())
        self.flush()
        self.advance()
        self.flush()
        self.assertEqual(len(self.mail),3)
        self.assertIn("1/3 punches",self.mail[-1][2])
        self.assertIn("2 more cuts",self.mail[-1][2])

    def test_dont_collect_on_zero(self):
        for free,credit in ((1,0),(0,1500),(0,2000)):
            self.db.execute("UPDATE appointments SET used_free_reward=?,credit_applied_cents=?",(free,credit))
            self.assertFalse(self.remind())
        self.flush()
        self.assertEqual(self.mail,[])

    def test_immediate_paid_click_cancels_unsent_reminder(self):
        self.remind()
        pm.check_off(self.db,1,1,self.now)
        self.flush()
        self.assertEqual(len(self.mail),1)
        self.assertIn("Thanks",self.mail[0][1])

    def test_stop_and_reenable_same_day(self):
        self.remind()
        self.flush()
        self.remind(False)
        self.remind()
        self.flush()
        self.assertEqual(len(self.mail),1)
        self.remind(False)
        self.advance()
        self.flush()
        self.assertEqual(len(self.mail),1)

    def test_cancel_dismiss_or_reschedule(self):
        for change in ("status='Cancelled'","loyalty_checked=1","appt_date='2027-03-15'","appt_time='2:00 PM'"):
            self.db.execute("UPDATE appointments SET status='Confirmed',loyalty_checked=0")
            self.assertTrue(self.remind())
            self.db.execute("UPDATE appointments SET "+change)
            self.flush()
        self.assertEqual(self.mail,[])

    def test_reminder_in_flight_cannot_restart(self):
        self.remind()
        def midway(*args):
            if "payment reminder" not in args[1]:
                self.mail.append(args)
                return True
            self.flush()
            pm.check_off(self.db,1,1,self.now)
            return True
        self.flush(midway)
        self.advance()
        self.flush()
        self.assertEqual(len(self.mail),1)
        self.assertIn('Thanks',self.mail[0][1])

    def test_progress_and_referral_once(self):
        self.db.execute("UPDATE users SET referred_by='SECOND' WHERE id=1")
        for i in (1,2,3):
            if i>1:
                self.visit(i)
            self.assertEqual(pm.check_off(self.db,i,1,self.now),(i,2 if i==1 else None))
            self.flush()
        customer=[m for m in self.mail if m[0]=='a@example.invalid']
        self.assertEqual(len(customer),3)
        self.assertEqual(len(self.mail),4)
        self.assertIn('1 more cut until',customer[1][2])
        self.assertIn('3/3 punches',customer[2][2])
        self.assertIn('free haircut',customer[2][2])
        self.assertEqual(self.db.execute("SELECT credit_cents,loyalty_punches,loyalty_free_earned FROM users ORDER BY id").fetchall(),
                         [(1000,0,1),(1000,0,0)])

    def test_failed_mail_recovers_without_repeating_punch(self):
        pm.check_off(self.db,1,1,self.now)
        self.flush(lambda *args: False)
        self.flush()
        self.assertFalse(self.mail)
        self.now+=61
        self.flush()
        self.flush()
        self.assertEqual(len(self.mail),1)
        self.assertEqual(self.db.execute("SELECT loyalty_punches FROM users WHERE id=1").fetchone()[0],1)


    def test_audit_repairs_only_recorded_missing_punches(self):
        pm.check_off(self.db,1,1,self.now)
        self.visit(2)
        pm.check_off(self.db,2,1,self.now)
        self.db.execute("UPDATE users SET loyalty_punches=0 WHERE id=1")
        self.db.commit()
        before = pm.audit_punch_balances(self.db)
        self.assertEqual(before[0]["Result"],"Missing 2")
        self.assertEqual(before[1]["Result"],"No receipts to verify")
        repaired = pm.audit_punch_balances(self.db,restore=True)
        self.assertEqual(repaired[0]["Result"],"Restored 2")
        self.assertEqual(repaired[0]["Current punches"],2)
        self.assertEqual(pm.audit_punch_balances(self.db,restore=True)[0]["Result"],"Matches receipt history")
        self.assertEqual(self.db.execute("SELECT loyalty_punches,loyalty_free_earned,credit_cents FROM users ORDER BY id").fetchall(),
                         [(2,0,0),(0,0,0)])
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM ffl_punch_mail").fetchone()[0],2)

    def test_audit_does_not_repair_ambiguous_sequence_or_reduce_balance(self):
        pm.check_off(self.db,1,1,self.now)
        self.db.execute("UPDATE users SET loyalty_punches=2 WHERE id=1")
        self.db.commit()
        self.assertIn("Review:",pm.audit_punch_balances(self.db,restore=True)[0]["Result"])
        self.assertEqual(self.db.execute("SELECT loyalty_punches FROM users WHERE id=1").fetchone()[0],2)
        self.visit(2)
        pm.check_off(self.db,2,1,self.now)
        self.assertEqual(pm.audit_punch_balances(self.db,restore=True)[0]["Result"],"Review: receipt sequence changed")


if __name__ == "__main__":
    unittest.main()
