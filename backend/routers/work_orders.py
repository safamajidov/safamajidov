from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict
from typing import Optional, List
from datetime import datetime, timezone
from utils.auth_utils import get_current_user
from utils.audit import log_audit
from utils.notifications import create_notification, notify_role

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
    """Generate next work order number with prefix"""
    prefix_map = {"Preventive": "PRM", "Predictive": "PRD", "Corrective": "CRM"}
    prefix = prefix_map.get(maintenance_type, "WO")
    last_wo = await db.work_orders.find_one(
        {"work_order_no": {"$regex": f"^{prefix}"}},
        sort=[("work_order_no", -1)]
    )
    if last_wo:
        last_num = int(last_wo["work_order_no"].split("-")[1])
        new_num = last_num + 1
    else:
        new_num = 1
    return f"{prefix}-{new_num:06d}"


@router.get("")
async def get_work_orders(request: Request, status: Optional[str] = None, asset_id: Optional[str] = None):
    db = request.app.mongodb
    await get_current_user(request, db)

    from utils.paging import parse_paging, build_filter
    skip, limit, q = parse_paging(request.query_params)

    query = {}
    if status:
        query["wo_status"] = status
    if asset_id:
        query["asset_ids"] = asset_id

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
    
    wo_doc = {
        "work_order_no": work_order_no,
        "work_title": data.work_title,
        "maintenance_type": data.maintenance_type,
        "work_type": data.work_type,
        "priority": data.priority,
        "wo_status": "Open",
        "asset_ids": data.asset_ids,
        "asset_id": primary["asset_id"],  # primary for legacy
        "asset_description": primary.get("description"),
        "location": primary.get("location"),
        "manufacturer": primary.get("manufacturer"),
        "model": primary.get("model"),
        "serial_number": primary.get("serial_number"),
        "assigned_to": data.assigned_to,
        "assigned_to_team": data.assigned_to_team or [],
        "frequency": data.frequency,
        "target_date": data.target_date,
        "description": data.description,
        "estimated_hours": data.estimated_hours,
        "project_wbs": data.project_wbs,
        "requested_by": user["email"],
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
    
    # Update primary asset fields if asset_ids change
    if "asset_ids" in update_data and update_data["asset_ids"]:
        primary = await db.assets.find_one({"asset_id": update_data["asset_ids"][0]}, {"_id": 0})
        if primary:
            update_data["asset_id"] = primary["asset_id"]
            update_data["asset_description"] = primary.get("description")
            update_data["location"] = primary.get("location")
    
    # Auto status transitions
    if "wo_status" in update_data:
        new_status = update_data["wo_status"]
        old_status = wo.get("wo_status")
        
        if new_status == "In Progress" and not wo.get("start_date"):
            update_data["start_date"] = datetime.now(timezone.utc).isoformat()
        
        elif new_status == "Completed":
            if not wo.get("work_completion_date"):
                update_data["work_completion_date"] = datetime.now(timezone.utc).isoformat()
            update_data["completed_by"] = user["email"]
            
            # Notify supervisors that WO needs closure approval
            await notify_role(db, "Supervisor", "Work Order Pending Closure",
                            f"WO {work_order_no} completed by {user['email']} - requires closure approval",
                            n_type="work_order", severity="warning",
                            reference_id=work_order_no, link="/work-orders")
        
        elif new_status == "Closed":
            # Block direct close - must go through approval workflow
            raise HTTPException(
                status_code=400,
                detail="Work Order must be closed via multi-level approval workflow. Use POST /api/approvals/request"
            )
        
        # Log status change to history
        update_data["last_status_change"] = {
            "from": old_status, "to": new_status,
            "by": user["email"], "at": datetime.now(timezone.utc).isoformat()
        }
    
    await db.work_orders.update_one({"work_order_no": work_order_no}, {"$set": update_data})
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
