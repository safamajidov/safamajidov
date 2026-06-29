from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, timezone
from utils.auth_utils import get_current_user
from utils.audit import log_audit

router = APIRouter()

class ListItem(BaseModel):
    list_id: str
    values: List[str]

class ListValueAdd(BaseModel):
    value: str

@router.get("")
async def get_lists(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    lists = await db.lists.find({}, {"_id": 0}).to_list(100)
    return lists

@router.get("/{list_id}")
async def get_list(request: Request, list_id: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    list_item = await db.lists.find_one({"list_id": list_id}, {"_id": 0})
    if not list_item:
        return {"list_id": list_id, "values": []}
    return list_item

@router.put("/{list_id}")
async def update_list(request: Request, list_id: str, data: ListItem):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    await db.lists.update_one(
        {"list_id": list_id},
        {"$set": {"values": data.values, "updated_at": datetime.now(timezone.utc).isoformat()}},
        upsert=True
    )
    
    await log_audit(db, user["email"], "UPDATE", "list", list_id, {"values": data.values})
    return {"message": "List updated"}

@router.post("/{list_id}/add")
async def add_list_value(request: Request, list_id: str, data: ListValueAdd):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    await db.lists.update_one(
        {"list_id": list_id},
        {"$addToSet": {"values": data.value}},
        upsert=True
    )
    
    await log_audit(db, user["email"], "UPDATE", "list", list_id, {"added": data.value})
    return {"message": "Value added"}

@router.delete("/{list_id}/value")
async def remove_list_value(request: Request, list_id: str, value: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    await db.lists.update_one(
        {"list_id": list_id},
        {"$pull": {"values": value}}
    )
    
    await log_audit(db, user["email"], "UPDATE", "list", list_id, {"removed": value})
    return {"message": "Value removed"}

@router.post("")
async def create_list(request: Request, data: ListItem):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    existing = await db.lists.find_one({"list_id": data.list_id})
    if existing:
        raise HTTPException(status_code=400, detail="List already exists")
    
    await db.lists.insert_one({
        "list_id": data.list_id,
        "values": data.values,
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    
    await log_audit(db, user["email"], "CREATE", "list", data.list_id, {"values": data.values})
    return {"message": "List created"}
