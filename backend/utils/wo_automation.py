"""Work Order automation utilities — fully isolated from the Work Orders router.

Provides:
  * `next_wo_no(db, maintenance_type)` — atomic, monotonic counter per prefix (PRM/PRD/CRM).
    Numbers are NEVER reused, even after deletion. Safe under concurrent writers.
  * `parse_frequency(...)` — accepts legacy text labels OR explicit value+unit and yields
    a normalised dict `{ "value": int, "unit": "Days|Weeks|Months|Years", "label": str }`.
  * `add_interval(base_iso, value, unit)` — adds an interval to an ISO date string.
  * `auto_regenerate(db, wo_no, user_email)` — when a Preventive/Predictive WO is closed,
    creates EXACTLY ONE next-cycle WO (status=Scheduled) and marks the source as
    `next_generated=True`. Idempotent — repeated calls are no-ops.
  * `release_due_scheduled_wos(db)` — daily scheduler step: transitions
    Scheduled → Open for WOs whose Target Date is within 30 days and sends chat alerts.
  * `mark_overdue_wos(db)` — daily scheduler step: any non-Closed WO whose target_date
    is in the past gets `is_overdue=True`.
"""
from __future__ import annotations
from datetime import datetime, timezone, timedelta
from typing import Optional, Tuple
import calendar
import logging

logger = logging.getLogger(__name__)

PREFIX_BY_TYPE = {"Preventive": "PRM", "Predictive": "PRD", "Corrective": "CRM"}
PM_TYPES = {"Preventive", "Predictive"}
ALLOWED_UNITS = ("Days", "Weeks", "Months", "Years")

# Legacy frequency labels mapped to normalised (value, unit).
LEGACY_FREQUENCY = {
    "Daily": (1, "Days"),
    "Weekly": (1, "Weeks"),
    "Bi-Weekly": (2, "Weeks"),
    "Monthly": (1, "Months"),
    "2 Months": (2, "Months"),
    "Quarterly": (3, "Months"),
    "Semi-Annual": (6, "Months"),
    "Semi-Annually": (6, "Months"),
    "Annual": (1, "Years"),
    "Annually": (1, "Years"),
    "Yearly": (1, "Years"),
    "2 Years": (2, "Years"),
    "3 Years": (3, "Years"),
    "One-Time": (0, "Days"),
}

