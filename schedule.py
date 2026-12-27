"""Availability uses shop-local wall times. Only anonymous openings leave the server."""
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from functools import lru_cache
from threading import RLock

SHOP = ZoneInfo("America/New_York")
WRITE_LOCK = RLock()
WINDOW = 60
WEEK = "mon tue wed thu fri sat sun".split()
TIMES = [(datetime(2000, 1, 1) + timedelta(minutes=i * 30)).strftime("%I:%M %p").lstrip("0") for i in range(48)]

@lru_cache(maxsize=128)
def minutes(label):
    time = datetime.strptime(label.strip(), "%I:%M %p")
    return time.hour * 60 + time.minute

def today():
    return datetime.now(SHOP).date()

def duration(price):
    return 60 if price == "$15" else 30

def openings(conn, length, exclude=None, now=None, single=None):
    now = now or datetime.now(SHOP)
    start = now.date()
    end = start + timedelta(days=WINDOW)
    if single and not start <= single <= end:
        return {}
    if single:
        start = end = single
    settings = dict(conn.execute("SELECT key,value FROM settings WHERE key LIKE 'avail_%'").fetchall())
    rows = conn.execute(
        "SELECT appt_date, appt_time, price, id FROM appointments "
        "WHERE status = 'Confirmed' AND appt_date BETWEEN ? AND ?",
        (start.isoformat(), end.isoformat())
    ).fetchall()
    return openings_from_data(settings, rows, length, exclude, now, single)

def openings_from_data(settings, rows, length, exclude=None, now=None, single=None):
    """Compute slots from a snapshot without more database round trips."""
    now = now or datetime.now(SHOP)
    start = now.date()
    end = start + timedelta(days=WINDOW)
    if single and not start <= single <= end:
        return {}
    if single:
        start = end = single
    taken = {}
    for day, label, price, ident in rows:
        if ident != exclude:
            t = minutes(label)
            taken.setdefault(day, []).append((t, t + duration(price)))
    days = {}
    for i in range((end - start).days + 1):
        day = start + timedelta(days=i)
        iso = day.isoformat()
        key = 'avail_' + WEEK[day.weekday()]
        if settings.get(key + '_closed') == '1':
            continue
        first = minutes(settings.get(key + '_start', settings.get('avail_start', '9:00 AM')))
        close = minutes(settings.get(key + '_end', settings.get('avail_end', '9:00 PM')))
        slots = []
        for t in range(first, close - length + 1, 30):
            if day == now.date() and t <= now.hour * 60 + now.minute:
                continue
            # Exclude wall times that do not exist on the spring clock change.
            dt = datetime.combine(day, datetime.min.time(), SHOP) + timedelta(minutes=t)
            if datetime.fromtimestamp(dt.timestamp(), SHOP) != dt:
                continue
            if any(t < b and a < t + length for a,b in taken.get(iso, ())):
                continue
            slots.append(t // 30)
        if slots:
            days[iso] = slots
    return days

def is_open(conn, day, label, price, exclude=None):
    return label in TIMES and TIMES.index(label) in openings(
        conn, duration(price), exclude=exclude, single=day
    ).get(day.isoformat(), [])

def board(conn, exclude=None):
    # Build both service calendars in a single pair of reads.
    now = datetime.now(SHOP)
    short = openings(conn, 30, exclude, now)
    long = {}
    for day, slots in short.items():
        available = set(slots)
        consecutive = [t for t in slots if t+1 in available]
        if consecutive:
            long[day] = consecutive
    return dict(today=now.date().isoformat(), slots=[short, long], times=TIMES)
