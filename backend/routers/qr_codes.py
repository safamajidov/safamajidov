"""QR Code generation and lookup router"""
import io
import qrcode
import os
from fastapi import APIRouter, HTTPException, Request, Response
from utils.auth_utils import get_current_user

router = APIRouter()

FRONTEND_URL = os.environ.get("FRONTEND_URL", "https://facility-manager-47.preview.emergentagent.com")


def make_qr_png(data: str) -> bytes:
    """Generate QR code as PNG bytes"""
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=10,
        border=2
    )
    qr.add_data(data)
    qr.make(fit=True)
    
    img = qr.make_image(fill_color="black", back_color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf.getvalue()


@router.get("/asset/{asset_id}")
async def asset_qr(request: Request, asset_id: str):
    """Generate QR code for asset - encodes deep link to asset detail"""
    db = request.app.mongodb
    await get_current_user(request, db)
    
    asset = await db.assets.find_one({"asset_id": asset_id})
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    
    deep_link = f"{FRONTEND_URL}/scan?type=asset&id={asset_id}"
    png = make_qr_png(deep_link)
    return Response(content=png, media_type="image/png", headers={
        "Content-Disposition": f'inline; filename="asset_{asset_id}_qr.png"'
    })


@router.get("/work-order/{wo_no}")
async def wo_qr(request: Request, wo_no: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    wo = await db.work_orders.find_one({"work_order_no": wo_no})
    if not wo:
        raise HTTPException(status_code=404, detail="Work Order not found")
    
    deep_link = f"{FRONTEND_URL}/scan?type=work-order&id={wo_no}"
    png = make_qr_png(deep_link)
    return Response(content=png, media_type="image/png", headers={
        "Content-Disposition": f'inline; filename="wo_{wo_no}_qr.png"'
    })


@router.get("/part/{part_number}")
async def part_qr(request: Request, part_number: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    part = await db.parts.find_one({"part_number": part_number})
    if not part:
        raise HTTPException(status_code=404, detail="Part not found")
    
    deep_link = f"{FRONTEND_URL}/scan?type=part&id={part_number}"
    png = make_qr_png(deep_link)
    return Response(content=png, media_type="image/png")


@router.get("/scan-lookup")
async def scan_lookup(request: Request, type: str, id: str):
    """Lookup endpoint for scanned QR codes - returns resource details"""
    db = request.app.mongodb
    await get_current_user(request, db)
    
    if type == "asset":
        doc = await db.assets.find_one({"asset_id": id}, {"_id": 0})
    elif type == "work-order":
        doc = await db.work_orders.find_one({"work_order_no": id}, {"_id": 0})
    elif type == "part":
        doc = await db.parts.find_one({"part_number": id}, {"_id": 0})
    else:
        raise HTTPException(status_code=400, detail="Unknown resource type")
    
    if not doc:
        raise HTTPException(status_code=404, detail="Resource not found")
    
    return {"type": type, "resource": doc}
