"""Notifications API"""
from fastapi import APIRouter, Request
from utils.auth_utils import get_current_user

router = APIRouter()

@router.get("")
async def get_notifications(request: Request, unread_only: bool = False):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    query = {"user_email": user["email"]}
    if unread_only:
        query["read"] = False
    
    notifications = await db.notifications.find(
        query, {"_id": 0}
    ).sort("created_at", -1).limit(100).to_list(100)
    
    return notifications

@router.get("/unread-count")
async def unread_count(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    count = await db.notifications.count_documents({"user_email": user["email"], "read": False})
    return {"count": count}

@router.put("/{notification_id}/read")
async def mark_notification_read(request: Request, notification_id: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    await db.notifications.update_one(
        {"notification_id": notification_id, "user_email": user["email"]},
        {"$set": {"read": True}}
    )
    return {"message": "Marked as read"}

@router.put("/mark-all-read")
async def mark_all_read(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    result = await db.notifications.update_many(
        {"user_email": user["email"], "read": False},
        {"$set": {"read": True}}
    )
    return {"updated": result.modified_count}

@router.delete("/{notification_id}")
async def delete_notification(request: Request, notification_id: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    await db.notifications.delete_one({"notification_id": notification_id, "user_email": user["email"]})
    return {"message": "Deleted"}
