from fastapi import APIRouter, Request, Response
from utils.auth_utils import get_current_user
import csv
import io

router = APIRouter()

@router.get("/work-orders/csv")
async def export_work_orders_csv(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    work_orders = await db.work_orders.find({}, {"_id": 0}).to_list(1000)
    
    # Create CSV
    output = io.StringIO()
    if work_orders:
        fieldnames = list(work_orders[0].keys())
        writer = csv.DictWriter(output, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(work_orders)
    
    csv_content = output.getvalue()
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=work_orders.csv"}
    )

@router.get("/assets/csv")
async def export_assets_csv(request: Request):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    assets = await db.assets.find({}, {"_id": 0}).to_list(1000)
    
    output = io.StringIO()
    if assets:
        fieldnames = list(assets[0].keys())
        writer = csv.DictWriter(output, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(assets)
    
    csv_content = output.getvalue()
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=assets.csv"}
    )
