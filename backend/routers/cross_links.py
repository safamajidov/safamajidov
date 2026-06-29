"""Cross-link endpoints: fetch related resources for a given entity.
Used by 'Related Items' panels in detail/edit modals.
"""
from fastapi import APIRouter, Request
from utils.auth_utils import get_current_user

router = APIRouter()


@router.get("/asset/{asset_id}")
async def asset_links(request: Request, asset_id: str):
    db = request.app.mongodb
    await get_current_user(request, db)

    # Work orders that contain this asset (asset_id or in asset_ids array, or legacy single asset_id)
    work_orders = await db.work_orders.find({
        "$or": [
            {"asset_ids": asset_id},
            {"asset_id": asset_id},
            {"parent_asset_id": asset_id}
        ]
    }, {"_id": 0, "work_order_no": 1, "work_title": 1, "wo_status": 1, "priority": 1, "target_date": 1, "maintenance_type": 1}).sort("created_at", -1).to_list(100)

    # Parts that reference this asset
    parts = await db.parts.find({
        "parent_asset_id": asset_id
    }, {"_id": 0, "part_number": 1, "description": 1, "on_hand_quantity": 1, "stock_status": 1, "criticality": 1}).to_list(100)

    # Child assets (sub-equipment)
    children = await db.assets.find({
        "parent_asset_id": asset_id
    }, {"_id": 0, "asset_id": 1, "description": 1, "status": 1, "criticality": 1, "category": 1}).to_list(100)

    # PAT tests on this equipment
    pat = await db.pat_tests.find({
        "equipment_id": asset_id
    }, {"_id": 0, "equipment_id": 1, "equipment_name": 1, "test_date": 1, "re_test_due_date": 1, "status": 1, "test_result": 1}).sort("test_date", -1).limit(20).to_list(20)

    # Calibration records
    cal = await db.calibration_records.find({
        "equipment_id": asset_id
    }, {"_id": 0, "equipment_id": 1, "test_date": 1, "next_calibration_date": 1, "result": 1}).sort("test_date", -1).limit(20).to_list(20)

    return {
        "work_orders": work_orders,
        "parts": parts,
        "child_assets": children,
        "pat_tests": pat,
        "calibration": cal,
        "counts": {
            "work_orders": len(work_orders), "parts": len(parts),
            "child_assets": len(children), "pat_tests": len(pat), "calibration": len(cal)
        }
    }


@router.get("/part/{part_number}")
async def part_links(request: Request, part_number: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    part = await db.parts.find_one({"part_number": part_number}, {"_id": 0})
    if not part:
        return {"parent_asset": None, "orders": [], "work_orders_using": []}

    parent_asset = None
    if part.get("parent_asset_id"):
        parent_asset = await db.assets.find_one({"asset_id": part["parent_asset_id"]}, {"_id": 0, "asset_id": 1, "description": 1, "category": 1, "criticality": 1, "status": 1})

    orders = await db.order_tracking.find({
        "part_number": part_number
    }, {"_id": 0, "msr_number": 1, "pr_number": 1, "po_number": 1, "order_status": 1, "quantity": 1, "cost": 1, "msr_date": 1, "auto_generated": 1}).sort("created_at", -1).to_list(50)

    return {
        "parent_asset": parent_asset,
        "orders": orders,
        "counts": {"orders": len(orders), "has_parent": parent_asset is not None}
    }


@router.get("/employee/{employee_id}")
async def employee_links(request: Request, employee_id: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    emp = await db.employees.find_one({"employee_id": employee_id}, {"_id": 0})
    if not emp:
        return {"project": None, "assigned_work_orders": [], "trainings": []}

    project = None
    if emp.get("project_wbs"):
        project = await db.projects.find_one({"project_wbs": emp["project_wbs"]}, {"_id": 0, "project_wbs": 1, "project_name": 1, "client": 1, "location": 1, "project_status": 1})

    assigned_wos = await db.work_orders.find({
        "$or": [
            {"assigned_to": emp.get("email")},
            {"assigned_to": employee_id},
            {"assigned_to_team": emp.get("email")}
        ]
    }, {"_id": 0, "work_order_no": 1, "work_title": 1, "wo_status": 1, "priority": 1, "target_date": 1}).sort("created_at", -1).limit(50).to_list(50)

    trainings = await db.training_plans.find({
        "$or": [{"employee_id": employee_id}, {"employee_email": emp.get("email")}]
    }, {"_id": 0, "training_name": 1, "training_date": 1, "expiry_date": 1, "status": 1, "category": 1}).to_list(50)

    return {
        "project": project,
        "assigned_work_orders": assigned_wos,
        "trainings": trainings,
        "counts": {"work_orders": len(assigned_wos), "trainings": len(trainings), "has_project": project is not None}
    }


@router.get("/project/{project_wbs}")
async def project_links(request: Request, project_wbs: str):
    db = request.app.mongodb
    await get_current_user(request, db)

    employees = await db.employees.find({
        "project_wbs": project_wbs
    }, {"_id": 0, "employee_id": 1, "first_name": 1, "last_name": 1, "job_title": 1, "department": 1, "email": 1}).to_list(500)

    assets = await db.assets.find({
        "project_wbs": project_wbs
    }, {"_id": 0, "asset_id": 1, "description": 1, "category": 1, "criticality": 1, "status": 1}).to_list(500)

    work_orders = await db.work_orders.find({
        "project_wbs": project_wbs
    }, {"_id": 0, "work_order_no": 1, "work_title": 1, "wo_status": 1, "priority": 1}).sort("created_at", -1).limit(100).to_list(100)

    return {
        "employees": employees,
        "assets": assets,
        "work_orders": work_orders,
        "counts": {"employees": len(employees), "assets": len(assets), "work_orders": len(work_orders)}
    }
