from fastapi import APIRouter, Request
from utils.auth_utils import get_current_user

router = APIRouter()

@router.get("")
async def get_lists(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    lists = await db.lists.find({}, {"_id": 0}).to_list(100)
    return lists

@router.get("/{list_id}")
async def get_list(request: Request, list_id: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    list_item = await db.lists.find_one({"list_id": list_id}, {"_id": 0})
    if not list_item:
        return {"list_id": list_id, "values": []}
    return list_item
