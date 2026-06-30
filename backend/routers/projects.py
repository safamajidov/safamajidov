from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict
from typing import Optional
from datetime import datetime, timezone
from utils.auth_utils import get_current_user
from utils.audit import log_audit

router = APIRouter()

class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="allow")
    project_wbs: str
    project_name: str
    client: Optional[str] = None
    location: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    project_status: str = "Active"
    project_manager: Optional[str] = None
    description: Optional[str] = None
    document_folder_path: Optional[str] = None

class ProjectUpdate(BaseModel):
    model_config = ConfigDict(extra="allow")
    project_name: Optional[str] = None
    client: Optional[str] = None
    location: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    project_status: Optional[str] = None
    project_manager: Optional[str] = None
    description: Optional[str] = None
    document_folder_path: Optional[str] = None

@router.get("")
async def get_projects(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    from utils.paging import parse_paging, build_filter
    skip, limit, q = parse_paging(request.query_params)
    flt = build_filter(q, ["project_wbs", "project_name", "client", "location", "project_manager", "project_status"])
    if request.query_params.get("paged") == "1" or q or request.query_params.get("skip") or request.query_params.get("limit"):
        total = await db.projects.count_documents(flt)
        items = await db.projects.find(flt, {"_id": 0}).skip(skip).limit(limit).to_list(limit)
        return {"items": items, "total": total, "skip": skip, "limit": limit}
    projects = await db.projects.find({}, {"_id": 0}).to_list(5000)
    return projects

@router.post("")
async def create_project(request: Request, data: ProjectCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)

    existing = await db.projects.find_one({"project_wbs": data.project_wbs})
    if existing:
        raise HTTPException(status_code=400, detail="Project WBS already exists")

    proj_doc = {
        **data.model_dump(),
        "created_by": user["email"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }

    await db.projects.insert_one(proj_doc)
    proj_doc.pop("_id", None)
    await log_audit(db, user["email"], "CREATE", "project", data.project_wbs, proj_doc)
    return proj_doc

@router.put("/{project_wbs}")
async def update_project(request: Request, project_wbs: str, data: ProjectUpdate):
    db = request.app.mongodb
    user = await get_current_user(request, db)

    update_data = {k: v for k, v in data.model_dump().items() if v is not None}

    result = await db.projects.update_one(
        {"project_wbs": project_wbs},
        {"$set": update_data}
    )

    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Project not found")

    updated = await db.projects.find_one({"project_wbs": project_wbs}, {"_id": 0})
    await log_audit(db, user["email"], "UPDATE", "project", project_wbs, update_data)
    return updated

@router.delete("/{project_wbs}")
async def delete_project(request: Request, project_wbs: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)

    result = await db.projects.delete_one({"project_wbs": project_wbs})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Project not found")

    await log_audit(db, user["email"], "DELETE", "project", project_wbs, {})
    return {"message": "Project deleted"}
