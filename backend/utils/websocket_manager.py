"""WebSocket connection manager for real-time notifications"""
import logging
import json
from typing import Dict, Set
from fastapi import WebSocket

logger = logging.getLogger(__name__)


class ConnectionManager:
    """Manages WebSocket connections per user for real-time notifications"""
    
    def __init__(self):
        # user_email -> set of websocket connections
        self.active: Dict[str, Set[WebSocket]] = {}
    
    async def connect(self, websocket: WebSocket, user_email: str):
        await websocket.accept()
        if user_email not in self.active:
            self.active[user_email] = set()
        self.active[user_email].add(websocket)
        logger.info(f"WebSocket connected: {user_email} ({len(self.active[user_email])} sessions)")
    
    def disconnect(self, websocket: WebSocket, user_email: str):
        if user_email in self.active:
            self.active[user_email].discard(websocket)
            if not self.active[user_email]:
                del self.active[user_email]
        logger.info(f"WebSocket disconnected: {user_email}")
    
    async def send_to_user(self, user_email: str, message: dict):
        """Send message to all sessions of a specific user"""
        if user_email not in self.active:
            return
        
        dead = set()
        for ws in self.active[user_email]:
            try:
                await ws.send_text(json.dumps(message))
            except Exception as e:
                logger.debug(f"WS send failed for {user_email}: {e}")
                dead.add(ws)
        
        for ws in dead:
            self.active[user_email].discard(ws)
    
    async def broadcast(self, message: dict, exclude_user: str = None):
        """Broadcast message to all connected users"""
        for user_email in list(self.active.keys()):
            if user_email == exclude_user:
                continue
            await self.send_to_user(user_email, message)
    
    async def broadcast_by_role(self, db, role: str, message: dict):
        """Broadcast to all users with a specific role"""
        users = await db.users.find({"role": role}, {"email": 1}).to_list(1000)
        for u in users:
            await self.send_to_user(u["email"], message)


manager = ConnectionManager()
