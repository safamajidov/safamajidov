from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict
from typing import Optional, List
from datetime import datetime, timezone
from utils.auth_utils import get_current_user
from utils.audit import log_audit
from utils.notifications import create_notification, notify_role
from utils.wo_automation import next_wo_no, parse_frequency, auto_regenerate

router = APIRouter()

class WorkOrderCreate(BaseModel):
    model_config = ConfigDict(extra="allow")
    work_title: str
    maintenance_type: str
    work_type: str
    priority: str
    asset_ids: List[str]
    assigned_to: Optional[str] = None
    assigned_to_team: Optional[List[str]] = None
    frequency: Optional[str] = None
    target_date: Optional[str] = None
    description: Optional[str] = None
    estimated_hours: Optional[float] = None
    project_wbs: Optional[str] = None
    # Extended fields
    request_no: Optional[str] = None
    asset_sub_type_id: Optional[str] = None
    discipline: Optional[str] = None
    area_location_service: Optional[str] = None
    job_plan_file: Optional[str] = None
    permit_no: Optional[str] = None
    isolation_no: Optional[str] = None
    materials: Optional[str] = None
    tools: Optional[str] = None
    client_representative: Optional[str] = None
    remarks: Optional[str] = None

class WorkOrderUpdate(BaseModel):
    model_config = ConfigDict(extra="allow")
    work_title: Optional[str] = None
    work_type: Optional[str] = None
    priority: Optional[str] = None
    wo_status: Optional[str] = None
    assigned_to: Optional[str] = None
    assigned_to_team: Optional[List[str]] = None
    asset_ids: Optional[List[str]] = None
    start_date: Optional[str] = None
    work_completion_date: Optional[str] = None
    man_hours: Optional[float] = None
    downtime_hours: Optional[float] = None
    operation_hours: Optional[float] = None
    actual_cost: Optional[float] = None
    remarks: Optional[str] = None
    failure_mode: Optional[str] = None
    root_cause: Optional[str] = None
    corrective_action: Optional[str] = None
    # Extended
    request_no: Optional[str] = None
    asset_sub_type_id: Optional[str] = None
    discipline: Optional[str] = None
    area_location_service: Optional[str] = None
    job_plan_file: Optional[str] = None
    permit_no: Optional[str] = None
    isolation_no: Optional[str] = None
    materials: Optional[str] = None
    tools: Optional[str] = None
    report_file: Optional[str] = None
    prework_postwork_photo: Optional[str] = None
    client_representative: Optional[str] = None
    closed_by: Optional[str] = None


async def _generate_wo_no(db, maintenance_type: str) -> str:
    """Atomic counter-backed WO number. NEVER reused."""
    return await next_wo_no(db, maintenance_type)


