from fastapi import APIRouter, Request
from pydantic import BaseModel
from typing import Optional
from utils.auth_utils import get_current_user

router = APIRouter()

class SettingUpdate(BaseModel):
    key: str
    value: str

@router.get("")
async def get_settings(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    settings = await db.settings.find({}, {"_id": 0}).to_list(100)
    return settings

@router.put("")
async def update_setting(request: Request, data: SettingUpdate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    await db.settings.update_one(
        {"key": data.key},
        {"$set": {"value": data.value}},
        upsert=True
    )
    
    return {"message": "Setting updated"}
