"""Appointment-scoped payment reminders and loyalty receipts.

A check-off is one transactional SQL statement. Mail is delivered later using
a separate connection. No customer information is kept in the scheduler.
"""
from datetime import datetime, timedelta
from html import escape
import logging
import os
import threading
import time

from schedule import SHOP

CYCLE = 3
BONUS = 1000
LOG = logging.getLogger(__name__)

SCHEMA = (
    """CREATE TABLE IF NOT EXISTS ffl_punch_mail (
        appointment INTEGER NOT NULL, kind TEXT NOT NULL,
        recipient INTEGER NOT NULL, progress INTEGER NOT NULL DEFAULT 0,
        referrer INTEGER, active INTEGER NOT NULL DEFAULT 1,
        due INTEGER NOT NULL, lease INTEGER NOT NULL DEFAULT 0,
        last_sent INTEGER, attempts INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (appointment,kind)
    )""",
    """CREATE INDEX IF NOT EXISTS ffl_mail_ready ON ffl_punch_mail(active,due)""",
    """CREATE TRIGGER IF NOT EXISTS ffl_stop_payment
       AFTER UPDATE OF status,loyalty_checked,appt_date,appt_time ON appointments
       WHEN NEW.status <> 'Confirmed' OR NEW.loyalty_checked <> 0
         OR NEW.appt_date <> OLD.appt_date OR NEW.appt_time <> OLD.appt_time
       BEGIN
         UPDATE ffl_punch_mail SET active=0
         WHERE appointment=NEW.id AND kind='payment';
       END""",
    f"""CREATE TRIGGER IF NOT EXISTS ffl_record_punch
        AFTER INSERT ON ffl_punch_mail WHEN NEW.kind='thanks'
        BEGIN
          UPDATE appointments SET loyalty_checked=1 WHERE id=NEW.appointment;
          UPDATE users SET
            loyalty_punches=NEW.progress % {CYCLE},
            loyalty_free_earned=loyalty_free_earned+(NEW.progress >= {CYCLE}),
            credit_cents=credit_cents+CASE WHEN NEW.referrer IS NULL THEN 0 ELSE {BONUS} END,
            referral_credit_awarded=CASE WHEN NEW.referrer IS NULL
                THEN referral_credit_awarded ELSE 1 END
          WHERE id=NEW.recipient;
          UPDATE users SET credit_cents=credit_cents+{BONUS} WHERE id=NEW.referrer;
          INSERT INTO ffl_punch_mail(appointment,kind,recipient,due)
            SELECT NEW.appointment,'referral',NEW.referrer,NEW.due
            WHERE NEW.referrer IS NOT NULL;
        END""",
)


def setup(db):
    for sql in SCHEMA:
        db.execute(sql)
    db.commit()


def check_off(db, appointment, uid, now):
    rows = db.execute("""
        INSERT INTO ffl_punch_mail(appointment,kind,recipient,due,progress,referrer)
        SELECT a.id,'thanks',u.id,?,u.loyalty_punches+1,
            CASE WHEN u.referral_credit_awarded=0 THEN
              (SELECT id FROM users WHERE referral_code=u.referred_by AND id<>u.id LIMIT 1)
            END
        FROM appointments a JOIN users u ON u.id=a.user_id
        WHERE a.id=? AND a.user_id=? AND a.status='Confirmed' AND a.loyalty_checked=0
        ON CONFLICT(appointment,kind) DO NOTHING RETURNING progress,referrer
    """, (now, appointment, uid)).fetchall()
    db.commit()
    return rows[0] if rows else None


