from fastapi import APIRouter, Request
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone
from utils.auth_utils import get_current_user

router = APIRouter()

class ToolCreate(BaseModel):
    tool_id: str
    tool_name: str
    description: Optional[str] = None
    responsible_person: Optional[str] = None
    calibration_required: bool = False
    calibration_interval_months: Optional[int] = None
    last_calibration_date: Optional[str] = None

@router.get("")
async def get_tools(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    tools = await db.tools.find({}, {"_id": 0}).to_list(1000)
    return tools

@router.post("")
async def create_tool(request: Request, data: ToolCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    tool_doc = {
        **data.model_dump(),
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.tools.insert_one(tool_doc)
    tool_doc.pop("_id", None)
    return tool_doc