@router.get("")
async def get_work_orders(request: Request, status: Optional[str] = None, asset_id: Optional[str] = None, view: Optional[str] = None):
    """List work orders.
    `view=active` (default) → excludes Scheduled (future-only) WOs from the main list.
    `view=scheduled` → only Scheduled.
    `view=all` → everything.
    """
    db = request.app.mongodb
    await get_current_user(request, db)

    from utils.paging import parse_paging, build_filter
    skip, limit, q = parse_paging(request.query_params)

    query = {}
    if status:
        query["wo_status"] = status
    if asset_id:
        query["asset_ids"] = asset_id
    if not status:
        v = (view or "active").lower()
        if v == "active":
            query["wo_status"] = {"$ne": "Scheduled"}
        elif v == "scheduled":
            query["wo_status"] = "Scheduled"
        # "all" → no filter

    flt = build_filter(q, ["work_order_no", "work_title", "assigned_to", "priority", "wo_status", "maintenance_type", "discipline", "permit_no"], base=query)

    if request.query_params.get("paged") == "1" or q or request.query_params.get("skip") or request.query_params.get("limit"):
        total = await db.work_orders.count_documents(flt)
        items = await db.work_orders.find(flt, {"_id": 0}).sort("created_at", -1).skip(skip).limit(limit).to_list(limit)
        return {"items": items, "total": total, "skip": skip, "limit": limit}

    work_orders = await db.work_orders.find(query, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return work_orders


@router.get("/{work_order_no}")
async def get_work_order(request: Request, work_order_no: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    wo = await db.work_orders.find_one({"work_order_no": work_order_no}, {"_id": 0})
    if not wo:
        raise HTTPException(status_code=404, detail="Work order not found")
    return wo


@router.post("")
async def create_work_order(request: Request, data: WorkOrderCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    if not data.asset_ids:
        raise HTTPException(status_code=400, detail="At least one asset is required")
    
    # Validate assets exist
    assets = await db.assets.find({"asset_id": {"$in": data.asset_ids}}, {"_id": 0}).to_list(100)
    if len(assets) != len(data.asset_ids):
        found_ids = {a["asset_id"] for a in assets}
        missing = [aid for aid in data.asset_ids if aid not in found_ids]
        raise HTTPException(status_code=404, detail=f"Assets not found: {missing}")
    
    work_order_no = await _generate_wo_no(db, data.maintenance_type)
    
    # Primary asset (first) for backward compatibility
    primary = assets[0]

    # Normalise frequency to value+unit (machine-readable)
    freq_info = parse_frequency(data.frequency, getattr(data, "frequency_value", None), getattr(data, "frequency_unit", None))
    freq_label = freq_info["label"] if freq_info else data.frequency
    freq_value = freq_info["value"] if freq_info else None
    freq_unit = freq_info["unit"] if freq_info else None

    # Allow client to opt-in to creating directly in Scheduled status (e.g. forward-planned PM)
    initial_status = "Open"
    raw_status = getattr(data, "wo_status", None)
    if raw_status in ("Scheduled", "Open"):
        initial_status = raw_status

    wo_doc = {
        "work_order_no": work_order_no,
        "work_title": data.work_title,
        "maintenance_type": data.maintenance_type,
        "work_type": data.work_type,
        "priority": data.priority,
        "wo_status": initial_status,
        "asset_ids": data.asset_ids,
        "asset_id": primary["asset_id"],  # primary for legacy
        "parent_asset_id": primary["asset_id"],
        "asset_description": primary.get("description"),
        "location": primary.get("location"),
        "manufacturer": primary.get("manufacturer"),
        "model": primary.get("model"),
        "serial_number": primary.get("serial_number"),
        "assigned_to": data.assigned_to,
        "assigned_to_team": data.assigned_to_team or [],
        "frequency": freq_label,
        "frequency_value": freq_value,
        "frequency_unit": freq_unit,
        "target_date": data.target_date,
        "description": data.description,
        "estimated_hours": data.estimated_hours,
        "project_wbs": data.project_wbs,
        "requested_by": user["email"],
        "next_generated": False,
        "is_overdue": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.work_orders.insert_one(wo_doc)
    wo_doc.pop("_id", None)
    
    # Notifications to assignees
    recipients = set()
    if data.assigned_to:
        recipients.add(data.assigned_to)
    for t in (data.assigned_to_team or []):
        recipients.add(t)
    
    for r in recipients:
        await create_notification(
            db, r,
            "New Work Order Assigned",
            f"Work Order {work_order_no}: {data.work_title} (Priority: {data.priority})",
            n_type="work_order",
            severity="warning" if data.priority in ("Critical", "High") else "info",
            reference_id=work_order_no,
            link="/work-orders"
        )
    
    # Critical priority -> notify supervisors
    if data.priority == "Critical":
        await notify_role(db, "Supervisor", "Critical Work Order Created",
                         f"WO {work_order_no} created with CRITICAL priority",
                         n_type="work_order", severity="danger",
                         reference_id=work_order_no, link="/work-orders")
    
    await log_audit(db, user["email"], "CREATE", "work_order", work_order_no, wo_doc)
    return wo_doc


@router.put("/{work_order_no}")
async def update_work_order(request: Request, work_order_no: str, data: WorkOrderUpdate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    wo = await db.work_orders.find_one({"work_order_no": work_order_no})
    if not wo:
        raise HTTPException(status_code=404, detail="Work order not found")
    
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()

    # Normalise frequency to value+unit whenever any of those keys changes
    if any(k in update_data for k in ("frequency", "frequency_value", "frequency_unit")):
        f_info = parse_frequency(
            update_data.get("frequency", wo.get("frequency")),
            update_data.get("frequency_value", wo.get("frequency_value")),
            update_data.get("frequency_unit", wo.get("frequency_unit")),
        )
        if f_info:
            update_data["frequency"] = f_info["label"]
            update_data["frequency_value"] = f_info["value"]
            update_data["frequency_unit"] = f_info["unit"]
    
    # Update primary asset fields if asset_ids change
    if "asset_ids" in update_data and update_data["asset_ids"]:
        primary = await db.assets.find_one({"asset_id": update_data["asset_ids"][0]}, {"_id": 0})
        if primary:
            update_data["asset_id"] = primary["asset_id"]
            update_data["parent_asset_id"] = primary["asset_id"]
            update_data["asset_description"] = primary.get("description")
            update_data["location"] = primary.get("location")
    
    # Auto status transitions + PM auto-regen trigger
    triggered_regen = None
    if "wo_status" in update_data:
        new_status = update_data["wo_status"]
        old_status = wo.get("wo_status")
        
        if new_status == "In Progress" and not wo.get("start_date"):
            update_data["start_date"] = datetime.now(timezone.utc).isoformat()
        
        elif new_status == "Completed":
            if not update_data.get("work_completion_date") and not wo.get("work_completion_date"):
                update_data["work_completion_date"] = datetime.now(timezone.utc).isoformat()
            update_data["completed_by"] = user["email"]
            
            # Notify supervisors that WO needs closure approval
            await notify_role(db, "Supervisor", "Work Order Pending Closure",
                            f"WO {work_order_no} completed by {user['email']} - requires closure approval",
                            n_type="work_order", severity="warning",
                            reference_id=work_order_no, link="/work-orders")
        
        elif new_status == "Closed":
            # Direct close (admin/management override) — set timestamps and continue
            if not update_data.get("work_completion_date") and not wo.get("work_completion_date"):
                update_data["work_completion_date"] = datetime.now(timezone.utc).isoformat()
            if not update_data.get("closed_at") and not wo.get("closed_at"):
                update_data["closed_at"] = datetime.now(timezone.utc).isoformat()
            if not update_data.get("closed_by") and not wo.get("closed_by"):
                update_data["closed_by"] = user["email"]
        
        # Log status change to history
        update_data["last_status_change"] = {
            "from": old_status, "to": new_status,
            "by": user["email"], "at": datetime.now(timezone.utc).isoformat()
        }
        
        # PM/PdM auto-regeneration trigger:
        # Primary path: status crosses INTO terminal (Completed/Closed) for the first time.
        # Self-heal path: a doc already terminal that was never regenerated (e.g. from import)
        # should still produce its next cycle on the very next PUT touching its status.
        terminal_now = new_status in ("Completed", "Closed")
        terminal_before = old_status in ("Completed", "Closed")
        if terminal_now and (not terminal_before or not wo.get("next_generated")):
            triggered_regen = True
    
    await db.work_orders.update_one({"work_order_no": work_order_no}, {"$set": update_data})
    
    if triggered_regen:
        try:
            await auto_regenerate(db, work_order_no)
        except Exception as e:  # noqa: BLE001
            import logging
            logging.getLogger(__name__).warning("auto_regenerate failed for %s: %s", work_order_no, e)
    
    updated_wo = await db.work_orders.find_one({"work_order_no": work_order_no}, {"_id": 0})
    
    # Notify on key changes
    if "assigned_to" in update_data and update_data["assigned_to"] != wo.get("assigned_to"):
        await create_notification(
            db, update_data["assigned_to"],
            "Work Order Reassigned to You",
            f"WO {work_order_no}: {wo.get('work_title')}",
            n_type="work_order", reference_id=work_order_no, link="/work-orders"
        )
    
    await log_audit(db, user["email"], "UPDATE", "work_order", work_order_no, update_data)
    return updated_wo


@router.delete("/{work_order_no}")
async def delete_work_order(request: Request, work_order_no: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    if user.get("role") not in ("Admin", "Manager"):
        raise HTTPException(status_code=403, detail="Only Admin or Manager can delete work orders")
    
    result = await db.work_orders.delete_one({"work_order_no": work_order_no})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Work order not found")
    
    await log_audit(db, user["email"], "DELETE", "work_order", work_order_no, {})
    return {"message": "Work order deleted successfully"}


# Auto-generate corrective WO from a failure report
class FailureReport(BaseModel):
    asset_id: str
    failure_description: str
    severity: str = "High"
    reported_by_phone: Optional[str] = None

@router.post("/report-failure")
async def report_failure(request: Request, data: FailureReport):
    """Quick endpoint for field workers (often via QR scan) to report failure
    Auto-creates a Corrective Work Order."""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    asset = await db.assets.find_one({"asset_id": data.asset_id}, {"_id": 0})
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    
    work_order_no = await _generate_wo_no(db, "Corrective")
    priority = "Critical" if data.severity == "Critical" else "High"
    
    wo_doc = {
        "work_order_no": work_order_no,
        "work_title": f"Failure: {data.failure_description[:80]}",
        "maintenance_type": "Corrective",
        "work_type": "Repair",
        "priority": priority,
        "wo_status": "Open",
        "asset_ids": [data.asset_id],
        "asset_id": data.asset_id,
        "asset_description": asset.get("description"),
        "location": asset.get("location"),
        "manufacturer": asset.get("manufacturer"),
        "model": asset.get("model"),
        "description": data.failure_description,
        "requested_by": user["email"],
        "auto_generated": True,
        "trigger": "failure_report",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.work_orders.insert_one(wo_doc)
    wo_doc.pop("_id", None)
    
    # Notify Supervisor & Manager
    for role in ["Supervisor", "Manager"]:
        await notify_role(db, role, f"{priority} Failure Reported",
                         f"Asset {data.asset_id}: {data.failure_description[:100]} (WO {work_order_no})",
                         n_type="failure", severity="danger",
                         reference_id=work_order_no, link="/work-orders")
    
    await log_audit(db, user["email"], "CREATE", "work_order", work_order_no, {"trigger": "failure_report"})
    return wo_doc


# ──────────────────────────── Automation endpoints ────────────────────────────
@router.post("/run-automation")
async def run_automation(request: Request):
    """Admin trigger: runs the daily WO automation cycle immediately.
    1) Releases due-soon Scheduled PM/PdM WOs (target within 30 days → Open).
    2) Marks past-target non-closed WOs as Overdue.
    Useful for testing and on-demand reconciliation."""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    if user.get("role") not in ("Admin", "Management"):
        raise HTTPException(status_code=403, detail="Admin / Management only")
    from utils.wo_automation import release_due_scheduled_wos, mark_overdue_wos
    released = await release_due_scheduled_wos(db)
    overdue = await mark_overdue_wos(db)
    return {"released": released, "overdue": overdue}


@router.get("/counters/status")
async def get_counter_status(request: Request):
    """Returns current sequence number for each work-order prefix.
    Useful for showing what the next WO number will be without burning one."""
    db = request.app.mongodb
    await get_current_user(request, db)
    out = {}
    for mt, pref in {"Preventive": "PRM", "Predictive": "PRD", "Corrective": "CRM"}.items():
        doc = await db.counters.find_one({"_id": f"wo_counter_{pref}"})
        seq = int(doc["seq"]) if doc and doc.get("seq") is not None else 0
        out[mt] = {"prefix": pref, "current": seq, "next": f"{pref}-{seq + 1:04d}"}
    return out
