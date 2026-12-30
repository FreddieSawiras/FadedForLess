"""Performance helpers for the Render-hosted site. Public images are unchanged."""
from pathlib import Path
from functools import lru_cache
from collections import defaultdict
import hashlib
from starlette.responses import FileResponse, Response
from starlette.routing import Route

ASSETS = Path(__file__).resolve().parent / "assets"
PUBLIC = frozenset(("logo.png","owner.jpg","style_midfade.jpg","style_lowfade.jpg",
                    "style_lowtaperfade.jpg","style_lineup.jpg","style_beardtrim.jpg","style_undercut.jpg"))

@lru_cache(maxsize=16)
def asset_version(filename):
    if filename not in PUBLIC:
        raise ValueError("Not a public asset")
    return hashlib.sha256((ASSETS / filename).read_bytes()).hexdigest()[:16]

def asset_url(filename):
    return f"/ffl-assets/{filename}?v={asset_version(filename)}"

async def serve_asset(request):
    name = request.path_params["name"]
    if name not in PUBLIC:
        return Response(status_code=404)
    version = asset_version(name)
    cache = "public, max-age=31536000, immutable" if request.query_params.get("v") == version else "no-cache"
    return FileResponse(ASSETS/name, headers={"Cache-Control":cache,"X-Content-Type-Options":"nosniff"})

from reel_assets import routes as reel_asset_routes
routes = [Route("/ffl-assets/{name}", serve_asset, methods=["GET","HEAD"])] + reel_asset_routes

def customer_snapshot(conn):
    """Three fresh queries for the entire owner-only Customers view."""
    customer_rows = conn.execute("SELECT id,name,phone,email,loyalty_punches FROM users ORDER BY name COLLATE NOCASE ASC").fetchall()
    customers = [tuple(row[:4]) for row in customer_rows]
    punches = {row[0]: row[4] or 0 for row in customer_rows}
    appts = defaultdict(list)
    for row in conn.execute("SELECT user_id,id,service,price,appt_date,appt_time,notes,status,used_free_reward FROM appointments ORDER BY user_id,appt_date ASC,appt_time ASC").fetchall():
        appts[row[0]].append(tuple(row[1:]))
    notes = defaultdict(list)
    for row in conn.execute("SELECT user_id,note,created_at FROM style_notes ORDER BY user_id,created_at DESC").fetchall():
        notes[row[0]].append(tuple(row[1:]))
    return {"customers":customers, "punches":punches, "appointments":dict(appts), "notes":dict(notes)}

def customer_stats(snapshot):
    result = []
    for uid,name,phone,_email in snapshot["customers"]:
        confirmed = [row for row in reversed(snapshot["appointments"].get(uid, ())) if row[6]=="Confirmed"]
        services = list(dict.fromkeys(row[1] for row in confirmed))
        result.append({"Full Name":name,"Phone":phone or "-","Total Cuts":len(confirmed),
                       "Cut Type(s)":", ".join(services) if services else "-",
                       "Last Cut":services[0] if services else "-"})
    return result

def ensure_indexes(conn):
    indexes = {
      "ffl_appt_day_status": "CREATE INDEX IF NOT EXISTS ffl_appt_day_status ON appointments(appt_date,status)",
      "ffl_appt_user_date": "CREATE INDEX IF NOT EXISTS ffl_appt_user_date ON appointments(user_id,appt_date,appt_time)",
      "ffl_appt_status_loyalty": "CREATE INDEX IF NOT EXISTS ffl_appt_status_loyalty ON appointments(status,loyalty_checked,appt_date)",
      "ffl_style_user_date": "CREATE INDEX IF NOT EXISTS ffl_style_user_date ON style_notes(user_id,created_at)",
      "ffl_user_referral": "CREATE INDEX IF NOT EXISTS ffl_user_referral ON users(referral_code)",
    }
    existing = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'ffl_%'").fetchall()}
    for name, sql in indexes.items():
        if name not in existing:
            conn.execute(sql)
    if indexes.keys() - existing:
        conn.commit()

