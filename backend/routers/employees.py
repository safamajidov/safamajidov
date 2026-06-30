from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, EmailStr, ConfigDict
from typing import Optional
from datetime import datetime, timezone
from utils.auth_utils import get_current_user
from utils.audit import log_audit

router = APIRouter()

class EmployeeCreate(BaseModel):
    model_config = ConfigDict(extra="allow")
    employee_id: str
    first_name: str
    last_name: str
    email: EmailStr
    # Optional extended fields (all stored as-is; clients may send any of the 30)
    image_path: Optional[str] = None
    hourly_rate: Optional[float] = None
    job_title: Optional[str] = None
    department: Optional[str] = None
    project_wbs: Optional[str] = None
    cost_center: Optional[str] = None
    shift_type: Optional[str] = None
    work_location: Optional[str] = None  # Onshore/Offshore
    reporting_manager: Optional[str] = None
    job_description_file: Optional[str] = None
    birthday: Optional[str] = None
    ppe_size: Optional[str] = None
    boot_size: Optional[str] = None
    personal_phone: Optional[str] = None
    work_phone: Optional[str] = None
    home_address: Optional[str] = None
    zip_post_code: Optional[str] = None
    country: Optional[str] = None
    state_province: Optional[str] = None
    alternate_email: Optional[str] = None
    cv_file: Optional[str] = None
    hire_date: Optional[str] = None
    employment_status: str = "Active"
    timesheet_folder_path: Optional[str] = None

class EmployeeUpdate(BaseModel):
    model_config = ConfigDict(extra="allow")
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    email: Optional[EmailStr] = None
    image_path: Optional[str] = None
    hourly_rate: Optional[float] = None
    job_title: Optional[str] = None
    department: Optional[str] = None
    project_wbs: Optional[str] = None
    cost_center: Optional[str] = None
    shift_type: Optional[str] = None
    work_location: Optional[str] = None
    reporting_manager: Optional[str] = None
    job_description_file: Optional[str] = None
    birthday: Optional[str] = None
    ppe_size: Optional[str] = None
    boot_size: Optional[str] = None
    personal_phone: Optional[str] = None
    work_phone: Optional[str] = None
    home_address: Optional[str] = None
    zip_post_code: Optional[str] = None
    country: Optional[str] = None
    state_province: Optional[str] = None
    alternate_email: Optional[str] = None
    cv_file: Optional[str] = None
    hire_date: Optional[str] = None
    employment_status: Optional[str] = None
    timesheet_folder_path: Optional[str] = None

@router.get("")
async def get_employees(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    from utils.paging import parse_paging, build_filter
    skip, limit, q = parse_paging(request.query_params)
    flt = build_filter(q, ["employee_id", "first_name", "last_name", "email", "job_title", "department", "project_wbs"])
    if request.query_params.get("paged") == "1" or q or request.query_params.get("skip") or request.query_params.get("limit"):
        total = await db.employees.count_documents(flt)
        items = await db.employees.find(flt, {"_id": 0}).skip(skip).limit(limit).to_list(limit)
        for emp in items:
            emp["full_name"] = f"{emp.get('first_name','')} {emp.get('last_name','')}".strip()
        return {"items": items, "total": total, "skip": skip, "limit": limit}
    employees = await db.employees.find({}, {"_id": 0}).to_list(5000)
    for emp in employees:
        emp["full_name"] = f"{emp.get('first_name','')} {emp.get('last_name','')}".strip()
    return employees

@router.post("")
async def create_employee(request: Request, data: EmployeeCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)

    existing = await db.employees.find_one({"employee_id": data.employee_id})
    if existing:
        raise HTTPException(status_code=400, detail="Employee ID already exists")

    payload = data.model_dump()
    payload["full_name"] = f"{payload.get('first_name','')} {payload.get('last_name','')}".strip()
    emp_doc = {
        **payload,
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
    if "first_name" in update_data or "last_name" in update_data:
        existing = await db.employees.find_one({"employee_id": employee_id}) or {}
        first = update_data.get("first_name", existing.get("first_name", ""))
        last = update_data.get("last_name", existing.get("last_name", ""))
        update_data["full_name"] = f"{first} {last}".strip()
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
