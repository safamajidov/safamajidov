from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict
from typing import Optional
from datetime import datetime, timezone
from utils.auth_utils import get_current_user
from utils.audit import log_audit

router = APIRouter()

class OrderCreate(BaseModel):
    model_config = ConfigDict(extra="allow")
    msr_title: str
    part_number: Optional[str] = None
    quantity: float
    requested_by: Optional[str] = None
    order_status: str = "MSR"
    priority: str = "Medium"
    estimated_cost: Optional[float] = None
    notes: Optional[str] = None
    cost: Optional[float] = None
    mail_attachment: Optional[str] = None
    comments: Optional[str] = None

class OrderUpdate(BaseModel):
    model_config = ConfigDict(extra="allow")
    order_status: Optional[str] = None
    msr_number: Optional[str] = None
    msr_date: Optional[str] = None
    pr_number: Optional[str] = None
    pr_date: Optional[str] = None
    po_number: Optional[str] = None
    po_date: Optional[str] = None
    delivery_date: Optional[str] = None
    actual_cost: Optional[float] = None
    cost: Optional[float] = None
    notes: Optional[str] = None
    mail_attachment: Optional[str] = None
    comments: Optional[str] = None

@router.get("")
async def get_orders(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    orders = await db.order_tracking.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return orders

@router.post("")
async def create_order(request: Request, data: OrderCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    year = datetime.now(timezone.utc).year
    last_order = await db.order_tracking.find_one(
        {"msr_number": {"$regex": f"^MSR-{year}"}},
        sort=[("msr_number", -1)]
    )
    
    if last_order and last_order.get("msr_number"):
        last_num = int(last_order["msr_number"].split("-")[-1])
        new_num = last_num + 1
    else:
        new_num = 1
    
    msr_number = f"MSR-{year}-{new_num:05d}"
    
    order_doc = {
        **data.model_dump(),
        "msr_number": msr_number,
        "msr_date": datetime.now(timezone.utc).isoformat(),
        "created_by": user["email"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.order_tracking.insert_one(order_doc)
    order_doc.pop("_id", None)
    await log_audit(db, user["email"], "CREATE", "order", msr_number, order_doc)
    return order_doc

@router.put("/{msr_number}")
async def update_order(request: Request, msr_number: str, data: OrderUpdate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    
    if update_data.get("order_status") == "PR" and not update_data.get("pr_number"):
        year = datetime.now(timezone.utc).year
        last = await db.order_tracking.find_one({"pr_number": {"$regex": f"^PR-{year}"}}, sort=[("pr_number", -1)])
        new_num = int(last["pr_number"].split("-")[-1]) + 1 if last and last.get("pr_number") else 1
        update_data["pr_number"] = f"PR-{year}-{new_num:05d}"
        update_data["pr_date"] = datetime.now(timezone.utc).isoformat()
    
    if update_data.get("order_status") == "PO" and not update_data.get("po_number"):
        year = datetime.now(timezone.utc).year
        last = await db.order_tracking.find_one({"po_number": {"$regex": f"^PO-{year}"}}, sort=[("po_number", -1)])
        new_num = int(last["po_number"].split("-")[-1]) + 1 if last and last.get("po_number") else 1
        update_data["po_number"] = f"PO-{year}-{new_num:05d}"
        update_data["po_date"] = datetime.now(timezone.utc).isoformat()
    
    if update_data.get("order_status") == "Delivered" and not update_data.get("delivery_date"):
        update_data["delivery_date"] = datetime.now(timezone.utc).isoformat()
    
    result = await db.order_tracking.update_one({"msr_number": msr_number}, {"$set": update_data})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Order not found")
    
    updated = await db.order_tracking.find_one({"msr_number": msr_number}, {"_id": 0})
    await log_audit(db, user["email"], "UPDATE", "order", msr_number, update_data)
    return updated

@router.delete("/{msr_number}")
async def delete_order(request: Request, msr_number: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    result = await db.order_tracking.delete_one({"msr_number": msr_number})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Order not found")
    await log_audit(db, user["email"], "DELETE", "order", msr_number, {})
    return {"message": "Order deleted"}
