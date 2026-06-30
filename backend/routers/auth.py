from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr
from datetime import datetime, timezone, timedelta
import secrets
import jwt
from bson import ObjectId

from utils.auth_utils import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    get_current_user,
    get_jwt_secret,
    JWT_ALGORITHM
)

router = APIRouter()

VALID_ROLES = ["Admin", "Management", "Planner", "Supervisor", "Technician", "Storekeeper", "HR-Training", "Viewer"]


@router.get("/roles")
async def list_roles():
    """Public list of valid roles supported by the system."""
    return {"roles": VALID_ROLES}


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str
    first_name: str
    last_name: str
    role: str = "Technician"
    job_title: str = ""
    department: str = ""

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str

@router.post("/register")
async def register(request: Request, response: Response, data: RegisterRequest):
    db = request.app.mongodb
    email = data.email.lower()

    if data.role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role. Must be one of: {VALID_ROLES}")

    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    hashed = hash_password(data.password)
    user_doc = {
        "email": email,
        "password_hash": hashed,
        "first_name": data.first_name,
        "last_name": data.last_name,
        "role": data.role,
        "job_title": data.job_title,
        "department": data.department,
        "status": "Active",
        "created_at": datetime.now(timezone.utc)
    }
    
    result = await db.users.insert_one(user_doc)
    user_id = str(result.inserted_id)
    
    access_token = create_access_token(user_id, email)
    refresh_token = create_refresh_token(user_id)
    
    response.set_cookie(
        key="access_token",
        value=access_token,
        httponly=True,
        secure=False,
        samesite="lax",
        max_age=900,
        path="/"
    )
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        secure=False,
        samesite="lax",
        max_age=604800,
        path="/"
    )
    
    user_doc["_id"] = user_id
    user_doc.pop("password_hash", None)
    return user_doc

@router.post("/login")
async def login(request: Request, response: Response, data: LoginRequest):
    db = request.app.mongodb
    email = data.email.lower()
    
    # Brute force check
    client_ip = request.client.host
    identifier = f"{client_ip}:{email}"
    attempt = await db.login_attempts.find_one({"identifier": identifier})
    
    if attempt and attempt.get("locked_until"):
        if attempt["locked_until"] > datetime.now(timezone.utc):
            raise HTTPException(status_code=429, detail="Too many failed attempts. Try again later.")
    
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(data.password, user["password_hash"]):
        # Increment failed attempts
        if not attempt:
            await db.login_attempts.insert_one({
                "identifier": identifier,
                "attempts": 1,
                "last_attempt": datetime.now(timezone.utc)
            })
        else:
            new_attempts = attempt.get("attempts", 0) + 1
            update_doc = {
                "attempts": new_attempts,
                "last_attempt": datetime.now(timezone.utc)
            }
            if new_attempts >= 5:
                update_doc["locked_until"] = datetime.now(timezone.utc) + timedelta(minutes=15)
            await db.login_attempts.update_one({"identifier": identifier}, {"$set": update_doc})
        
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    # Clear failed attempts
    await db.login_attempts.delete_one({"identifier": identifier})
    
    user_id = str(user["_id"])
    access_token = create_access_token(user_id, email)
    refresh_token = create_refresh_token(user_id)
    
    response.set_cookie(
        key="access_token",
        value=access_token,
        httponly=True,
        secure=False,
        samesite="lax",
        max_age=900,
        path="/"
    )
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        secure=False,
        samesite="lax",
        max_age=604800,
        path="/"
    )
    
    user["_id"] = user_id
    user.pop("password_hash", None)
    return user

@router.post("/logout")
async def logout(request: Request, response: Response):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    response.delete_cookie(key="access_token", path="/")
    response.delete_cookie(key="refresh_token", path="/")
    
    return {"message": "Logged out successfully"}

@router.get("/me")
async def get_me(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    # Attach employee snapshot + super-admin status
    if user.get("employee_id"):
        emp = await db.employees.find_one(
            {"employee_id": user["employee_id"]},
            {"_id": 0, "employee_id": 1, "first_name": 1, "last_name": 1, "email": 1, "job_title": 1, "department": 1}
        )
        user["employee"] = emp
    user["is_super_admin"] = bool(user.get("is_super_admin", False))
    return user

@router.get("/ws-token")
async def ws_token(request: Request):
    """Issue a short-lived token for WebSocket authentication"""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    token = create_access_token(user["_id"], user["email"])
    return {"token": token}

@router.post("/refresh")
async def refresh(request: Request, response: Response):
    db = request.app.mongodb
    token = request.cookies.get("refresh_token")
    
    if not token:
        raise HTTPException(status_code=401, detail="Refresh token not found")
    
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "refresh":
            raise HTTPException(status_code=401, detail="Invalid token type")
        
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        
        user_id = str(user["_id"])
        access_token = create_access_token(user_id, user["email"])
        
        response.set_cookie(
            key="access_token",
            value=access_token,
            httponly=True,
            secure=False,
            samesite="lax",
            max_age=900,
            path="/"
        )
        
        return {"message": "Token refreshed"}
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Refresh token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")

@router.post("/forgot-password")
async def forgot_password(request: Request, data: ForgotPasswordRequest):
    db = request.app.mongodb
    email = data.email.lower()
    
    user = await db.users.find_one({"email": email})
    if not user:
        return {"message": "If the email exists, a reset link will be sent"}
    
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=1)
    
    await db.password_reset_tokens.insert_one({
        "token": token,
        "user_id": str(user["_id"]),
        "email": email,
        "used": False,
        "expires_at": expires_at,
        "created_at": datetime.now(timezone.utc)
    })
    
    reset_link = f"https://facility-manager-47.preview.emergentagent.com/reset-password?token={token}"
    print(f"\n\nPassword Reset Link: {reset_link}\n\n")
    
    return {"message": "If the email exists, a reset link will be sent"}

@router.post("/reset-password")
async def reset_password(request: Request, data: ResetPasswordRequest):
    db = request.app.mongodb
    
    token_doc = await db.password_reset_tokens.find_one({"token": data.token})
    if not token_doc:
        raise HTTPException(status_code=400, detail="Invalid or expired token")
    
    if token_doc.get("used"):
        raise HTTPException(status_code=400, detail="Token already used")
    
    if token_doc.get("expires_at") < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Token expired")
    
    hashed = hash_password(data.new_password)
    await db.users.update_one(
        {"_id": ObjectId(token_doc["user_id"])},
        {"$set": {"password_hash": hashed}}
    )
    
    await db.password_reset_tokens.update_one(
        {"token": data.token},
        {"$set": {"used": True}}
    )
    
    return {"message": "Password reset successfully"}
