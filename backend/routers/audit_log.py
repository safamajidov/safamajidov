from fastapi import APIRouter, Request
from typing import Optional
from utils.auth_utils import get_current_user

router = APIRouter()

@router.get("")
async def get_audit_log(request: Request, limit: int = 100, resource_type: Optional[str] = None):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    query = {}
    if resource_type:
        query["resource_type"] = resource_type
    
    logs = await db.audit_log.find(query, {"_id": 0}).sort("timestamp", -1).limit(limit).to_list(limit)
    return logs
