from fastapi import APIRouter, Request
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone
from utils.auth_utils import get_current_user

router = APIRouter()

class TrainingCreate(BaseModel):
    employee_email: str
    training_name: str
    training_date: str
    expiry_date: Optional[str] = None
    certificate_number: Optional[str] = None
    status: str = "Active"

@router.get("")
async def get_training(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    training = await db.training_plans.find({}, {"_id": 0}).to_list(1000)
    return training

@router.post("")
async def create_training(request: Request, data: TrainingCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    training_doc = {
        **data.model_dump(),
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.training_plans.insert_one(training_doc)
    training_doc.pop("_id", None)
    return training_doc
