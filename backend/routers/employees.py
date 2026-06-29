from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, EmailStr
from typing import Optional
from datetime import datetime, timezone
from utils.auth_utils import get_current_user
from utils.audit import log_audit

router = APIRouter()

class EmployeeCreate(BaseModel):
    employee_id: str
    first_name: str
    last_name: str
    email: EmailStr
    job_title: Optional[str] = None
    department: Optional[str] = None
    project_wbs: Optional[str] = None
    shift_type: Optional[str] = None
    work_location: Optional[str] = None
    reporting_manager: Optional[str] = None
    phone: Optional[str] = None
    hire_date: Optional[str] = None
    employment_status: str = "Active"
    hourly_rate: Optional[float] = None

class EmployeeUpdate(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    job_title: Optional[str] = None
    department: Optional[str] = None
    project_wbs: Optional[str] = None
    shift_type: Optional[str] = None
    work_location: Optional[str] = None
    reporting_manager: Optional[str] = None
    phone: Optional[str] = None
    employment_status: Optional[str] = None
    hourly_rate: Optional[float] = None

@router.get("")
async def get_employees(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    employees = await db.employees.find({}, {"_id": 0}).to_list(1000)
    return employees

@router.post("")
async def create_employee(request: Request, data: EmployeeCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    existing = await db.employees.find_one({"employee_id": data.employee_id})
    if existing:
        raise HTTPException(status_code=400, detail="Employee ID already exists")
    
    emp_doc = {
        **data.model_dump(),
        "created_by": user["email"],
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.employees.insert_one(emp_doc)
    emp_doc.pop("_id", None)
    await log_audit(db, user["email"], "CREATE", "employee", data.employee_id, emp_doc)
    return emp_doc

@router.put("/{employee_id}")
async def update_employee(request: Request, employee_id: str, data: EmployeeUpdate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()
    
    result = await db.employees.update_one(
        {"employee_id": employee_id},
        {"$set": update_data}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Employee not found")
    
    updated = await db.employees.find_one({"employee_id": employee_id}, {"_id": 0})
    await log_audit(db, user["email"], "UPDATE", "employee", employee_id, update_data)
    return updated

@router.delete("/{employee_id}")
async def delete_employee(request: Request, employee_id: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    result = await db.employees.delete_one({"employee_id": employee_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Employee not found")
    
    await log_audit(db, user["email"], "DELETE", "employee", employee_id, {})
    return {"message": "Employee deleted"}
