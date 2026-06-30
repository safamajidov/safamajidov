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
    now_dt = datetime.now(timezone.utc)

    total_wo = await db.work_orders.count_documents(flt)
    open_wo = await db.work_orders.count_documents({**flt, "wo_status": "Open"})
    in_progress_wo = await db.work_orders.count_documents({**flt, "wo_status": "In Progress"})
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
        {"$group": {"_id": None, "hours": {"$sum": {"$ifNull": ["$man_hours", {"$ifNull": ["$estimated_hours", 0]}]}}, "count": {"$sum": 1}}}
    ]).to_list(1)
    backlog_hours = backlog_agg[0]["hours"] if backlog_agg else 0
    backlog_count = backlog_agg[0]["count"] if backlog_agg else 0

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

    # Asset criticality breakdown
    by_criticality = await db.assets.aggregate([
        {"$group": {"_id": "$criticality", "count": {"$sum": 1}}}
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

    # ---- Expiry overview (PAT, Training, Tools) using 3-tier taxonomy ----
    lead = {"lead_warning": 30, "lead_notice": 14, "lead_critical": 7}
    lt_doc = await db.settings.find_one({"key": "expiry_lead_time"}, {"_id": 0})
    if lt_doc and isinstance(lt_doc.get("value"), dict):
        v = lt_doc["value"]
        lead = {
            "lead_warning": int(v.get("lead_warning", v.get("days_warning", 30))),
            "lead_notice": int(v.get("lead_notice", 14)),
            "lead_critical": int(v.get("lead_critical", v.get("days_critical", 7)))
        }

    def _classify_simple(due_str):
        if not due_str:
            return None
        try:
            d = datetime.fromisoformat(str(due_str).replace("Z", "+00:00"))
        except Exception:
            return None
        days_left = (d - now_dt).days
        if days_left < 0:
            return "Expired"
        if days_left <= lead["lead_warning"]:
            return "Expiring Soon"
        return "Valid"

    async def _expiry_buckets(collection_name, due_field):
        v = e = es = 0
        async for doc in db[collection_name].find({}, {"_id": 0, due_field: 1}):
            s = _classify_simple(doc.get(due_field))
            if s == "Valid":
                v += 1
            elif s == "Expiring Soon":
                es += 1
            elif s == "Expired":
                e += 1
        return {"valid": v, "expiring_soon": es, "expired": e}

    pat_buckets = await _expiry_buckets("pat_tests", "re_test_due_date")
    training_buckets = await _expiry_buckets("training_plans", "expiry_date")
    tool_buckets = await _expiry_buckets("tools", "next_calibration_date")

    # Stock alerts
    low_stock = await db.parts.count_documents({"$expr": {"$lte": ["$on_hand_quantity", "$reorder_point"]}})

    # Reliability KPI (overall + critical assets only)
    asset_count = await db.assets.count_documents({})
    critical_assets = await db.assets.count_documents({"criticality": "Critical"})

    return {
        "kpis": {
            "total_wo": total_wo, "open_wo": open_wo, "in_progress_wo": in_progress_wo,
            "closed_wo": closed_wo,
            "overdue_wo": overdue_wo, "on_time_rate": round(on_time_rate, 1),
            "backlog_hours": round(backlog_hours, 1), "backlog_count": backlog_count,
            "total_wo_cost": round(total_wo_cost, 2), "total_po_cost": round(total_po_cost, 2),
            "asset_count": asset_count, "critical_assets": critical_assets,
            "low_stock_parts": low_stock,
        },
        "by_type": [{"name": r["_id"] or "Unknown", "value": r["count"]} for r in by_type],
        "by_priority": [{"name": r["_id"] or "Unknown", "value": r["count"]} for r in by_priority],
        "by_discipline": [{"name": r["_id"] or "Unknown", "value": r["count"]} for r in by_discipline],
        "by_status": [{"name": r["_id"] or "Unknown", "value": r["count"]} for r in by_status],
        "by_criticality": [{"name": r["_id"] or "Unknown", "value": r["count"]} for r in by_criticality],
        "expiry_overview": {
            "pat_test": pat_buckets,
            "training": training_buckets,
            "tool_calibration": tool_buckets,
            "lead_time": lead,
        },
    }


@router.get("/filter-options")
async def filter_options(request: Request):
    """Distinct values for the dashboard filter bar."""
    db = request.app.mongodb
    await get_current_user(request, db)
    projects = await db.projects.find({}, {"_id": 0, "project_wbs": 1, "project_name": 1}).to_list(500)
    disciplines = await db.work_orders.distinct("discipline")
    areas = await db.work_orders.distinct("area_location_service")
    return {
        "projects": projects,
        "disciplines": [d for d in disciplines if d],
        "areas": [a for a in areas if a],
    }


@router.get("/low-stock-parts")
async def low_stock_parts(request: Request, limit: int = 25):
    db = request.app.mongodb
    await get_current_user(request, db)
    items = await db.parts.find(
        {"$expr": {"$lte": ["$on_hand_quantity", "$reorder_point"]}},
        {"_id": 0, "part_number": 1, "description": 1, "on_hand_quantity": 1,
         "reorder_point": 1, "minimum_stock": 1, "preferred_supplier": 1, "criticality": 1}
    ).limit(max(1, min(int(limit), 200))).to_list(200)
    return items


@router.get("/reliability-kpis")
async def reliability_kpis(request: Request, top: int = 10):
    """Per-asset MTBF/MTTR/Availability for the top-N critical assets."""
    db = request.app.mongodb
    await get_current_user(request, db)
    crit_assets = await db.assets.find({"criticality": "Critical"}, {"_id": 0}).limit(max(1, min(top, 100))).to_list(100)
    out = []
    for a in crit_assets:
        aid = a.get("asset_id")
        # gather corrective work orders for this asset
        wos = await db.work_orders.find({
            "$or": [{"asset_ids": aid}, {"parent_asset_id": aid}],
            "maintenance_type": "Corrective",
        }, {"_id": 0}).to_list(1000)
        failures = len(wos)
        total_op = sum(float(w.get("operation_hours") or 0) for w in wos)
        total_down = sum(float(w.get("downtime_hours") or 0) for w in wos)
        mtbf = (total_op / failures) if failures else total_op
        mttr = (total_down / failures) if failures else 0
        availability = (total_op / (total_op + total_down) * 100) if (total_op + total_down) > 0 else 100.0
        out.append({
            "asset_id": aid,
            "description": a.get("description"),
            "criticality": a.get("criticality"),
            "failures": failures,
            "mtbf_hours": round(mtbf, 2),
            "mttr_hours": round(mttr, 2),
            "availability": round(availability, 2),
        })
    out.sort(key=lambda x: x["availability"])  # lowest availability first
    return out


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
