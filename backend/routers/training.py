from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict
from typing import Optional
from datetime import datetime, timezone
from utils.auth_utils import get_current_user
from utils.audit import log_audit

router = APIRouter()

class TrainingCreate(BaseModel):
    model_config = ConfigDict(extra="allow")
    employee_email: str
    training_name: str
    training_date: str
    expiry_date: Optional[str] = None
    certificate_number: Optional[str] = None
    status: str = "Active"
    # Extended fields
    employee_id: Optional[str] = None
    full_name: Optional[str] = None
    job_title: Optional[str] = None
    category: Optional[str] = None
    trainer_company: Optional[str] = None
    issue_date: Optional[str] = None
    duration_hours: Optional[float] = None
    score: Optional[float] = None
    certificate_file: Optional[str] = None
    comments: Optional[str] = None

class TrainingUpdate(BaseModel):
    model_config = ConfigDict(extra="allow")
    training_name: Optional[str] = None
    training_date: Optional[str] = None
    expiry_date: Optional[str] = None
    certificate_number: Optional[str] = None
    status: Optional[str] = None
    employee_id: Optional[str] = None
    full_name: Optional[str] = None
    job_title: Optional[str] = None
    category: Optional[str] = None
    trainer_company: Optional[str] = None
    issue_date: Optional[str] = None
    duration_hours: Optional[float] = None
    score: Optional[float] = None
    certificate_file: Optional[str] = None
    comments: Optional[str] = None

@router.get("")
async def get_training(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    from utils.paging import parse_paging, build_filter
    skip, limit, q = parse_paging(request.query_params)
    flt = build_filter(q, ["employee_email", "employee_id", "full_name", "training_name", "category", "trainer_company", "certificate_number"])
    if request.query_params.get("paged") == "1" or q or request.query_params.get("skip") or request.query_params.get("limit"):
        total = await db.training_plans.count_documents(flt)
        items = await db.training_plans.find(flt, {"_id": 0}).skip(skip).limit(limit).to_list(limit)
        return {"items": items, "total": total, "skip": skip, "limit": limit}
    training = await db.training_plans.find({}, {"_id": 0}).to_list(5000)
    return training

@router.post("")
async def create_training(request: Request, data: TrainingCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)

    training_doc = {
        **data.model_dump(),
        "created_by": user["email"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }

    result = await db.training_plans.insert_one(training_doc)
    training_doc.pop("_id", None)
    training_doc["training_id"] = str(result.inserted_id)
    await log_audit(db, user["email"], "CREATE", "training", training_doc.get("certificate_number") or data.employee_email, training_doc)
    return training_doc

@router.put("/{training_id}")
async def update_training(request: Request, training_id: str, data: TrainingUpdate):
    """Update by certificate_number OR employee_email+training_name composite key."""
    db = request.app.mongodb
    user = await get_current_user(request, db)

    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    # Try by certificate_number first
    result = await db.training_plans.update_one(
        {"certificate_number": training_id}, {"$set": update_data}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Training record not found")
    updated = await db.training_plans.find_one({"certificate_number": training_id}, {"_id": 0})
    await log_audit(db, user["email"], "UPDATE", "training", training_id, update_data)
    return updated

@router.delete("/{training_id}")
async def delete_training(request: Request, training_id: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    result = await db.training_plans.delete_one({"certificate_number": training_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Training record not found")
    await log_audit(db, user["email"], "DELETE", "training", training_id, {})
    return {"message": "Training deleted"}
