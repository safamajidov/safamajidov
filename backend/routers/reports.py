"""Reports module: CSV, Excel and PDF exports"""
from fastapi import APIRouter, Request, Response
from utils.auth_utils import get_current_user
import csv
import io
import openpyxl
from reportlab.lib import colors
from reportlab.lib.pagesizes import landscape, A4
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet

router = APIRouter()

async def fetch_collection(db, collection):
    return await db[collection].find({}, {"_id": 0}).to_list(10000)

def make_csv(data):
    output = io.StringIO()
    if data:
        fieldnames = sorted({k for r in data for k in r.keys()})
        writer = csv.DictWriter(output, fieldnames=fieldnames, extrasaction='ignore')
        writer.writeheader()
        writer.writerows(data)
    return output.getvalue()

def make_xlsx(data, title="Report"):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = title[:30]
    if data:
        headers = sorted({k for r in data for k in r.keys()})
        ws.append(headers)
        for row in data:
            ws.append([str(row.get(h, "")) for h in headers])
    
    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output.getvalue()

def make_pdf(data, title="Report"):
    output = io.BytesIO()
    doc = SimpleDocTemplate(output, pagesize=landscape(A4))
    elements = []
    styles = getSampleStyleSheet()
    
    elements.append(Paragraph(f"<b>{title}</b>", styles["Title"]))
    elements.append(Spacer(1, 12))
    
    if data:
        all_keys = sorted({k for r in data for k in r.keys()})
        headers = all_keys[:8]  # Limit columns for PDF readability
        table_data = [headers]
        for row in data:
            table_data.append([str(row.get(h, ""))[:50] for h in headers])
        
        table = Table(table_data, repeatRows=1)
        table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#facc15")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.black),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("ALIGN", (0, 0), (-1, -1), "LEFT"),
            ("GRID", (0, 0), (-1, -1), 0.25, colors.grey),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ]))
        elements.append(table)
    else:
        elements.append(Paragraph("No data available", styles["Normal"]))
    
    doc.build(elements)
    output.seek(0)
    return output.getvalue()

COLLECTIONS = {
    "work-orders": "work_orders",
    "assets": "assets",
    "parts": "parts",
    "employees": "employees",
    "projects": "projects",
    "order-tracking": "order_tracking",
    "pat-tests": "pat_tests",
    "training": "training_plans",
    "tools": "tools",
    "calibration": "calibration_records",
    "audit-log": "audit_log"
}

@router.get("/{resource}/csv")
async def export_csv(request: Request, resource: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    collection = COLLECTIONS.get(resource)
    if not collection:
        return Response(content="Unknown resource", status_code=404)
    
    data = await fetch_collection(db, collection)
    return Response(
        content=make_csv(data),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={resource}.csv"}
    )

@router.get("/{resource}/xlsx")
async def export_xlsx(request: Request, resource: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    collection = COLLECTIONS.get(resource)
    if not collection:
        return Response(content="Unknown resource", status_code=404)
    
    data = await fetch_collection(db, collection)
    return Response(
        content=make_xlsx(data, title=resource),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={resource}.xlsx"}
    )

@router.get("/{resource}/pdf")
async def export_pdf(request: Request, resource: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    collection = COLLECTIONS.get(resource)
    if not collection:
        return Response(content="Unknown resource", status_code=404)
    
    data = await fetch_collection(db, collection)
    return Response(
        content=make_pdf(data, title=resource.replace("-", " ").title()),
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={resource}.pdf"}
    )
