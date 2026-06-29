"""Files / Attachments router - upload, download, list"""
import os
import uuid
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Request, UploadFile, File, Form, Query, Response
from utils.auth_utils import get_current_user
from utils.storage import put_object, get_object
from utils.audit import log_audit

router = APIRouter()

APP_NAME = os.environ.get("APP_NAME", "glensol-cmms")
MAX_FILE_SIZE = 25 * 1024 * 1024  # 25MB

@router.post("/upload")
async def upload_file(
    request: Request,
    file: UploadFile = File(...),
    resource_type: str = Form(...),
    resource_id: str = Form(...),
    description: Optional[str] = Form(None)
):
    """Upload a file and link it to a resource (work_order, asset, employee, etc.)"""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    data = await file.read()
    if len(data) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail=f"File too large (max {MAX_FILE_SIZE // 1024 // 1024}MB)")
    
    ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else "bin"
    file_uuid = str(uuid.uuid4())
    storage_path = f"{APP_NAME}/{resource_type}/{resource_id}/{file_uuid}.{ext}"
    
    try:
        result = put_object(storage_path, data, file.content_type or "application/octet-stream")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")
    
    file_doc = {
        "file_id": file_uuid,
        "storage_path": result["path"],
        "original_filename": file.filename,
        "content_type": file.content_type or "application/octet-stream",
        "size": result.get("size", len(data)),
        "resource_type": resource_type,
        "resource_id": resource_id,
        "description": description,
        "uploaded_by": user["email"],
        "is_deleted": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.files.insert_one(file_doc)
    file_doc.pop("_id", None)
    
    await log_audit(db, user["email"], "UPLOAD", "file", file_uuid, {
        "resource_type": resource_type, "resource_id": resource_id, "filename": file.filename
    })
    return file_doc


@router.get("/list")
async def list_files(
    request: Request,
    resource_type: Optional[str] = Query(None),
    resource_id: Optional[str] = Query(None)
):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    query = {"is_deleted": False}
    if resource_type:
        query["resource_type"] = resource_type
    if resource_id:
        query["resource_id"] = resource_id
    
    files = await db.files.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return files


@router.get("/download/{file_id}")
async def download_file(request: Request, file_id: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    record = await db.files.find_one({"file_id": file_id, "is_deleted": False})
    if not record:
        raise HTTPException(status_code=404, detail="File not found")
    
    try:
        data, content_type = get_object(record["storage_path"])
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Download failed: {str(e)}")
    
    return Response(
        content=data,
        media_type=record.get("content_type", content_type),
        headers={"Content-Disposition": f'inline; filename="{record["original_filename"]}"'}
    )


@router.delete("/{file_id}")
async def delete_file(request: Request, file_id: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    result = await db.files.update_one(
        {"file_id": file_id, "is_deleted": False},
        {"$set": {"is_deleted": True, "deleted_at": datetime.now(timezone.utc).isoformat(), "deleted_by": user["email"]}}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="File not found")
    
    await log_audit(db, user["email"], "DELETE", "file", file_id, {})
    return {"message": "File deleted"}
