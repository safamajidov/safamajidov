"""Parts inventory router with auto-trigger logic"""
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone
from utils.auth_utils import get_current_user
from utils.notifications import notify_role
from utils.audit import log_audit

router = APIRouter()

class PartCreate(BaseModel):
    part_number: str
    description: str
    stock_location: Optional[str] = None
    on_hand_quantity: float = 0
    minimum_stock: float = 0
    reorder_point: float = 0
    unit_of_measure: str = "pcs"
    unit_cost: Optional[float] = None

class PartUpdate(BaseModel):
    description: Optional[str] = None
    stock_location: Optional[str] = None
    on_hand_quantity: Optional[float] = None
    minimum_stock: Optional[float] = None
    reorder_point: Optional[float] = None
    unit_cost: Optional[float] = None

@router.get("")
async def get_parts(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    parts = await db.parts.find({}, {"_id": 0}).to_list(1000)
    return parts

@router.get("/low-stock")
async def get_low_stock_parts(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    parts = await db.parts.find(
        {"$expr": {"$lte": ["$on_hand_quantity", "$reorder_point"]}},
        {"_id": 0}
    ).to_list(1000)
    return parts

@router.get("/{part_number}")
async def get_part(request: Request, part_number: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    part = await db.parts.find_one({"part_number": part_number}, {"_id": 0})
    if not part:
        raise HTTPException(status_code=404, detail="Part not found")
    return part

@router.post("")
async def create_part(request: Request, data: PartCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    existing = await db.parts.find_one({"part_number": data.part_number})
    if existing:
        raise HTTPException(status_code=400, detail="Part number already exists")
    
    part_doc = {
        **data.model_dump(),
        "stock_status": "OK",
        "created_by": user["email"],
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.parts.insert_one(part_doc)
    part_doc.pop("_id", None)
    return part_doc

@router.put("/{part_number}")
async def update_part(request: Request, part_number: str, data: PartUpdate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    part = await db.parts.find_one({"part_number": part_number})
    if not part:
        raise HTTPException(status_code=404, detail="Part not found")
    
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()
    
    # Update stock status
    on_hand = update_data.get("on_hand_quantity", part.get("on_hand_quantity", 0))
    reorder = update_data.get("reorder_point", part.get("reorder_point", 0))
    minimum = update_data.get("minimum_stock", part.get("minimum_stock", 0))
    
    if on_hand == 0:
        update_data["stock_status"] = "Out of Stock"
    elif on_hand <= minimum:
        update_data["stock_status"] = "Below Minimum"
    elif on_hand <= reorder:
        update_data["stock_status"] = "Reorder"
    else:
        update_data["stock_status"] = "OK"
    
    await db.parts.update_one(
        {"part_number": part_number},
        {"$set": update_data}
    )
    
    updated_part = await db.parts.find_one({"part_number": part_number}, {"_id": 0})
    
    # Auto-trigger: if status transitions to Below Minimum / Out of Stock, notify Planners & Procurement
    if updated_part.get("stock_status") in ("Below Minimum", "Out of Stock", "Reorder") and \
       part.get("stock_status") != updated_part.get("stock_status"):
        await notify_role(db, "Planner", "Low Stock Alert",
                         f"Part {part_number} ({updated_part.get('description', '')}) is now {updated_part['stock_status']} (qty: {updated_part.get('on_hand_quantity', 0)})",
                         n_type="low_stock", severity="warning",
                         reference_id=part_number, link="/parts")
        await notify_role(db, "Manager", "Low Stock Alert",
                         f"Part {part_number}: {updated_part['stock_status']}",
                         n_type="low_stock", severity="warning",
                         reference_id=part_number, link="/parts")
    
    await log_audit(db, user["email"], "UPDATE", "part", part_number, update_data)
    return updated_part

@router.delete("/{part_number}")
async def delete_part(request: Request, part_number: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    result = await db.parts.delete_one({"part_number": part_number})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Part not found")
    
    return {"message": "Part deleted successfully"}
