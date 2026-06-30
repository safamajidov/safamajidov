"""Internal chat / messaging between CMMS users.
- Direct messages (1-on-1): thread_id = sorted(user_a, user_b).join('::')
- Broadcast: send to a role (Planner, Manager, ...) — fans out to all users in role
- WebSocket push via existing ws manager for real-time delivery
"""
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, timezone
import uuid

import re
from utils.auth_utils import get_current_user
from utils.websocket_manager import manager

router = APIRouter()

MENTION_RE = re.compile(r"@([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}|[A-Za-z]+)")


def _extract_mentions(body: str) -> list:
    """Extract @mentions from body. Returns list of normalized strings (emails lowercased, roles capitalized)."""
    if not body:
        return []
    mentions = []
    for m in MENTION_RE.findall(body):
        if "@" in m:
            mentions.append(m.lower())
        else:
            mentions.append(m.capitalize())
    return list(dict.fromkeys(mentions))


def _thread_id(a: str, b: str) -> str:
    return "::".join(sorted([a.lower(), b.lower()]))


class MessageCreate(BaseModel):
    to_user: Optional[str] = None      # direct message recipient (email)
    to_role: Optional[str] = None      # broadcast to role
    body: str
    related_resource_type: Optional[str] = None
    related_resource_id: Optional[str] = None
    file_id: Optional[str] = None      # S3 file reference (uploaded via /api/files/upload)
    file_name: Optional[str] = None
    file_type: Optional[str] = None


class MarkRead(BaseModel):
    thread_id: str


@router.get("/threads")
async def list_threads(request: Request):
    """List all threads the user participates in, with last message & unread count."""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    me = user["email"].lower()

    pipeline = [
        {"$match": {"$or": [
            {"participants": me},
            {"to_role": {"$exists": True}, "broadcast_recipients": me}
        ]}},
        {"$sort": {"created_at": -1}},
        {"$group": {
            "_id": "$thread_id",
            "last_message": {"$first": "$body"},
            "last_at": {"$first": "$created_at"},
            "last_from": {"$first": "$from_user"},
            "participants": {"$first": "$participants"},
            "to_role": {"$first": "$to_role"},
            "messages_count": {"$sum": 1},
            "unread_count": {"$sum": {"$cond": [
                {"$and": [
                    {"$ne": ["$from_user", me]},
                    {"$not": {"$in": [me, {"$ifNull": ["$read_by", []]}]}}
                ]}, 1, 0
            ]}}
        }},
        {"$sort": {"last_at": -1}},
        {"$limit": 100}
    ]
    threads = await db.chat_messages.aggregate(pipeline).to_list(100)
    # Transform _id → thread_id
    for t in threads:
        t["thread_id"] = t.pop("_id")
        # Derive display name
        if t.get("to_role"):
            t["display_name"] = f"#{t['to_role']}"
        else:
            others = [p for p in (t.get("participants") or []) if p != me]
            t["display_name"] = others[0] if others else me
    return threads


@router.get("/thread/{thread_id}/messages")
async def get_messages(request: Request, thread_id: str, limit: int = 100):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    me = user["email"].lower()

    msgs = await db.chat_messages.find(
        {"thread_id": thread_id},
        {"_id": 0}
    ).sort("created_at", 1).limit(limit).to_list(limit)

    # Mark as read by current user (for this thread)
    await db.chat_messages.update_many(
        {"thread_id": thread_id, "from_user": {"$ne": me},
         "read_by": {"$ne": me}},
        {"$addToSet": {"read_by": me}}
    )
    return msgs