# ─────────────────────── counter ───────────────────────
async def next_wo_no(db, maintenance_type: str) -> str:
    """Atomic monotonic counter per prefix. Uses `findOneAndUpdate` with $inc so
    even concurrent inserts never get the same number, and deletions don't reset it."""
    prefix = PREFIX_BY_TYPE.get(maintenance_type, "WO")
    counter_id = f"wo_counter_{prefix}"
    # Seed counter from existing max once (only on first call after migration)
    existing = await db.counters.find_one({"_id": counter_id})
    if not existing:
        last = await db.work_orders.find_one(
            {"work_order_no": {"$regex": f"^{prefix}-\\d+$"}},
            sort=[("work_order_no", -1)],
            projection={"work_order_no": 1}
        )
        seed = 0
        if last and last.get("work_order_no"):
            try:
                seed = int(last["work_order_no"].split("-", 1)[1])
            except (ValueError, IndexError):
                seed = 0
        await db.counters.update_one(
            {"_id": counter_id},
            {"$setOnInsert": {"_id": counter_id, "seq": seed}},
            upsert=True,
        )
    from pymongo import ReturnDocument
    result = await db.counters.find_one_and_update(
        {"_id": counter_id},
        {"$inc": {"seq": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    if not result or "seq" not in result:
        result = await db.counters.find_one({"_id": counter_id})
    seq = int(result["seq"])
    return f"{prefix}-{seq:04d}"


# ─────────────────────── frequency parsing ───────────────────────
def parse_frequency(frequency=None, frequency_value=None, frequency_unit=None) -> Optional[dict]:
    """Resolve frequency into {value, unit, label}.
    Priority: explicit value+unit > legacy text label > None.
    Unknown labels return None so the regen step can decide to skip."""
    if frequency_value is not None and frequency_unit:
        try:
            v = int(frequency_value)
        except (TypeError, ValueError):
            return None
        u = str(frequency_unit).capitalize()
        if u.endswith("s"):
            unit = u if u in ALLOWED_UNITS else (u.rstrip("s") + "s")
        else:
            unit = u + "s"
        if unit not in ALLOWED_UNITS:
            return None
        return {"value": v, "unit": unit, "label": f"{v} {unit}"}

    if frequency:
        s = str(frequency).strip()
        # First try the legacy table
        if s in LEGACY_FREQUENCY:
            v, u = LEGACY_FREQUENCY[s]
            return {"value": v, "unit": u, "label": f"{v} {u}"}
        # Try patterns like "30 Days" / "3 Months" / "1 Year"
        parts = s.split()
        if len(parts) == 2:
            try:
                v = int(parts[0])
            except ValueError:
                return None
            unit = parts[1].capitalize()
            if not unit.endswith("s"):
                unit = unit + "s"
            if unit in ALLOWED_UNITS:
                return {"value": v, "unit": unit, "label": f"{v} {unit}"}
    return None


def add_interval(base_iso: str, value: int, unit: str) -> Optional[str]:
    """Add (value, unit) interval to an ISO date string. Returns ISO date string."""
    if not base_iso:
        return None
    try:
        d = datetime.fromisoformat(str(base_iso).replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    if unit == "Days":
        d = d + timedelta(days=int(value))
    elif unit == "Weeks":
        d = d + timedelta(weeks=int(value))
    elif unit == "Months":
        m = d.month - 1 + int(value)
        y = d.year + m // 12
        m = m % 12 + 1
        day = min(d.day, calendar.monthrange(y, m)[1])
        d = d.replace(year=y, month=m, day=day)
    elif unit == "Years":
        y = d.year + int(value)
        try:
            d = d.replace(year=y)
        except ValueError:  # Feb 29 of non-leap year
            d = d.replace(year=y, day=28)
    return d.isoformat()


# ─────────────────────── auto-regenerate on closure ───────────────────────
# Exact field list to COPY (per user spec)
COPY_FIELDS = [
    "work_title", "maintenance_type", "work_type", "priority",
    "parent_asset_id", "asset_ids", "asset_id",
    "asset_sub_type_id", "asset_description",
    "area_location_service", "discipline",
    "manufacturer", "model", "serial_number",
    "job_plan_file", "frequency", "frequency_value", "frequency_unit",
    "assigned_to", "assigned_to_team",
    # legacy compatibility
    "location", "project_wbs",
]
# Fields explicitly cleared on regen (per user spec)
RESET_FIELDS = [
    "start_date", "work_completion_date", "closed_by", "completed_by",
    "man_hours", "downtime_hours", "operation_hours",
    "materials", "tools", "report_file", "prework_postwork_photo",
    "actual_cost", "failure_mode", "root_cause", "corrective_action",
    "approval_id", "closed_at", "is_overdue", "released_at",
    "next_generated", "generated_from_wo_no", "auto_generated",
]


async def auto_regenerate(db, wo_no: str, *, force_unflag: bool = False) -> Optional[dict]:
    """Generate the NEXT scheduled WO for a Preventive/Predictive WO that just closed.
    Idempotent: refuses to regen if the source already has `next_generated=True`.

    Returns the new WO dict on success, None on skip (wrong type / no frequency /
    already regenerated / invalid completion date).
    """
    src = await db.work_orders.find_one({"work_order_no": wo_no})
    if not src:
        return None
    if src.get("maintenance_type") not in PM_TYPES:
        return None
    if src.get("next_generated") and not force_unflag:
        return None  # idempotent guard
    freq = parse_frequency(
        src.get("frequency"),
        src.get("frequency_value"),
        src.get("frequency_unit"),
    )
    if not freq or freq["value"] <= 0:
        logger.info("auto_regenerate: %s has no parseable frequency; skipping", wo_no)
        return None

    base = src.get("work_completion_date") or src.get("closed_at") or datetime.now(timezone.utc).isoformat()
    next_target = add_interval(base, freq["value"], freq["unit"])
    if not next_target:
        logger.info("auto_regenerate: %s could not compute next target date; skipping", wo_no)
        return None

    new_no = await next_wo_no(db, src["maintenance_type"])
    now = datetime.now(timezone.utc).isoformat()

    new_wo = {f: src.get(f) for f in COPY_FIELDS if f in src}
    new_wo.update({
        "work_order_no": new_no,
        "wo_status": "Scheduled",
        "target_date": next_target,
        "frequency": freq["label"],
        "frequency_value": freq["value"],
        "frequency_unit": freq["unit"],
        "requested_by": "System (Auto)",
        "generated_from_wo_no": wo_no,
        "auto_generated": True,
        "next_generated": False,
        "is_overdue": False,
        "released_at": None,
        "created_at": now,
        "updated_at": now,
    })
    for f in RESET_FIELDS:
        new_wo.pop(f, None)
    # Re-set fields we want preserved that were dropped by RESET_FIELDS above
    new_wo["auto_generated"] = True
    new_wo["generated_from_wo_no"] = wo_no

    await db.work_orders.insert_one(new_wo)
    await db.work_orders.update_one(
        {"work_order_no": wo_no},
        {"$set": {"next_generated": True, "next_wo_no": new_no, "next_generated_at": now}},
    )
    new_wo.pop("_id", None)
    logger.info("auto_regenerate: %s closed → created %s (target=%s)", wo_no, new_no, next_target[:10])
    return new_wo


# ─────────────────────── chat notification helpers ───────────────────────
async def _chat_send(db, to_email: str, body: str, related_id: str):
    if not to_email:
        return
    try:
        from routers.chat import system_message
        await system_message(db, to_email, body, "work_order", related_id)
    except Exception as e:  # noqa: BLE001
        logger.debug("chat send failed: %s", e)


async def _notify_recipients_for_wo(db, wo: dict, body: str):
    """Send chat messages to assigned_to + their reporting manager + discipline owner."""
    recipients = set()
    assigned = wo.get("assigned_to")
    if assigned:
        recipients.add(assigned)

    # Reporting manager via employees lookup
    if assigned:
        emp = await db.employees.find_one({"$or": [{"employee_id": assigned}, {"email": assigned}]})
        if emp and emp.get("reporting_manager"):
            mgr = emp["reporting_manager"]
            mgr_emp = await db.employees.find_one({"employee_id": mgr})
            if mgr_emp and mgr_emp.get("email"):
                recipients.add(mgr_emp["email"])

    # Discipline owner — any active employee whose job_title contains the discipline keyword
    disc = wo.get("discipline")
    if disc:
        async for d_emp in db.employees.find({"job_title": {"$regex": disc, "$options": "i"}}, limit=3):
            if d_emp.get("email"):
                recipients.add(d_emp["email"])

    for r in recipients:
        await _chat_send(db, r, body, wo.get("work_order_no", ""))


# ─────────────────────── daily scheduler steps ───────────────────────
async def release_due_scheduled_wos(db, *, window_days: int = 30) -> dict:
    """Promote Scheduled PM/PdM WOs whose target_date is ≤ today+window_days to Open.
    Returns {"released": [..wo_no..]} for logging/testing."""
    now = datetime.now(timezone.utc)
    horizon = now + timedelta(days=int(window_days))
    horizon_iso = horizon.isoformat()
    released = []
    cursor = db.work_orders.find({
        "wo_status": "Scheduled",
        "maintenance_type": {"$in": list(PM_TYPES)},
        "target_date": {"$lte": horizon_iso},
    })
    async for wo in cursor:
        await db.work_orders.update_one(
            {"work_order_no": wo["work_order_no"]},
            {"$set": {"wo_status": "Open", "released_at": now.isoformat(),
                      "updated_at": now.isoformat()}},
        )
        released.append(wo["work_order_no"])

        # In-app chat notification + in-app notifications row
        body = (
            f"📋 Work Order Released: {wo.get('work_order_no')} — {wo.get('work_title') or ''}. "
            f"Asset: {wo.get('asset_id') or (wo.get('asset_ids') or [None])[0] or '-'}. "
            f"Target Date: {str(wo.get('target_date') or '')[:10]}"
        )
        await _notify_recipients_for_wo(db, wo, body)

        # Also create notification rows for the bell
        try:
            from utils.notifications import create_notification
            recipients = {wo.get("assigned_to")}
            for r in recipients:
                if r:
                    await create_notification(
                        db, r, "Work Order Released (Due Soon)", body,
                        n_type="work_order", severity="warning",
                        reference_id=wo["work_order_no"], link="/work-orders",
                    )
        except Exception as e:  # noqa: BLE001
            logger.debug("notify create failed: %s", e)
    return {"released": released, "count": len(released)}


async def mark_overdue_wos(db) -> dict:
    """Flag work orders whose target_date passed and status is not Closed."""
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    result = await db.work_orders.update_many(
        {
            "wo_status": {"$nin": ["Closed", "Completed", "Cancelled"]},
            "target_date": {"$lt": now_iso, "$ne": None, "$exists": True},
            "is_overdue": {"$ne": True},
        },
        {"$set": {"is_overdue": True, "updated_at": now_iso}},
    )
    return {"updated": getattr(result, "modified_count", 0)}


async def run_wo_automation_daily(db):
    """Composite daily job: release window + overdue flag."""
    try:
        r = await release_due_scheduled_wos(db)
        o = await mark_overdue_wos(db)
        logger.info("WO automation: released=%s overdue_flagged=%s", r.get("count", 0), o.get("updated", 0))
    except Exception as e:  # noqa: BLE001
        logger.error("WO automation error: %s", e)


# Also exposed for backfill / utility
def get_wo_prefix(maintenance_type: str) -> str:
    return PREFIX_BY_TYPE.get(maintenance_type, "WO")
