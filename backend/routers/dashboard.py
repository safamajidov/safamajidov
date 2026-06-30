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


def _build_wo_filter(project_wbs=None, start_date=None, end_date=None, discipline=None, area=None):
    flt = {}
    if project_wbs:
        flt["project_wbs"] = project_wbs
    if discipline:
        flt["discipline"] = discipline
    if area:
        flt["area_location_service"] = area
    date_q = {}
    if start_date:
        date_q["$gte"] = start_date
    if end_date:
        date_q["$lte"] = end_date
    if date_q:
        flt["created_at"] = date_q
    return flt


@router.get("/management-kpis")
async def management_kpis(request: Request, project_wbs: str = None, start_date: str = None,
                          end_date: str = None, discipline: str = None, area: str = None):
    """Management dashboard KPIs with filters."""
    db = request.app.mongodb
    await get_current_user(request, db)
    flt = _build_wo_filter(project_wbs, start_date, end_date, discipline, area)
    now_iso = datetime.now(timezone.utc).isoformat()

    total_wo = await db.work_orders.count_documents(flt)
    open_wo = await db.work_orders.count_documents({**flt, "wo_status": {"$in": ["Open", "In Progress"]}})
    closed_wo = await db.work_orders.count_documents({**flt, "wo_status": {"$in": ["Closed", "Completed"]}})
    overdue_wo = await db.work_orders.count_documents({**flt, "wo_status": {"$in": ["Open", "In Progress"]}, "target_date": {"$lt": now_iso}})
    completed_on_time = await db.work_orders.count_documents({
        **flt, "wo_status": {"$in": ["Closed", "Completed"]},
        "$expr": {"$lte": [{"$ifNull": ["$work_completion_date", "$updated_at"]}, "$target_date"]}
    })
    on_time_rate = (completed_on_time / closed_wo * 100) if closed_wo else 0

    # Backlog = open WOs man-hours
    backlog_agg = await db.work_orders.aggregate([
        {"$match": {**flt, "wo_status": {"$in": ["Open", "In Progress"]}}},
        {"$group": {"_id": None, "hours": {"$sum": {"$ifNull": ["$estimated_hours", 0]}}}}
    ]).to_list(1)
    backlog_hours = backlog_agg[0]["hours"] if backlog_agg else 0

    # By maintenance type
    by_type = await db.work_orders.aggregate([
        {"$match": flt}, {"$group": {"_id": "$maintenance_type", "count": {"$sum": 1}}}
    ]).to_list(20)
    by_priority = await db.work_orders.aggregate([
        {"$match": flt}, {"$group": {"_id": "$priority", "count": {"$sum": 1}}}
    ]).to_list(20)
    by_discipline = await db.work_orders.aggregate([
        {"$match": flt}, {"$group": {"_id": "$discipline", "count": {"$sum": 1}}}
    ]).to_list(20)
    by_status = await db.work_orders.aggregate([
        {"$match": flt}, {"$group": {"_id": "$wo_status", "count": {"$sum": 1}}}
    ]).to_list(20)

    # Costs
    cost_agg = await db.work_orders.aggregate([
        {"$match": flt}, {"$group": {"_id": None, "total": {"$sum": {"$ifNull": ["$actual_cost", 0]}}}}
    ]).to_list(1)
    total_wo_cost = cost_agg[0]["total"] if cost_agg else 0
    po_cost_agg = await db.order_tracking.aggregate([
        {"$group": {"_id": None, "total": {"$sum": {"$ifNull": ["$cost", 0]}}}}
    ]).to_list(1)
    total_po_cost = po_cost_agg[0]["total"] if po_cost_agg else 0

    # Expiry counts
    pat_overdue = await db.pat_tests.count_documents({"status": "OVERDUE"})
    pat_due = await db.pat_tests.count_documents({"status": "DUE SOON"})
    training_expired = await db.training_plans.count_documents({"status": "Expired"})
    training_expiring = await db.training_plans.count_documents({"status": "Expiring Soon"})
    tool_overdue = await db.tools.count_documents({"calibration_status": "OVERDUE"})

    # Stock alerts
    low_stock = await db.parts.count_documents({"$expr": {"$lte": ["$on_hand_quantity", "$reorder_point"]}})

    # Reliability KPI (overall)
    asset_count = await db.assets.count_documents({})
    critical_assets = await db.assets.count_documents({"criticality": "Critical"})

    return {
        "kpis": {
            "total_wo": total_wo, "open_wo": open_wo, "closed_wo": closed_wo,
            "overdue_wo": overdue_wo, "on_time_rate": round(on_time_rate, 1),
            "backlog_hours": round(backlog_hours, 1),
            "total_wo_cost": round(total_wo_cost, 2), "total_po_cost": round(total_po_cost, 2),
            "asset_count": asset_count, "critical_assets": critical_assets,
            "low_stock_parts": low_stock,
            "pat_overdue": pat_overdue, "pat_due": pat_due,
            "training_expired": training_expired, "training_expiring": training_expiring,
            "tool_overdue": tool_overdue
        },
        "by_type": [{"name": r["_id"] or "Unknown", "value": r["count"]} for r in by_type],
        "by_priority": [{"name": r["_id"] or "Unknown", "value": r["count"]} for r in by_priority],
        "by_discipline": [{"name": r["_id"] or "Unknown", "value": r["count"]} for r in by_discipline],
        "by_status": [{"name": r["_id"] or "Unknown", "value": r["count"]} for r in by_status]
    }


@router.get("/overdue-work-orders")
async def overdue_work_orders(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    now_iso = datetime.now(timezone.utc).isoformat()
    items = await db.work_orders.find({
        "wo_status": {"$in": ["Open", "In Progress"]},
        "target_date": {"$lt": now_iso}
    }, {"_id": 0, "work_order_no": 1, "work_title": 1, "priority": 1, "wo_status": 1,
        "target_date": 1, "assigned_to": 1, "discipline": 1}).sort("target_date", 1).limit(100).to_list(100)
    now = datetime.now(timezone.utc)
    for i in items:
        try:
            tgt = datetime.fromisoformat(i["target_date"].replace("Z", "+00:00"))
            i["days_overdue"] = (now - tgt).days
        except Exception:
            i["days_overdue"] = 0
    return items
