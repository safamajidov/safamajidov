from fastapi import APIRouter, Request
from utils.auth_utils import get_current_user

router = APIRouter()

@router.get("")
async def get_notifications(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    notifications = await db.notifications.find(
        {"user_email": user["email"]},
        {"_id": 0}
    ).sort("created_at", -1).limit(50).to_list(50)
    
    return notifications

@router.put("/{notification_id}/read")
async def mark_notification_read(request: Request, notification_id: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    await db.notifications.update_one(
        {"notification_id": notification_id, "user_email": user["email"]},
        {"$set": {"read": True}}
    )
    
    return {"message": "Notification marked as read"}
