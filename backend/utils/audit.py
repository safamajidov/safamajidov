from datetime import datetime, timezone

async def log_audit(db, user_email: str, action: str, resource_type: str, resource_id: str, details: dict = None):
    """Log an audit entry"""
    safe_details = {k: v for k, v in (details or {}).items() if k not in ["password", "password_hash", "_id"]}
    
    audit_entry = {
        "user_email": user_email,
        "action": action,
        "resource_type": resource_type,
        "resource_id": resource_id,
        "details": safe_details,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }
    await db.audit_log.insert_one(audit_entry)
