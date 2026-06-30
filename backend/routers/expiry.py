"""Consolidated expiry view + Outlook ICS calendar feed.
- GET /api/expiry/upcoming?days=30 → all expiring items across PAT/Training/Tools/Calibration
- GET /api/expiry/calendar.ics?token=... → ICS calendar feed for Outlook/Google Calendar subscription
"""
from fastapi import APIRouter, Request, HTTPException, Response
from datetime import datetime, timezone, timedelta
from typing import Optional
import secrets

from utils.auth_utils import get_current_user

router = APIRouter()


async def _get_lead_time(db) -> dict:
    doc = await db.settings.find_one({"key": "expiry_lead_time"}, {"_id": 0})
    if doc and isinstance(doc.get("value"), dict):
        v = doc["value"]
        return {
            "lead_warning": int(v.get("lead_warning", v.get("days_warning", 30))),
            "lead_notice": int(v.get("lead_notice", 14)),
            "lead_critical": int(v.get("lead_critical", v.get("days_critical", 7)))
        }
    return {"lead_warning": 30, "lead_notice": 14, "lead_critical": 7}


def _classify(days_left: int) -> str:
    """Legacy 4-tier taxonomy kept for back-compat."""
    if days_left < 0:
        return "OVERDUE"
    if days_left <= 7:
        return "DUE SOON"
    if days_left <= 30:
        return "EXPIRING"
    return "UPCOMING"


def _simple_status(days_left: int, lead: dict) -> dict:
    """User-spec 3-tier taxonomy: Valid / Expiring Soon / Expired with severity."""
    if days_left < 0:
        return {"status": "Expired", "severity": "critical"}
    if days_left <= lead["lead_critical"]:
        return {"status": "Expiring Soon", "severity": "critical"}
    if days_left <= lead["lead_notice"]:
        return {"status": "Expiring Soon", "severity": "warning"}
    if days_left <= lead["lead_warning"]:
        return {"status": "Expiring Soon", "severity": "notice"}
    return {"status": "Valid", "severity": "ok"}


def _parse_dt(s: Optional[str]) -> Optional[datetime]:
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except Exception:
        return None


@router.get("/upcoming")
async def upcoming_expiries(request: Request, days: int = 90,
                            lead_warning: Optional[int] = None,
                            lead_notice: Optional[int] = None,
                            lead_critical: Optional[int] = None):
    """Returns all PAT/Training/Tool/Calibration items expiring within `days` days OR overdue.
    Each item carries a 4-tier legacy `status` and a 3-tier simple `expiry_status`
    (Valid / Expiring Soon / Expired) + `severity` (ok/notice/warning/critical)."""
    db = request.app.mongodb
    await get_current_user(request, db)
    # Resolve lead times: query params override settings; settings override defaults
    lead = await _get_lead_time(db)
    if lead_warning is not None:
        lead["lead_warning"] = int(lead_warning)
    if lead_notice is not None:
        lead["lead_notice"] = int(lead_notice)
    if lead_critical is not None:
        lead["lead_critical"] = int(lead_critical)

    now = datetime.now(timezone.utc)
    horizon = now + timedelta(days=max(1, min(days, 365)))

    items = []

    async def add_item(*, kind, item_id, title, due_str, owner=None, location=None, link=None):
        due = _parse_dt(due_str)
        if not due:
            return
        if due > horizon:
            return
        days_left = (due - now).days
        s = _simple_status(days_left, lead)
        items.append({
            "type": kind,
            "id": item_id,
            "title": title,
            "due_date": due_str,
            "days_left": days_left,
            "status": _classify(days_left),       # legacy
            "expiry_status": s["status"],          # 3-tier
            "severity": s["severity"],
            "owner": owner,
            "location": location,
            "link": link,
        })

    # PAT tests
    async for t in db.pat_tests.find({}, {"_id": 0}):
        await add_item(kind="pat_test", item_id=t.get("equipment_id"),
                       title=t.get("equipment_name") or t.get("equipment_id") or "PAT Test",
                       due_str=t.get("re_test_due_date"),
                       owner=t.get("owner") or t.get("test_engineer"),
                       location=t.get("location"), link="/pat-tests")

    # Training
    async for tr in db.training_plans.find({}, {"_id": 0}):
        await add_item(kind="training", item_id=tr.get("certificate_number") or tr.get("employee_email"),
                       title=f"{tr.get('training_name') or 'Training'} — {tr.get('full_name') or tr.get('employee_email') or ''}",
                       due_str=tr.get("expiry_date"),
                       owner=tr.get("employee_email"), link="/training")

    # Tools (calibration)
    async for tool in db.tools.find({}, {"_id": 0}):
        await add_item(kind="tool_calibration", item_id=tool.get("tool_id"),
                       title=f"{tool.get('tool_name') or 'Tool'} ({tool.get('tool_id')})",
                       due_str=tool.get("next_calibration_date"),
                       owner=tool.get("responsible_person") or tool.get("handover_to"),
                       location=tool.get("location"), link="/tools")

    # Sort: overdue first (most overdue at top), then ascending days_left
    items.sort(key=lambda x: (x["days_left"] >= 0, x["days_left"]))

    counts = {
        "expired": sum(1 for i in items if i["expiry_status"] == "Expired"),
        "expiring_soon": sum(1 for i in items if i["expiry_status"] == "Expiring Soon"),
        "valid": sum(1 for i in items if i["expiry_status"] == "Valid"),
        # severity buckets
        "critical": sum(1 for i in items if i["severity"] == "critical"),
        "warning": sum(1 for i in items if i["severity"] == "warning"),
        "notice": sum(1 for i in items if i["severity"] == "notice"),
        # legacy keys (kept for back-compat)
        "overdue": sum(1 for i in items if i["days_left"] < 0),
        "due_soon": sum(1 for i in items if 0 <= i["days_left"] <= 7),
    }

    by_module = {
        "pat_test": sum(1 for i in items if i["type"] == "pat_test"),
        "training": sum(1 for i in items if i["type"] == "training"),
        "tool_calibration": sum(1 for i in items if i["type"] == "tool_calibration"),
    }

    return {
        "horizon_days": days,
        "lead_time": lead,
        "items": items,
        "counts": counts,
        "by_module": by_module,
    }


