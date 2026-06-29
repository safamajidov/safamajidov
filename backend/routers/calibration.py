from fastapi import APIRouter, Request
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone
from utils.auth_utils import get_current_user

router = APIRouter()

class CalibrationCreate(BaseModel):
    equipment_id: str
    equipment_name: str
    calibration_date: str
    next_calibration_date: str
    calibrated_by: str
    status: str = "OK"

@router.get("")
async def get_calibrations(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    calibrations = await db.calibration_records.find({}, {"_id": 0}).to_list(1000)
    return calibrations

@router.post("")
async def create_calibration(request: Request, data: CalibrationCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    cal_doc = {
        **data.model_dump(),
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.calibration_records.insert_one(cal_doc)
    cal_doc.pop("_id", None)
    return cal_doc
