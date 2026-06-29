"""Dashboard statistics and charts data"""
from fastapi import APIRouter, Request
from datetime import datetime, timezone, timedelta
from utils.auth_utils import get_current_user

router = APIRouter()

@router.get("/stats")
async def get_dashboard_stats(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    total_wo = await db.work_orders.count_documents({})
    open_wo = await db.work_orders.count_documents({"wo_status": "Open"})
    in_progress_wo = await db.work_orders.count_documents({"wo_status": "In Progress"})
    completed_wo = await db.work_orders.count_documents({"wo_status": "Completed"})
    closed_wo = await db.work_orders.count_documents({"wo_status": "Closed"})
    
    total_parts = await db.parts.count_documents({})
    low_stock_parts = await db.parts.count_documents(
        {"$expr": {"$lte": ["$on_hand_quantity", "$reorder_point"]}}
    )
    
    total_assets = await db.assets.count_documents({})
    critical_assets = await db.assets.count_documents({"criticality": "Critical"})
    
    total_tools = await db.tools.count_documents({})
    total_employees = await db.employees.count_documents({})
    total_training = await db.training_plans.count_documents({})
    
    # PAT tests overdue/due-soon
    pat_overdue = await db.pat_tests.count_documents({"status": "OVERDUE"})
    pat_due_soon = await db.pat_tests.count_documents({"status": "DUE SOON"})
    
    # Overdue work orders
    now_iso = datetime.now(timezone.utc).isoformat()
    overdue_wo = await db.work_orders.count_documents({
        "wo_status": {"$in": ["Open", "In Progress"]},
        "target_date": {"$lt": now_iso}
    })
    
    return {
        "work_orders": {
            "total": total_wo,
            "open": open_wo,
            "in_progress": in_progress_wo,
            "completed": completed_wo,
            "closed": closed_wo,
            "overdue": overdue_wo
        },
        "parts": {"total": total_parts, "low_stock": low_stock_parts},
        "assets": {"total": total_assets, "critical": critical_assets},
        "tools": {"total": total_tools},
        "training": {"total": total_training},
        "employees": {"total": total_employees},
        "pat_tests": {"overdue": pat_overdue, "due_soon": pat_due_soon}
    }

@router.get("/charts/work-orders-by-type")
async def wo_by_type(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    pipeline = [{"$group": {"_id": "$maintenance_type", "count": {"$sum": 1}}}]
    result = await db.work_orders.aggregate(pipeline).to_list(10)
    return [{"name": r["_id"] or "Unknown", "value": r["count"]} for r in result]

@router.get("/charts/work-orders-by-status")
async def wo_by_status(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    pipeline = [{"$group": {"_id": "$wo_status", "count": {"$sum": 1}}}]
    result = await db.work_orders.aggregate(pipeline).to_list(10)
    return [{"name": r["_id"] or "Unknown", "value": r["count"]} for r in result]

@router.get("/charts/work-orders-trend")
async def wo_trend(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    now = datetime.now(timezone.utc)
    start = now - timedelta(days=30)
    
    pipeline = [
        {"$match": {"created_at": {"$gte": start.isoformat()}}},
        {"$project": {"day": {"$substr": ["$created_at", 0, 10]}}},
        {"$group": {"_id": "$day", "count": {"$sum": 1}}}
    ]
    result = await db.work_orders.aggregate(pipeline).to_list(100)
    count_by_day = {r["_id"]: r["count"] for r in result}
    
    days = []
    for i in range(30, -1, -1):
        date_str = (now - timedelta(days=i)).strftime("%Y-%m-%d")
        days.append({"date": date_str, "count": count_by_day.get(date_str, 0)})
    return days

@router.get("/charts/assets-by-criticality")
async def assets_by_criticality(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    pipeline = [{"$group": {"_id": "$criticality", "count": {"$sum": 1}}}]
    result = await db.assets.aggregate(pipeline).to_list(10)
    return [{"name": r["_id"] or "Unknown", "value": r["count"]} for r in result]

@router.get("/recent-activity")
async def get_recent_activity(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    recent_wo = await db.work_orders.find({}, {"_id": 0}).sort("created_at", -1).limit(10).to_list(10)
    return {"recent_work_orders": recent_wo}
