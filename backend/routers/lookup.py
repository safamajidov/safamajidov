"""Lookup endpoints used by frontend autofill — when user picks an Asset/Employee/Project ID
inside a form, these endpoints return the linked record so the UI can auto-populate descriptions,
manufacturer, model, serial, area, name, etc.
"""
from fastapi import APIRouter, HTTPException, Request
from utils.auth_utils import get_current_user

router = APIRouter()


@router.get("/asset/{asset_id}")
async def lookup_asset(request: Request, asset_id: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    a = await db.assets.find_one({"asset_id": asset_id}, {"_id": 0})
    if not a:
        raise HTTPException(404, "Asset not found")
    return {
        "asset_id": a.get("asset_id"),
        "description": a.get("description"),
        "manufacturer": a.get("manufacturer"),
        "model": a.get("model"),
        "serial_number": a.get("serial_number"),
        "area_location_service": a.get("area_location_service") or a.get("location"),
        "discipline": a.get("discipline"),
        "category": a.get("category"),
        "criticality": a.get("criticality"),
        "status": a.get("status"),
        "parent_asset_id": a.get("parent_asset_id"),
        "asset_sub_type_id": a.get("asset_sub_type_id"),
        "project_wbs": a.get("project_wbs")
    }


@router.get("/employee/{employee_id}")
async def lookup_employee(request: Request, employee_id: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    e = await db.employees.find_one({"employee_id": employee_id}, {"_id": 0})
    if not e:
        raise HTTPException(404, "Employee not found")
    return {
        "employee_id": e.get("employee_id"),
        "full_name": f"{e.get('first_name', '')} {e.get('last_name', '')}".strip(),
        "first_name": e.get("first_name"),
        "last_name": e.get("last_name"),
        "email": e.get("email"),
        "job_title": e.get("job_title"),
        "department": e.get("department"),
        "project_wbs": e.get("project_wbs"),
        "cost_center": e.get("cost_center"),
        "reporting_manager": e.get("reporting_manager")
    }


@router.get("/project/{project_wbs}")
async def lookup_project(request: Request, project_wbs: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    p = await db.projects.find_one({"project_wbs": project_wbs}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Project not found")
    return {
        "project_wbs": p.get("project_wbs"),
        "project_name": p.get("project_name"),
        "client": p.get("client"),
        "location": p.get("location"),
        "project_manager": p.get("project_manager"),
        "project_status": p.get("project_status")
    }


@router.get("/part/{part_number}")
async def lookup_part(request: Request, part_number: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    p = await db.parts.find_one({"part_number": part_number}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Part not found")
    return {
        "part_number": p.get("part_number"),
        "description": p.get("description") or p.get("brief_description"),
        "manufacturer": p.get("manufacturer"),
        "model": p.get("model"),
        "category": p.get("category"),
        "parent_asset_id": p.get("parent_asset_id"),
        "stock_location": p.get("stock_location"),
        "on_hand_quantity": p.get("on_hand_quantity"),
        "unit_cost": p.get("unit_cost"),
        "criticality": p.get("criticality")
    }
