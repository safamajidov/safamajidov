"""Parts inventory router with auto-trigger logic"""
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict
from typing import Optional
from datetime import datetime, timezone
from utils.auth_utils import get_current_user
from utils.notifications import notify_role
from utils.audit import log_audit

router = APIRouter()

class PartCreate(BaseModel):
    model_config = ConfigDict(extra="allow")
    part_number: str
    description: str
    stock_location: Optional[str] = None
    on_hand_quantity: float = 0
    minimum_stock: float = 0
    reorder_point: float = 0
    unit_of_measure: str = "pcs"
    unit_cost: Optional[float] = None
    # Extended fields
    mmid: Optional[str] = None
    brief_description: Optional[str] = None
    category: Optional[str] = None
    manufacturer: Optional[str] = None
    model: Optional[str] = None
    serial_number: Optional[str] = None
    parent_asset_id: Optional[str] = None
    asset_sub_type_id: Optional[str] = None
    area_location_service: Optional[str] = None
    preferred_supplier: Optional[str] = None
    supplier_part_number: Optional[str] = None
    lead_time_days: Optional[int] = None
    criticality: Optional[str] = None
    stock_item: Optional[bool] = None
    condition_code: Optional[str] = None
    maximum_stock: Optional[float] = None
    required_quantity: Optional[float] = None
    include_in_reorder_list: Optional[bool] = None
    disable_part_adjustment: Optional[bool] = None
    gl_account: Optional[str] = None
    storage_location: Optional[str] = None
    document_file_number: Optional[str] = None
    page: Optional[str] = None
    certificate_file: Optional[str] = None
    image_path: Optional[str] = None
    site_link: Optional[str] = None
    eol_date: Optional[str] = None
    eos_date: Optional[str] = None
    ltb_date: Optional[str] = None
    obsolescence_risk: Optional[str] = None
    status: Optional[str] = None

class PartUpdate(BaseModel):
    model_config = ConfigDict(extra="allow")
    description: Optional[str] = None
    stock_location: Optional[str] = None
    on_hand_quantity: Optional[float] = None
    minimum_stock: Optional[float] = None
    reorder_point: Optional[float] = None
    unit_cost: Optional[float] = None
    # Extended fields (all optional)
    mmid: Optional[str] = None
    brief_description: Optional[str] = None
    category: Optional[str] = None
    manufacturer: Optional[str] = None
    model: Optional[str] = None
    serial_number: Optional[str] = None
    parent_asset_id: Optional[str] = None
    asset_sub_type_id: Optional[str] = None
    area_location_service: Optional[str] = None
    preferred_supplier: Optional[str] = None
    supplier_part_number: Optional[str] = None
    lead_time_days: Optional[int] = None
    criticality: Optional[str] = None
    stock_item: Optional[bool] = None
    condition_code: Optional[str] = None
    maximum_stock: Optional[float] = None
    required_quantity: Optional[float] = None
    include_in_reorder_list: Optional[bool] = None
    disable_part_adjustment: Optional[bool] = None
    gl_account: Optional[str] = None
    storage_location: Optional[str] = None
    document_file_number: Optional[str] = None
    page: Optional[str] = None
    certificate_file: Optional[str] = None
    image_path: Optional[str] = None
    site_link: Optional[str] = None
    eol_date: Optional[str] = None
    eos_date: Optional[str] = None
    ltb_date: Optional[str] = None
    obsolescence_risk: Optional[str] = None
    status: Optional[str] = None

@router.get("")
async def get_parts(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    from utils.paging import parse_paging, build_filter
    skip, limit, q = parse_paging(request.query_params)
    flt = build_filter(q, ["part_number", "description", "brief_description", "manufacturer", "model", "category", "mmid", "serial_number", "parent_asset_id"])
    if request.query_params.get("paged") == "1" or q or request.query_params.get("skip") or request.query_params.get("limit"):
        total = await db.parts.count_documents(flt)
        items = await db.parts.find(flt, {"_id": 0}).skip(skip).limit(limit).to_list(limit)
        return {"items": items, "total": total, "skip": skip, "limit": limit}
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
        await notify_role(db, "Admin", "Low Stock Alert",
                         f"Part {part_number}: {updated_part['stock_status']}",
                         n_type="low_stock", severity="warning",
                         reference_id=part_number, link="/parts")

        # Auto-create MSR (Material Service Request) if not already open for this part
        existing_msr = await db.order_tracking.find_one({
            "part_number": part_number,
            "order_status": {"$in": ["MSR", "PR", "PO"]}
        })
        if not existing_msr:
            year = datetime.now(timezone.utc).year
            last_order = await db.order_tracking.find_one(
                {"msr_number": {"$regex": f"^MSR-{year}"}},
                sort=[("msr_number", -1)]
            )
            new_num = (int(last_order["msr_number"].split("-")[-1]) + 1) if last_order and last_order.get("msr_number") else 1
            msr_number = f"MSR-{year}-{new_num:05d}"
            reorder_qty = max(
                (updated_part.get("reorder_point", 0) or 0) * 2 - (updated_part.get("on_hand_quantity", 0) or 0),
                (updated_part.get("minimum_stock", 0) or 0)
            ) or 1
            msr_doc = {
                "msr_number": msr_number,
                "msr_title": f"Auto-replenish {part_number} ({updated_part.get('description', '')})",
                "part_number": part_number,
                "quantity": reorder_qty,
                "requested_by": "SYSTEM",
                "order_status": "MSR",
                "priority": "High" if updated_part.get("stock_status") == "Out of Stock" else "Medium",
                "estimated_cost": (updated_part.get("unit_cost") or 0) * reorder_qty if updated_part.get("unit_cost") else None,
                "notes": f"Auto-generated by CMMS due to {updated_part['stock_status']} status",
                "auto_generated": True,
                "msr_date": datetime.now(timezone.utc).isoformat(),
                "created_by": "SYSTEM",
                "created_at": datetime.now(timezone.utc).isoformat()
            }
            await db.order_tracking.insert_one(msr_doc)
            await notify_role(db, "Planner", "Auto-MSR Created",
                             f"MSR {msr_number} auto-created for {part_number} (qty: {reorder_qty})",
                             n_type="auto_msr", severity="info",
                             reference_id=msr_number, link="/order-tracking")
    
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
