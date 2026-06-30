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


# Blank Excel template with the canonical column headers per resource
# Order matches the user-defined "exact field" specification per module.
TEMPLATE_COLUMNS = {
    "projects": ["project_wbs", "project_name", "client", "location", "start_date", "end_date", "project_status", "project_manager", "description", "document_folder_path"],
    "employees": ["employee_id", "first_name", "last_name", "full_name", "image_path", "hourly_rate", "job_title", "department", "project_wbs", "cost_center", "shift_type", "work_location", "reporting_manager", "job_description_file", "email", "birthday", "ppe_size", "boot_size", "personal_phone", "work_phone", "home_address", "zip_post_code", "country", "state_province", "alternate_email", "cv_file", "hire_date", "employment_status", "timesheet_folder_path"],
    "assets": ["asset_id", "parent_asset_id", "asset_sub_type_id", "part_number", "serial_number", "description", "manufacturer", "model", "area_location_service", "category", "criticality", "status", "asset_image_path", "document_file", "cost"],
    "work-orders": ["request_no", "work_order_no", "work_title", "maintenance_type", "work_type", "priority", "wo_status", "requested_by", "assigned_to", "parent_asset_id", "asset_sub_type_id", "asset_description", "area_location_service", "discipline", "manufacturer", "model", "serial_number", "job_plan_file", "permit_no", "isolation_no", "frequency", "target_date", "start_date", "work_completion_date", "closed_by", "man_hours", "downtime_hours", "operation_hours", "materials", "tools", "report_file", "prework_postwork_photo", "created_at", "client_representative", "remarks"],
    "parts": ["part_number", "mmid", "description", "category", "manufacturer", "model", "serial_number", "parent_asset_id", "asset_sub_type_id", "area_location_service", "stock_location", "preferred_supplier", "supplier_part_number", "lead_time_days", "criticality", "stock_item", "status", "condition_code", "minimum_stock", "maximum_stock", "reorder_point", "required_quantity", "on_hand_quantity", "include_in_reorder_list", "disable_part_adjustment", "gl_account", "storage_location", "document_file_number", "certificate_file", "image_path", "site_link", "eol_date", "eos_date", "ltb_date", "obsolescence_risk"],
    "order-tracking": ["msr_title", "msr_number", "msr_date", "requested_by", "pr_number", "pr_date", "po_number", "po_date", "cost", "order_status", "mail_attachment", "comments"],
    "pat-tests": ["equipment_id", "pat_id", "equipment_name", "location", "owner", "test_date", "re_test_interval_months", "re_test_due_date", "test_methodology", "tester_model", "tester_calibration_due_date", "test_engineer", "certificate_scan_file", "comments"],
    "tools": ["tool_id", "tool_name", "category", "location", "serial_number", "responsible_person", "condition", "calibration_required", "calibration_interval_months", "last_calibration_date", "next_calibration_date", "calibration_vendor", "department", "project", "certificate_scan_file", "handover_to", "record_status", "created_at", "updated_at"],
    "training": ["certificate_number", "employee_id", "full_name", "job_title", "training_name", "category", "trainer_company", "issue_date", "expiry_date", "duration_hours", "score", "certificate_file", "comments"],
    "calibration": ["equipment_id", "test_date", "next_calibration_date", "result", "calibration_method", "calibrated_by", "certificate_number"]
}


@router.get("/{resource}/template.xlsx")
async def download_template(request: Request, resource: str):
    """Download a blank .xlsx template with the canonical column headers for the resource."""
    db = request.app.mongodb
    await get_current_user(request, db)
    cols = TEMPLATE_COLUMNS.get(resource)
    if not cols:
        raise HTTPException(404, "No template for resource")

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = resource[:31]
    ws.append(cols)
    # Style header row bold
    for cell in ws[1]:
        cell.font = openpyxl.styles.Font(bold=True)
    # Autosize columns roughly
    for col_idx, col in enumerate(cols, start=1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(col_idx)].width = max(15, len(col) + 2)

    buf = io.BytesIO()
    wb.save(buf)
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={resource}_template.xlsx"}
    )