def _ics_dt(s: str) -> str:
    """Format ISO datetime into ICS YYYYMMDDTHHMMSSZ form."""
    dt = _parse_dt(s)
    if not dt:
        dt = datetime.now(timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def _ics_escape(s: str) -> str:
    if not s:
        return ""
    return str(s).replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


@router.get("/calendar.ics")
async def calendar_ics(request: Request, token: Optional[str] = None):
    """ICS calendar feed for Outlook / Google Calendar subscription. Token is the user's
    long-lived calendar token (issued via /api/expiry/calendar-token)."""
    db = request.app.mongodb
    if not token:
        raise HTTPException(401, "token query parameter required")
    user = await db.users.find_one({"calendar_token": token}, {"_id": 0, "email": 1, "calendar_token": 1})
    if not user:
        raise HTTPException(401, "invalid calendar token")

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//CMMS GLENSOL//Expiry Calendar//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:CMMS — Due & Expiring",
        "X-WR-TIMEZONE:UTC"
    ]
    now_stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

    # Pull upcoming items (use a +365d horizon; also drop very old items beyond -365d past)
    now = datetime.now(timezone.utc)
    horizon = now + timedelta(days=365)
    past_cutoff = now - timedelta(days=365)

    async def emit(cat, uid_prefix, title, due_str, location=None, description=None, owner=None):
        if not due_str:
            return
        due = _parse_dt(due_str)
        if not due:
            return
        if due > horizon or due < past_cutoff:
            return
        # All-day event on the due date
        dt_str = due.strftime("%Y%m%dT%H%M%SZ")
        lines.extend([
            "BEGIN:VEVENT",
            f"UID:{uid_prefix}@cmms-glensol",
            f"DTSTAMP:{now_stamp}",
            f"DTSTART:{dt_str}",
            f"DTEND:{dt_str}",
            f"SUMMARY:[{cat}] {_ics_escape(title)}",
            f"DESCRIPTION:{_ics_escape(description or '')}{_ics_escape(' · Owner: ' + owner if owner else '')}",
            f"LOCATION:{_ics_escape(location or '')}",
            "BEGIN:VALARM",
            "TRIGGER:-P7D",
            "ACTION:DISPLAY",
            f"DESCRIPTION:CMMS due in 7 days — {_ics_escape(title)}",
            "END:VALARM",
            "END:VEVENT"
        ])

    async for t in db.pat_tests.find({}, {"_id": 0}):
        await emit("PAT", f"pat-{t.get('equipment_id')}", t.get("equipment_name") or t.get("equipment_id"),
                   t.get("re_test_due_date"), t.get("location"), "PAT re-test", t.get("owner"))

    async for tr in db.training_plans.find({}, {"_id": 0}):
        await emit("TRAINING", f"tr-{tr.get('certificate_number') or tr.get('employee_email')}",
                   f"{tr.get('training_name')} — {tr.get('full_name') or tr.get('employee_email')}",
                   tr.get("expiry_date"), None, "Training expiry", tr.get("employee_email"))

    async for tool in db.tools.find({}, {"_id": 0}):
        await emit("TOOL", f"tool-{tool.get('tool_id')}", f"{tool.get('tool_name')} ({tool.get('tool_id')})",
                   tool.get("next_calibration_date"), tool.get("location"), "Tool calibration", tool.get("responsible_person"))

    lines.append("END:VCALENDAR")
    ics = "\r\n".join(lines) + "\r\n"
    return Response(
        content=ics,
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": "inline; filename=cmms-expiry.ics"}
    )


@router.post("/calendar-token")
async def issue_calendar_token(request: Request):
    """Rotate/issue a personal calendar feed token. The user appends this to their
    Outlook/Google Calendar subscribe URL: /api/expiry/calendar.ics?token=..."""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    token = secrets.token_urlsafe(24)
    await db.users.update_one({"email": user["email"]}, {"$set": {"calendar_token": token}})
    base = str(request.base_url).rstrip("/")
    return {"token": token, "url": f"{base}/api/expiry/calendar.ics?token={token}"}


@router.put("/lead-time")
async def update_lead_time(request: Request):
    """Admin updates the 3-tier configurable lead time (lead_warning / lead_notice / lead_critical).
    Accepts legacy 2-tier keys (days_warning / days_critical) as fallback for backward compatibility."""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    if user.get("role") != "Admin":
        raise HTTPException(403, "Admin only")
    body = await request.json()
    value = {
        "lead_warning": int(body.get("lead_warning", body.get("days_warning", 30))),
        "lead_notice": int(body.get("lead_notice", 14)),
        "lead_critical": int(body.get("lead_critical", body.get("days_critical", 7))),
    }
    await db.settings.update_one(
        {"key": "expiry_lead_time"},
        {"$set": {"key": "expiry_lead_time", "value": value}},
        upsert=True,
    )
    return value