def audit_punch_balances(db, restore=False):
    """Compare current balances with the retained paid-visit receipt journal.

    A dismissed visit is not proof of a punch. A complete, consecutive
    journal ending at progress 1 or 2 is proof of that cycle's balance.
    Never lower a balance, create a reward, or resend a receipt. Ambiguous
    history is reported for review rather than reconstructed from bookings.
    """
    customers = db.execute(
        "SELECT id,name,loyalty_punches FROM users ORDER BY name COLLATE NOCASE"
    ).fetchall()
    history = {}
    for rid, uid, progress, checked, appointment_uid in db.execute(
        """SELECT m.rowid,m.recipient,m.progress,a.loyalty_checked,a.user_id
           FROM ffl_punch_mail m LEFT JOIN appointments a ON a.id=m.appointment
           WHERE m.kind='thanks' ORDER BY m.rowid"""
    ).fetchall():
        history.setdefault(uid, []).append((rid, progress, checked, appointment_uid))

    report = []
    for uid, name, current in customers:
        receipts = history.get(uid, [])
        expected = None
        if not receipts:
            status = "No receipts to verify"
        elif any(type(progress) is not int or not 1 <= progress <= CYCLE
                 or not checked or appointment_uid != uid
                 for _, progress, checked, appointment_uid in receipts):
            status = "Review: incomplete receipt evidence"
        elif any(right[1] != left[1] % CYCLE + 1
                 for left, right in zip(receipts, receipts[1:])):
            status = "Review: receipt sequence changed"
        else:
            last_id, progress, _, _ = receipts[-1]
            expected = progress % CYCLE
            if current == expected:
                status = "Matches receipt history"
            elif type(current) is int and 0 <= current < expected:
                status = "Missing " + str(expected - current)
                if restore:
                    changed = db.execute(
                        """UPDATE users SET loyalty_punches=?
                           WHERE id=? AND loyalty_punches=?
                           AND ?=(SELECT MAX(rowid) FROM ffl_punch_mail
                                  WHERE recipient=? AND kind='thanks')
                           RETURNING loyalty_punches""",
                        (expected, uid, current, last_id, uid),
                    ).fetchall()
                    db.commit()
                    if changed:
                        status = "Restored " + str(expected - current)
                        current = expected
                    else:
                        status = "Review: balance changed; run audit again"
            else:
                status = "Review: count differs; no change"
        report.append({"Customer": name, "Current punches": current,
                       "Receipt balance": expected, "Result": status})
    return report


def set_unpaid(db, appointment, uid, enabled, now):
    if enabled:
        # Re-enabling after Stop never sends a second copy that day.
        rows = db.execute("""
            INSERT INTO ffl_punch_mail(appointment,kind,recipient,due)
            SELECT id,'payment',user_id,? FROM appointments
            WHERE id=? AND user_id=? AND status='Confirmed' AND loyalty_checked=0
              AND used_free_reward=0 AND price IN ('$10','$15')
              AND CAST(substr(price,2) AS INTEGER)*100 > COALESCE(credit_applied_cents,0)
            ON CONFLICT(appointment,kind) DO UPDATE SET active=1
            WHERE active=0 RETURNING appointment
        """, (now, appointment, uid)).fetchall()
    else:
        rows = db.execute("""
            UPDATE ffl_punch_mail SET active=0
            WHERE appointment=? AND recipient=? AND kind='payment' AND active=1
            RETURNING appointment
        """, (appointment, uid)).fetchall()
    db.commit()
    return bool(rows)


def tomorrow(now):
    local = datetime.fromtimestamp(now, SHOP) + timedelta(days=1)
    return int(local.replace(hour=11, minute=0, second=0, microsecond=0).timestamp())


def message(row, origin):
    kind, name, email, progress, referrer, service, day, label, price, credit = row
    who = escape(name.strip().split(' ')[0] or 'there')
    date = datetime.strptime(day, '%Y-%m-%d').strftime('%b %d, %Y')
    visit = f'{escape(service)} on {date} at {escape(label)} ET'
    if kind == 'payment':
        amount = int(price[1:])*100 - (credit or 0)
        due = f'${amount/100:.2f}'
        subject = "A quick payment reminder from FadedForLess"
        body = (f"<h2>{due} remaining</h2><p>Hi {who}, thanks for coming through!</p>"
                f"<p>I still have a balance of <strong>{due}</strong> for your {visit}. "
                "Please send the remaining payment when you can.</p>"
                "<p>If you’ve already paid or something looks off, please reply so I can check. "
                "You don’t need to pay twice.</p>")
    elif kind == 'referral':
        subject = "You earned $10 in referral credit!"
        body = (f"<p>Hi {who}, your friend just completed their first visit. "
                "You’ve got <strong>$10 in credit</strong> toward your next cut.</p>")
    else:
        remaining = CYCLE - progress
        reward = remaining == 0
        subject = ("Your next haircut is free!" if reward else
                   f"Thanks for coming through! {progress}/{CYCLE} punches")
        result = ("You earned a free haircut. Your next cut is on me!"
                  if reward else f"{remaining} more {'cut' if remaining == 1 else 'cuts'} until your next one is free.")
        bonus = "<p>You also earned $10 in referral credit.</p>" if referrer else ""
        body = (f"<h2>Thanks for coming through, {who}!</h2><p>{visit}</p>"
                f"<p><strong>{progress}/{CYCLE} punches</strong></p><p>{result}</p>{bonus}"
                f'<p><a style="color:white" href="{origin}/?page=Book+Now">Book your next cut</a></p>')
    html = (f'<div style="background:#080809;color:#fafafa;padding:24px;font:16px/1.5 Arial,sans-serif">'
            f'<div style="margin:auto;max-width:490px"><img src="{origin}/ffl-assets/logo.png" '
            f'alt="FadedForLess" width="90"><div style="background:#171719;padding:22px;border-radius:18px">'
            f'{body}<p>Freddie<br>FadedForLess</p></div></div></div>')
    return email, subject, html