@router.post("/send")
async def send_message(request: Request, data: MessageCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    me = user["email"].lower()

    if not data.to_user and not data.to_role:
        raise HTTPException(status_code=400, detail="Either to_user or to_role required")
    if not data.body or not data.body.strip():
        raise HTTPException(status_code=400, detail="Empty message")
    if len(data.body) > 4000:
        raise HTTPException(status_code=400, detail="Message too long (max 4000 chars)")

    message_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()

    if data.to_user:
        to_user = data.to_user.lower()
        thread_id = _thread_id(me, to_user)
        participants = sorted({me, to_user})
        mentions = _extract_mentions(data.body)
        doc = {
            "message_id": message_id, "thread_id": thread_id,
            "from_user": me, "to_user": to_user,
            "participants": participants,
            "body": data.body.strip(),
            "related_resource_type": data.related_resource_type,
            "related_resource_id": data.related_resource_id,
            "file_id": data.file_id,
            "file_name": data.file_name,
            "file_type": data.file_type,
            "mentions": mentions,
            "read_by": [me],
            "created_at": now
        }
        await db.chat_messages.insert_one(doc)
        doc.pop("_id", None)
        # Real-time push
        await manager.send_to_user(to_user, {"event": "chat_message", "payload": doc})
        # Notify @mentioned users (other than recipient)
        await _notify_mentions(db, mentions, me, doc)
        return doc

    # Broadcast to role
    role = data.to_role
    role_users = await db.users.find({"role": role}, {"email": 1, "_id": 0}).to_list(500)
    recipients = sorted({u["email"].lower() for u in role_users} - {me})
    thread_id = f"role::{role.lower()}"
    mentions = _extract_mentions(data.body)
    doc = {
        "message_id": message_id, "thread_id": thread_id,
        "from_user": me, "to_role": role,
        "participants": [me], "broadcast_recipients": recipients,
        "body": data.body.strip(),
        "related_resource_type": data.related_resource_type,
        "related_resource_id": data.related_resource_id,
        "file_id": data.file_id,
        "file_name": data.file_name,
        "file_type": data.file_type,
        "mentions": mentions,
        "read_by": [me], "created_at": now
    }
    await db.chat_messages.insert_one(doc)
    doc.pop("_id", None)
    for r in recipients:
        await manager.send_to_user(r, {"event": "chat_message", "payload": doc})
    await _notify_mentions(db, mentions, me, doc)
    return doc


async def _notify_mentions(db, mentions, sender, message_doc):
    if not mentions:
        return
    body_preview = (message_doc.get("body") or "")[:120]
    for m in mentions:
        if "@" in m:  # user email
            if m == sender:
                continue
            await db.notifications.insert_one({
                "user_email": m,
                "title": f"You were mentioned by {sender}",
                "message": body_preview,
                "type": "chat_mention",
                "reference_id": message_doc.get("message_id"),
                "link": "#chat",
                "severity": "info",
                "read": False,
                "created_at": datetime.now(timezone.utc).isoformat()
            })
            await manager.send_to_user(m, {"event": "notification", "data": {
                "title": f"@mention from {sender}", "message": body_preview, "severity": "info"
            }})


@router.get("/search")
async def search_messages(request: Request, q: str = "", thread_id: Optional[str] = None, limit: int = 50):
    """Full-text-ish search across chat messages the user can see."""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    me = user["email"].lower()
    if not q or len(q.strip()) < 2:
        return []
    safe_q = re.escape(q.strip())

    base = {"$or": [{"participants": me}, {"broadcast_recipients": me}]}
    if thread_id:
        base["thread_id"] = thread_id
    base["body"] = {"$regex": safe_q, "$options": "i"}

    msgs = await db.chat_messages.find(base, {"_id": 0}).sort("created_at", -1).limit(min(limit, 200)).to_list(min(limit, 200))
    return msgs


@router.post("/mark-read")
async def mark_read(request: Request, data: MarkRead):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    me = user["email"].lower()
    res = await db.chat_messages.update_many(
        {"thread_id": data.thread_id, "from_user": {"$ne": me}, "read_by": {"$ne": me}},
        {"$addToSet": {"read_by": me}}
    )
    return {"updated": res.modified_count}


@router.get("/contacts")
async def get_contacts(request: Request):
    """List all users available for direct chat."""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    users = await db.users.find(
        {"email": {"$ne": user["email"]}, "is_active": {"$ne": False}},
        {"email": 1, "first_name": 1, "last_name": 1, "role": 1, "_id": 0}
    ).to_list(500)
    return users


@router.get("/unread-count")
async def unread_count(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    me = user["email"].lower()
    n = await db.chat_messages.count_documents({
        "$or": [{"participants": me}, {"broadcast_recipients": me}],
        "from_user": {"$ne": me},
        "read_by": {"$ne": me}
    })
    return {"unread": n}


async def system_message(db, to_user: str, body: str, related_type: Optional[str] = None, related_id: Optional[str] = None):
    """Internal helper for scheduler / triggers to send a SYSTEM message."""
    if not to_user:
        return
    to_user = to_user.lower()
    thread_id = _thread_id("system@cmms", to_user)
    doc = {
        "message_id": str(uuid.uuid4()),
        "thread_id": thread_id,
        "from_user": "system@cmms",
        "to_user": to_user,
        "participants": ["system@cmms", to_user],
        "body": body,
        "related_resource_type": related_type,
        "related_resource_id": related_id,
        "read_by": ["system@cmms"],
        "created_at": datetime.now(timezone.utc).isoformat(),
        "is_system": True
    }
    await db.chat_messages.insert_one(doc)
    doc.pop("_id", None)
    await manager.send_to_user(to_user, {"event": "chat_message", "payload": doc})
