"""Notification helper - creates DB notification + pushes via WebSocket"""
from datetime import datetime, timezone
from utils.websocket_manager import manager
import uuid


async def create_notification(db, user_email: str, title: str, message: str, 
                              n_type: str = "info", severity: str = "info",
                              reference_id: str = None, link: str = None):
    """Create notification in DB and push via WebSocket"""
    doc = {
        "notification_id": str(uuid.uuid4()),
        "user_email": user_email,
        "title": title,
        "message": message,
        "type": n_type,
        "severity": severity,
        "reference_id": reference_id,
        "link": link,
        "read": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.notifications.insert_one(doc)
    
    # Push via WebSocket (non-blocking)
    try:
        push_doc = {k: v for k, v in doc.items() if k != "_id"}
        await manager.send_to_user(user_email, {"event": "notification", "data": push_doc})
    except Exception:
        pass
    
    return doc


async def notify_role(db, role: str, title: str, message: str,
                      n_type: str = "info", severity: str = "info",
                      reference_id: str = None, link: str = None):
    """Send notification to all users with a specific role"""
    users = await db.users.find({"role": role, "status": "Active"}, {"email": 1}).to_list(1000)
    for u in users:
        await create_notification(db, u["email"], title, message, n_type, severity, reference_id, link)
