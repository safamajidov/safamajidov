from fastapi import APIRouter, Request
from utils.auth_utils import get_current_user

router = APIRouter()

@router.get("/stats")
async def get_dashboard_stats(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    # Work Order stats
    total_wo = await db.work_orders.count_documents({})
    open_wo = await db.work_orders.count_documents({"wo_status": "Open"})
    in_progress_wo = await db.work_orders.count_documents({"wo_status": "In Progress"})
    completed_wo = await db.work_orders.count_documents({"wo_status": "Completed"})
    
    # Parts stats
    total_parts = await db.parts.count_documents({})
    low_stock_parts = await db.parts.count_documents(
        {"$expr": {"$lte": ["$on_hand_quantity", "$reorder_point"]}}
    )
    
    # Asset stats
    total_assets = await db.assets.count_documents({})
    critical_assets = await db.assets.count_documents({"criticality": "Critical"})
    
    # Tools stats
    total_tools = await db.tools.count_documents({})
    
    # Training stats
    total_training = await db.training_plans.count_documents({})
    
    return {
        "work_orders": {
            "total": total_wo,
            "open": open_wo,
            "in_progress": in_progress_wo,
            "completed": completed_wo
        },
        "parts": {
            "total": total_parts,
            "low_stock": low_stock_parts
        },
        "assets": {
            "total": total_assets,
            "critical": critical_assets
        },
        "tools": {
            "total": total_tools
        },
        "training": {
            "total": total_training
        }
    }

@router.get("/recent-activity")
async def get_recent_activity(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    # Get recent work orders
    recent_wo = await db.work_orders.find({}, {"_id": 0}).sort("created_at", -1).limit(10).to_list(10)
    
    return {"recent_work_orders": recent_wo}
