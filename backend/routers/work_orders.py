from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone
from bson import ObjectId
from utils.auth_utils import get_current_user

router = APIRouter()

class WorkOrderCreate(BaseModel):
    work_title: str
    maintenance_type: str
    work_type: str
    priority: str
    asset_id: str
    assigned_to: Optional[str] = None
    frequency: Optional[str] = None
    target_date: Optional[str] = None
    description: Optional[str] = None

class WorkOrderUpdate(BaseModel):
    work_title: Optional[str] = None
    work_type: Optional[str] = None
    priority: Optional[str] = None
    wo_status: Optional[str] = None
    assigned_to: Optional[str] = None
    start_date: Optional[str] = None
    work_completion_date: Optional[str] = None
    man_hours: Optional[float] = None
    remarks: Optional[str] = None

@router.get("")
async def get_work_orders(request: Request, status: Optional[str] = None):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    query = {}
    if status:
        query["wo_status"] = status
    
    work_orders = await db.work_orders.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return work_orders

@router.get("/{work_order_no}")
async def get_work_order(request: Request, work_order_no: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    wo = await db.work_orders.find_one({"work_order_no": work_order_no}, {"_id": 0})
    if not wo:
        raise HTTPException(status_code=404, detail="Work order not found")
    return wo

@router.post("")
async def create_work_order(request: Request, data: WorkOrderCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    # Generate work order number
    prefix_map = {"Preventive": "PRM", "Predictive": "PRD", "Corrective": "CRM"}
    prefix = prefix_map.get(data.maintenance_type, "WO")
    
    # Get last number
    last_wo = await db.work_orders.find_one(
        {"work_order_no": {"$regex": f"^{prefix}"}},
        sort=[("work_order_no", -1)]
    )
    
    if last_wo:
        last_num = int(last_wo["work_order_no"].split("-")[1])
        new_num = last_num + 1
    else:
        new_num = 1
    
    work_order_no = f"{prefix}-{new_num:06d}"
    
    # Get asset details
    asset = await db.assets.find_one({"asset_id": data.asset_id}, {"_id": 0})
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    
    wo_doc = {
        "work_order_no": work_order_no,
        "work_title": data.work_title,
        "maintenance_type": data.maintenance_type,
        "work_type": data.work_type,
        "priority": data.priority,
        "wo_status": "Open",
        "asset_id": data.asset_id,
        "asset_description": asset.get("description"),
        "location": asset.get("location"),
        "manufacturer": asset.get("manufacturer"),
        "model": asset.get("model"),
        "serial_number": asset.get("serial_number"),
        "assigned_to": data.assigned_to,
        "frequency": data.frequency,
        "target_date": data.target_date,
        "description": data.description,
        "requested_by": user["email"],
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.work_orders.insert_one(wo_doc)
    wo_doc.pop("_id", None)
    
    # Create notification
    if data.assigned_to:
        await db.notifications.insert_one({
            "user_email": data.assigned_to,
            "title": "New Work Order Assigned",
            "message": f"Work Order {work_order_no}: {data.work_title}",
            "type": "work_order",
            "reference_id": work_order_no,
            "read": False,
            "created_at": datetime.now(timezone.utc).isoformat()
        })
    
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
    
    # Handle status transitions
    if "wo_status" in update_data:
        if update_data["wo_status"] == "In Progress" and not wo.get("start_date"):
            update_data["start_date"] = datetime.now(timezone.utc).isoformat()
        elif update_data["wo_status"] == "Completed" and not wo.get("work_completion_date"):
            update_data["work_completion_date"] = datetime.now(timezone.utc).isoformat()
        elif update_data["wo_status"] == "Closed":
            update_data["closed_by"] = user["email"]
            update_data["closed_at"] = datetime.now(timezone.utc).isoformat()
    
    await db.work_orders.update_one(
        {"work_order_no": work_order_no},
        {"$set": update_data}
    )
    
    updated_wo = await db.work_orders.find_one({"work_order_no": work_order_no}, {"_id": 0})
    return updated_wo

@router.delete("/{work_order_no}")
async def delete_work_order(request: Request, work_order_no: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    result = await db.work_orders.delete_one({"work_order_no": work_order_no})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Work order not found")
    
    return {"message": "Work order deleted successfully"}
