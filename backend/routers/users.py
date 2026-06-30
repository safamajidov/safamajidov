from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, EmailStr
from typing import Optional
from datetime import datetime, timezone
from bson import ObjectId
from utils.auth_utils import get_current_user, hash_password
from utils.audit import log_audit

router = APIRouter()

class UserCreate(BaseModel):
    email: EmailStr
    password: str
    first_name: str
    last_name: str
    role: str = "Technician"
    job_title: Optional[str] = ""
    department: Optional[str] = ""
    status: str = "Active"
    employee_id: Optional[str] = None  # link to employees.employee_id

class UserUpdate(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    role: Optional[str] = None
    job_title: Optional[str] = None
    department: Optional[str] = None
    status: Optional[str] = None
    password: Optional[str] = None
    employee_id: Optional[str] = None  # allow re-linking

class RolePermissionUpdate(BaseModel):
    role: str
    module: str
    permissions: dict

async def require_admin(request: Request, db) -> dict:
    user = await get_current_user(request, db)
    if user.get("role") != "Admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


async def require_super_admin(request: Request, db) -> dict:
    user = await get_current_user(request, db)
    if not user.get("is_super_admin"):
        raise HTTPException(status_code=403, detail="Super-Admin only")
    return user


async def _ensure_super_admin_exists(db):
    """Self-heal: promote first Admin to Super-Admin if none exists."""
    sa = await db.users.find_one({"is_super_admin": True, "status": {"$ne": "Deactivated"}})
    if sa:
        return sa
    first_admin = await db.users.find_one({"role": "Admin", "status": {"$ne": "Deactivated"}})
    if first_admin:
        await db.users.update_one({"_id": first_admin["_id"]}, {"$set": {"is_super_admin": True}})
        first_admin["is_super_admin"] = True
        return first_admin
    return None

@router.get("")
async def list_users(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    await _ensure_super_admin_exists(db)
    users = await db.users.find({}, {"password_hash": 0}).to_list(1000)
    # Attach employee snapshot for each user
    for u in users:
        u["_id"] = str(u["_id"])
        if "created_at" in u and not isinstance(u["created_at"], str):
            u["created_at"] = u["created_at"].isoformat()
        if u.get("employee_id"):
            emp = await db.employees.find_one(
                {"employee_id": u["employee_id"]},
                {"_id": 0, "employee_id": 1, "first_name": 1, "last_name": 1, "email": 1, "job_title": 1, "department": 1}
            )
            u["employee"] = emp
    return users

@router.post("")
async def create_user(request: Request, data: UserCreate):
    db = request.app.mongodb
    admin = await require_admin(request, db)
    
    existing = await db.users.find_one({"email": data.email.lower()})
    if existing:
        raise HTTPException(status_code=400, detail="Email already exists")
    
    user_doc = {
        "email": data.email.lower(),
        "password_hash": hash_password(data.password),
        "first_name": data.first_name,
        "last_name": data.last_name,
        "role": data.role,
        "job_title": data.job_title,
        "department": data.department,
        "status": data.status,
        "employee_id": data.employee_id,
        "is_super_admin": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    result = await db.users.insert_one(user_doc)
    user_doc["_id"] = str(result.inserted_id)
    user_doc.pop("password_hash", None)
    await log_audit(db, admin["email"], "CREATE", "user", data.email, user_doc)
    return user_doc

# Permissions routes MUST come before parameterized /{user_id} routes
@router.get("/permissions/all")
async def get_all_permissions(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    perms = await db.role_permissions.find({}, {"_id": 0}).to_list(1000)
    return perms

@router.put("/permissions")
async def update_permission(request: Request, data: RolePermissionUpdate):
    db = request.app.mongodb
    admin = await require_admin(request, db)
    
    await db.role_permissions.update_one(
        {"role": data.role, "module": data.module},
        {"$set": {"permissions": data.permissions, "updated_at": datetime.now(timezone.utc).isoformat()}},
        upsert=True
    )
    
    await log_audit(db, admin["email"], "UPDATE", "role_permission", f"{data.role}/{data.module}", data.permissions)
    return {"message": "Permission updated"}

@router.put("/{user_id}")
async def update_user(request: Request, user_id: str, data: UserUpdate):
    db = request.app.mongodb
    admin = await require_admin(request, db)
    
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    
    if "password" in update_data:
        update_data["password_hash"] = hash_password(update_data.pop("password"))
    
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()
    
    try:
        oid = ObjectId(user_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid user ID")
    
    # Safeguards: prevent demoting the Super-Admin and prevent removing the last Admin
    target = await db.users.find_one({"_id": oid})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target.get("is_super_admin"):
        if update_data.get("role") and update_data["role"] != "Admin":
            raise HTTPException(status_code=400, detail="Cannot demote the Super-Admin. Transfer the role first.")
        if update_data.get("status") == "Deactivated":
            raise HTTPException(status_code=400, detail="Cannot deactivate the Super-Admin. Transfer the role first.")
    if target.get("role") == "Admin" and (
        (update_data.get("role") and update_data["role"] != "Admin")
        or update_data.get("status") == "Deactivated"
    ):
        # Ensure another active admin exists
        other_admins = await db.users.count_documents({
            "role": "Admin", "status": {"$ne": "Deactivated"}, "_id": {"$ne": oid}
        })
        if other_admins < 1:
            raise HTTPException(status_code=400, detail="Cannot demote/deactivate the last active Admin")
    
    result = await db.users.update_one({"_id": oid}, {"$set": update_data})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="User not found")
    
    updated = await db.users.find_one({"_id": oid}, {"password_hash": 0})
    updated["_id"] = str(updated["_id"])
    await log_audit(db, admin["email"], "UPDATE", "user", user_id, {k: v for k, v in update_data.items() if k != "password_hash"})
    return updated

@router.delete("/{user_id}")
async def delete_user(request: Request, user_id: str):
    db = request.app.mongodb
    admin = await require_admin(request, db)
    
    try:
        oid = ObjectId(user_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid user ID")
    
    # Safeguard: never delete the last active Admin or the Super-Admin
    target = await db.users.find_one({"_id": oid})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target.get("is_super_admin"):
        raise HTTPException(status_code=400, detail="Cannot delete the Super-Admin. Transfer the role first.")
    if target.get("role") == "Admin":
        admins = await db.users.count_documents({"role": "Admin", "status": {"$ne": "Deactivated"}, "_id": {"$ne": oid}})
        if admins < 1:
            raise HTTPException(status_code=400, detail="Cannot delete the last active Admin")
    
    result = await db.users.delete_one({"_id": oid})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="User not found")
    
    await log_audit(db, admin["email"], "DELETE", "user", user_id, {})
    return {"message": "User deleted"}


# ──────────────────────── Super-Admin transfer ────────────────────────
class TransferSuperAdminRequest(BaseModel):
    target_user_id: str


@router.post("/transfer-super-admin")
async def transfer_super_admin(request: Request, data: TransferSuperAdminRequest):
    """The current Super-Admin transfers the role to another active user.
    The target user is auto-promoted to role=Admin (so they retain Admin powers)."""
    db = request.app.mongodb
    current = await require_super_admin(request, db)
    try:
        target_oid = ObjectId(data.target_user_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid target user id")
    target = await db.users.find_one({"_id": target_oid})
    if not target:
        raise HTTPException(status_code=404, detail="Target user not found")
    if target.get("status") == "Deactivated":
        raise HTTPException(status_code=400, detail="Target user is deactivated")

    await db.users.update_one({"_id": ObjectId(current["_id"])}, {"$set": {"is_super_admin": False}})
    await db.users.update_one({"_id": target_oid}, {"$set": {"is_super_admin": True, "role": "Admin"}})
    await log_audit(db, current["email"], "TRANSFER_SUPER_ADMIN", "user", data.target_user_id,
                    {"from": current["email"], "to": target.get("email")})
    return {"message": "Super-Admin role transferred", "new_super_admin": target.get("email")}


@router.get("/employees-for-linking")
async def list_employees_for_linking(request: Request):
    """Returns minimal Employee data for the user-create/edit dropdown."""
    db = request.app.mongodb
    await require_admin(request, db)
    emps = await db.employees.find(
        {},
        {"_id": 0, "employee_id": 1, "first_name": 1, "last_name": 1, "email": 1, "job_title": 1, "department": 1}
    ).to_list(2000)
    # Attach a flag indicating whether the employee is already linked to a user
    linked = {u.get("employee_id") for u in await db.users.find({"employee_id": {"$ne": None}}, {"employee_id": 1}).to_list(2000)}
    for e in emps:
        e["already_linked"] = e["employee_id"] in linked
    return emps
