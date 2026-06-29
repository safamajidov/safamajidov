"""WebSocket endpoint for real-time notifications"""
import jwt
import os
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from bson import ObjectId
from utils.websocket_manager import manager

router = APIRouter()

JWT_ALGORITHM = "HS256"


async def authenticate_ws(token: str, db) -> dict:
    """Authenticate WebSocket via token (sent as query param)"""
    try:
        payload = jwt.decode(token, os.environ["JWT_SECRET"], algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            return None
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            return None
        return {"email": user["email"], "role": user.get("role")}
    except Exception:
        return None


@router.websocket("/notifications")
async def websocket_notifications(websocket: WebSocket, token: str = Query(...)):
    db = websocket.app.mongodb
    user = await authenticate_ws(token, db)
    if not user:
        await websocket.close(code=1008, reason="Unauthorized")
        return
    
    await manager.connect(websocket, user["email"])
    try:
        await websocket.send_json({"event": "connected", "user": user["email"]})
        while True:
            # Keep connection alive
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        manager.disconnect(websocket, user["email"])
    except Exception:
        manager.disconnect(websocket, user["email"])
