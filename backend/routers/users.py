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

class UserUpdate(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    role: Optional[str] = None
    job_title: Optional[str] = None
    department: Optional[str] = None
    status: Optional[str] = None
    password: Optional[str] = None

class RolePermissionUpdate(BaseModel):
    role: str
    module: str
    permissions: dict

async def require_admin(request: Request, db) -> dict:
    user = await get_current_user(request, db)
    if user.get("role") != "Admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return user

@router.get("")
async def list_users(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    users = await db.users.find({}, {"password_hash": 0}).to_list(1000)
    for u in users:
        u["_id"] = str(u["_id"])
        if "created_at" in u and not isinstance(u["created_at"], str):
            u["created_at"] = u["created_at"].isoformat()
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
    
    result = await db.users.delete_one({"_id": oid})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="User not found")
    
    await log_audit(db, admin["email"], "DELETE", "user", user_id, {})
    return {"message": "User deleted"}
