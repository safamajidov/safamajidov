from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict
from typing import Optional, List
from datetime import datetime, timezone
from bson import ObjectId
from utils.auth_utils import get_current_user

router = APIRouter()

class AssetCreate(BaseModel):
    model_config = ConfigDict(extra="allow")
    asset_id: str
    description: str
    parent_asset_id: Optional[str] = None
    asset_sub_type_id: Optional[str] = None
    part_number: Optional[str] = None
    serial_number: Optional[str] = None
    manufacturer: Optional[str] = None
    model: Optional[str] = None
    area_location_service: Optional[str] = None  # Area/Location/Service
    category: str
    criticality: str
    status: str
    asset_image_path: Optional[str] = None
    document_file: Optional[str] = None
    cost: Optional[float] = None
    location: Optional[str] = None
    discipline: Optional[str] = None
    project_wbs: Optional[str] = None
    installation_date: Optional[str] = None

class AssetUpdate(BaseModel):
    model_config = ConfigDict(extra="allow")
    description: Optional[str] = None
    parent_asset_id: Optional[str] = None
    asset_sub_type_id: Optional[str] = None
    part_number: Optional[str] = None
    serial_number: Optional[str] = None
    manufacturer: Optional[str] = None
    model: Optional[str] = None
    area_location_service: Optional[str] = None
    category: Optional[str] = None
    criticality: Optional[str] = None
    status: Optional[str] = None
    asset_image_path: Optional[str] = None
    document_file: Optional[str] = None
    cost: Optional[float] = None
    location: Optional[str] = None
    discipline: Optional[str] = None
    project_wbs: Optional[str] = None

@router.get("")
async def get_assets(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)

    from utils.paging import parse_paging, build_filter
    skip, limit, q = parse_paging(request.query_params)
    flt = build_filter(q, ["asset_id", "description", "manufacturer", "model", "serial_number", "category", "area_location_service", "location", "discipline"])

    # If client asks for paged response (skip/limit/q present), return {items,total}
    if request.query_params.get("paged") == "1" or q or request.query_params.get("skip") or request.query_params.get("limit"):
        total = await db.assets.count_documents(flt)
        items = await db.assets.find(flt, {"_id": 0}).skip(skip).limit(limit).to_list(limit)
        return {"items": items, "total": total, "skip": skip, "limit": limit}

    # Backward-compatible: legacy clients get the flat array
    assets = await db.assets.find({}, {"_id": 0}).to_list(1000)
    return assets

@router.get("/hierarchy")
async def get_asset_hierarchy(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    # Get all assets
    assets = await db.assets.find({}, {"_id": 0}).to_list(1000)
    
    # Build hierarchy
    asset_map = {a["asset_id"]: {**a, "children": []} for a in assets}
    root_assets = []
    
    for asset in assets:
        if asset.get("parent_asset_id") and asset["parent_asset_id"] in asset_map:
            asset_map[asset["parent_asset_id"]]["children"].append(asset_map[asset["asset_id"]])
        else:
            root_assets.append(asset_map[asset["asset_id"]])
    
    return root_assets

@router.get("/{asset_id}")
async def get_asset(request: Request, asset_id: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    asset = await db.assets.find_one({"asset_id": asset_id}, {"_id": 0})
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    return asset

@router.post("")
async def create_asset(request: Request, data: AssetCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    # Check if asset_id already exists
    existing = await db.assets.find_one({"asset_id": data.asset_id})
    if existing:
        raise HTTPException(status_code=400, detail="Asset ID already exists")
    
    asset_doc = {
        **data.model_dump(),
        "created_by": user["email"],
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.assets.insert_one(asset_doc)
    asset_doc.pop("_id", None)
    return asset_doc

@router.put("/{asset_id}")
async def update_asset(request: Request, asset_id: str, data: AssetUpdate):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    asset = await db.assets.find_one({"asset_id": asset_id})
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()
    
    await db.assets.update_one(
        {"asset_id": asset_id},
        {"$set": update_data}
    )
    
    updated_asset = await db.assets.find_one({"asset_id": asset_id}, {"_id": 0})
    return updated_asset

@router.delete("/{asset_id}")
async def delete_asset(request: Request, asset_id: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    # Check if asset has children
    children = await db.assets.find_one({"parent_asset_id": asset_id})
    if children:
        raise HTTPException(status_code=400, detail="Cannot delete asset with children")
    
    result = await db.assets.delete_one({"asset_id": asset_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Asset not found")
    
    return {"message": "Asset deleted successfully"}