def drain(db, deliver, origin, clock=time.time, limit=100):
    """Claim each due item once across browser clicks, overlapping jobs and retries."""
    for _ in range(limit):
        now = int(clock())
        lease = now + 180
        claimed = db.execute("""
            UPDATE ffl_punch_mail SET lease=?
            WHERE rowid=(SELECT rowid FROM ffl_punch_mail
              WHERE active=1 AND due<=? AND lease<=? ORDER BY due,rowid LIMIT 1)
            RETURNING appointment,kind,attempts
        """, (lease, now, now)).fetchall()
        db.commit()
        if not claimed:
            return
        appointment, kind, attempts = claimed[0]
        # Check current address, current amount and appointment state just before delivery.
        row = db.execute("""
            SELECT m.kind,u.name,u.email,m.progress,m.referrer,a.service,
                   a.appt_date,a.appt_time,a.price,a.credit_applied_cents
            FROM ffl_punch_mail m JOIN appointments a ON a.id=m.appointment
            JOIN users u ON u.id=m.recipient
            WHERE m.appointment=? AND m.kind=? AND m.active=1 AND m.lease=?
              AND (m.kind<>'payment' OR (a.status='Confirmed' AND a.loyalty_checked=0
                AND a.user_id=m.recipient AND a.used_free_reward=0 AND a.price IN ('$10','$15')
                AND CAST(substr(a.price,2) AS INTEGER)*100 > COALESCE(a.credit_applied_cents,0)))
        """, (appointment,kind,lease)).fetchone()
        params = (appointment,kind,lease)
        if not row:
            db.execute("UPDATE ffl_punch_mail SET active=0,lease=0 WHERE appointment=? AND kind=? AND lease=?",params)
        else:
            try:
                success = deliver(*message(row, origin))
            except Exception:
                success = False
            now = int(clock())
            if success:
                # A stop or check-off while the network request was in flight wins.
                db.execute("""UPDATE ffl_punch_mail SET last_sent=?,due=?,lease=0,attempts=0,
                    active=CASE WHEN kind='payment' THEN active ELSE 0 END
                    WHERE appointment=? AND kind=? AND lease=?""",(now,tomorrow(now),*params))
            else:
                delay = min(3600, 60 * 2**min(attempts,6))
                db.execute("""UPDATE ffl_punch_mail SET attempts=attempts+1,due=?,lease=0
                    WHERE appointment=? AND kind=? AND lease=?""",(now+delay,*params))
                LOG.warning("Punch notification deferred. Mail transport did not confirm delivery.")
        db.commit()


def deliver(to, subject, body):
    if os.getenv("MAIL_WEBHOOK"):
        from mail_delivery import send_webhook
        return send_webhook(to, subject, body)[0]
    from reminder_worker import send_email
    return send_email(to, subject, body)


_signal = threading.Event()
_guard = threading.Lock()
_started = False


def _worker():
    import libsql
    while True:
        _signal.wait(300)
        _signal.clear()
        try:
            db = libsql.connect(database=os.environ["TURSO_DATABASE_URL"],
                                auth_token=os.environ["TURSO_AUTH_TOKEN"])
            try:
                drain(db, deliver, os.environ["RENDER_EXTERNAL_URL"].rstrip("/"))
            finally:
                db.close()
        except Exception:
            LOG.warning("Could not process punch mail. The next run will retry.")


def wake():
    global _started
    if not os.getenv("TURSO_DATABASE_URL"):
        return
    with _guard:
        _signal.set()
        if not _started:
            threading.Thread(target=_worker, name="punch-mail", daemon=True).start()
            _started = True


def scheduler_route():
    """Allow the daily job to wake a sleeping service, never to create mail.

    No input controls the clock, a recipient, a visit or the contents. This
    can only nudge the same due-only poll that runs while the app is awake.
    """
    from starlette.responses import Response
    from starlette.routing import Route
    next_poll = 0

    async def poll(request):
        nonlocal next_poll
        if request.query_params or request.headers.get("content-length","0") != "0":
            return Response(status_code=400)
        now = time.monotonic()
        if now >= next_poll:
            next_poll = now + 60
            wake()
        return Response(status_code=204, headers={"Cache-Control": "no-store"})

    return Route("/ffl-jobs/punch-mail", poll, methods=["POST"])
