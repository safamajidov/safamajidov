"""Reliability metrics calculations: MTBF, MTTR, Availability"""
from fastapi import APIRouter, Request
from datetime import datetime, timezone
from utils.auth_utils import get_current_user

router = APIRouter()

def parse_dt(s):
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except Exception:
        return None

@router.get("")
async def get_reliability_metrics(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    assets = await db.assets.find({}, {"_id": 0}).to_list(1000)
    metrics = []
    
    for asset in assets:
        # Get all corrective WOs for this asset
        corrective_wos = await db.work_orders.find({
            "asset_id": asset["asset_id"],
            "maintenance_type": "Corrective",
            "wo_status": "Closed"
        }, {"_id": 0}).to_list(1000)
        
        if not corrective_wos:
            metrics.append({
                "asset_id": asset["asset_id"],
                "asset_description": asset.get("description"),
                "criticality": asset.get("criticality"),
                "failures": 0,
                "mtbf_hours": 0,
                "mttr_hours": 0,
                "availability": 100.0
            })
            continue
        
        failures = len(corrective_wos)
        total_downtime = 0
        total_repairs = 0
        
        for wo in corrective_wos:
            start = parse_dt(wo.get("start_date"))
            end = parse_dt(wo.get("work_completion_date"))
            if start and end:
                downtime = (end - start).total_seconds() / 3600  # hours
                total_downtime += downtime
                total_repairs += 1
        
        mttr = total_downtime / total_repairs if total_repairs > 0 else 0
        
        # Calculate operating time (estimate based on asset age)
        install = parse_dt(asset.get("installation_date") or asset.get("created_at"))
        if install:
            now = datetime.now(timezone.utc)
            operating_hours = (now - install).total_seconds() / 3600
        else:
            operating_hours = 8760  # default 1 year
        
        uptime = max(0, operating_hours - total_downtime)
        mtbf = uptime / failures if failures > 0 else uptime
        availability = (uptime / operating_hours * 100) if operating_hours > 0 else 100
        
        metrics.append({
            "asset_id": asset["asset_id"],
            "asset_description": asset.get("description"),
            "criticality": asset.get("criticality"),
            "failures": failures,
            "mtbf_hours": round(mtbf, 2),
            "mttr_hours": round(mttr, 2),
            "availability": round(availability, 2)
        })
    
    return metrics
