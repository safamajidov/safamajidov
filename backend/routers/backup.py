"""Database backup and restore router (Admin only)"""
import json
import zipfile
import io
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, Request, UploadFile, File, Response
from utils.auth_utils import get_current_user
from utils.audit import log_audit

router = APIRouter()

# Collections to backup (excluding system / cache collections)
COLLECTIONS = [
    "users", "assets", "work_orders", "parts", "tools", "calibration_records",
    "training_plans", "employees", "projects", "order_tracking", "pat_tests",
    "lists", "role_permissions", "notifications", "audit_log", "files",
    "approvals", "settings"
]


async def require_admin(request, db):
    user = await get_current_user(request, db)
    if user.get("role") != "Admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


@router.get("/export")
async def export_db(request: Request):
    """Export full database as a ZIP file containing JSON per collection"""
    db = request.app.mongodb
    user = await require_admin(request, db)
    
    zip_buf = io.BytesIO()
    summary = {"collections": {}, "exported_at": datetime.now(timezone.utc).isoformat(), "exported_by": user["email"]}
    
    with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for coll_name in COLLECTIONS:
            try:
                docs = await db[coll_name].find({}).to_list(100000)
                # Convert ObjectId / datetime to JSON-safe
                serialized = []
                for d in docs:
                    safe = {}
                    for k, v in d.items():
                        if k == "_id":
                            safe["_id"] = str(v)
                        elif hasattr(v, "isoformat"):
                            safe[k] = v.isoformat()
                        else:
                            safe[k] = v
                    serialized.append(safe)
                
                zf.writestr(f"{coll_name}.json", json.dumps(serialized, indent=2, default=str))
                summary["collections"][coll_name] = len(serialized)
            except Exception as e:
                summary["collections"][coll_name] = f"error: {e}"
        
        zf.writestr("_manifest.json", json.dumps(summary, indent=2))
    
    zip_buf.seek(0)
    await log_audit(db, user["email"], "EXPORT", "database", "full", summary)
    
    filename = f"cmms_backup_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.zip"
    return Response(
        content=zip_buf.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )


@router.post("/import")
async def import_db(request: Request, file: UploadFile = File(...), mode: str = "merge"):
    """Import database from a backup ZIP file.
    mode='merge' upserts by _id (preserves new data)
    mode='replace' drops collections first (DANGEROUS)
    """
    db = request.app.mongodb
    user = await require_admin(request, db)
    
    if mode not in ("merge", "replace"):
        raise HTTPException(status_code=400, detail="mode must be 'merge' or 'replace'")
    
    data = await file.read()
    summary = {"mode": mode, "collections": {}}
    
    try:
        zip_buf = io.BytesIO(data)
        with zipfile.ZipFile(zip_buf, "r") as zf:
            for name in zf.namelist():
                if name == "_manifest.json" or not name.endswith(".json"):
                    continue
                coll_name = name[:-5]
                if coll_name not in COLLECTIONS:
                    continue
                
                content = zf.read(name).decode("utf-8")
                docs = json.loads(content)
                
                if not isinstance(docs, list):
                    continue
                
                if mode == "replace":
                    await db[coll_name].drop()
                
                # Bulk insert / upsert
                imported = 0
                for d in docs:
                    d.pop("_id", None)  # Let Mongo generate new _id to avoid conflicts
                    # Upsert by natural key for known collections
                    if coll_name == "users" and "email" in d:
                        await db[coll_name].update_one({"email": d["email"]}, {"$set": d}, upsert=True)
                    elif coll_name == "assets" and "asset_id" in d:
                        await db[coll_name].update_one({"asset_id": d["asset_id"]}, {"$set": d}, upsert=True)
                    elif coll_name == "work_orders" and "work_order_no" in d:
                        await db[coll_name].update_one({"work_order_no": d["work_order_no"]}, {"$set": d}, upsert=True)
                    elif coll_name == "parts" and "part_number" in d:
                        await db[coll_name].update_one({"part_number": d["part_number"]}, {"$set": d}, upsert=True)
                    elif coll_name == "employees" and "employee_id" in d:
                        await db[coll_name].update_one({"employee_id": d["employee_id"]}, {"$set": d}, upsert=True)
                    elif coll_name == "lists" and "list_id" in d:
                        await db[coll_name].update_one({"list_id": d["list_id"]}, {"$set": d}, upsert=True)
                    else:
                        await db[coll_name].insert_one(d)
                    imported += 1
                
                summary["collections"][coll_name] = imported
        
        await log_audit(db, user["email"], "IMPORT", "database", "full", summary)
        return {"message": "Import completed", "summary": summary}
    
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Import failed: {str(e)}")
