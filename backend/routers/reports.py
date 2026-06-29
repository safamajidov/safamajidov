"""Reports module: CSV, Excel and PDF exports + Excel import"""
from fastapi import APIRouter, Request, Response, UploadFile, File, HTTPException
from utils.auth_utils import get_current_user
from utils.audit import log_audit
from datetime import datetime, timezone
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


# Excel import — unique key per collection
UNIQUE_KEYS = {
    "work_orders": "work_order_no",
    "assets": "asset_id",
    "parts": "part_number",
    "employees": "employee_id",
    "projects": "project_wbs",
    "order_tracking": "msr_number",
    "pat_tests": "equipment_id",
    "training_plans": "certificate_number",
    "tools": "tool_id",
    "calibration_records": "equipment_id",
}


def _coerce(value):
    """Convert openpyxl cell values to JSON-friendly types."""
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
    if isinstance(value, str):
        v = value.strip()
        return v if v else None
    return value


@router.post("/{resource}/import-xlsx")
async def import_xlsx(request: Request, resource: str, file: UploadFile = File(...)):
    """Bulk import rows from an .xlsx file. First row = header (DB field names).
    Upserts by unique key per resource. Admin/Manager only."""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    if user.get("role") not in ("Admin", "Manager"):
        raise HTTPException(status_code=403, detail="Admin or Manager role required for bulk import")

    collection = COLLECTIONS.get(resource)
    if not collection:
        raise HTTPException(status_code=404, detail="Unknown resource")

    contents = await file.read()
    try:
        wb = openpyxl.load_workbook(io.BytesIO(contents), data_only=True)
        ws = wb.active
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid xlsx: {e}")

    rows = list(ws.iter_rows(values_only=True))
    if len(rows) < 2:
        raise HTTPException(status_code=400, detail="File must have a header row and at least one data row")

    headers = [str(h).strip() if h is not None else "" for h in rows[0]]
    if not any(headers):
        raise HTTPException(status_code=400, detail="Header row is empty")

    unique_key = UNIQUE_KEYS.get(collection)
    inserted = 0
    updated = 0
    skipped = 0
    errors = []

    for idx, raw_row in enumerate(rows[1:], start=2):
        record = {}
        for h, v in zip(headers, raw_row):
            if h and h != "_id":
                record[h] = _coerce(v)
        # Drop empty rows
        if not any(v not in (None, "") for v in record.values()):
            continue

        record["imported_at"] = datetime.now(timezone.utc).isoformat()
        record["imported_by"] = user["email"]

        try:
            if unique_key and record.get(unique_key):
                res = await db[collection].update_one(
                    {unique_key: record[unique_key]},
                    {"$set": record},
                    upsert=True
                )
                if res.upserted_id:
                    inserted += 1
                else:
                    updated += 1
            else:
                await db[collection].insert_one(record)
                inserted += 1
        except Exception as e:
            skipped += 1
            errors.append({"row": idx, "error": str(e)[:200]})

    summary = {"inserted": inserted, "updated": updated, "skipped": skipped, "total": inserted + updated + skipped}
    if errors:
        summary["errors"] = errors[:20]

    await log_audit(db, user["email"], "IMPORT", resource, file.filename or "unknown", summary)
    return summary
