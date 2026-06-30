from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict
from typing import Optional
from datetime import datetime, timezone, timedelta
from utils.auth_utils import get_current_user
from utils.audit import log_audit

router = APIRouter()

def _next_cal_date(last_date: Optional[str], interval_months: Optional[int]) -> Optional[str]:
    if not last_date or not interval_months:
        return None
    try:
        last = datetime.fromisoformat(last_date.replace("Z", "+00:00"))
        nxt = last + timedelta(days=30 * interval_months)
        return nxt.isoformat()
    except Exception:
        return None

class ToolCreate(BaseModel):
    model_config = ConfigDict(extra="allow")
    tool_id: str
    tool_name: str
    description: Optional[str] = None
    responsible_person: Optional[str] = None
    calibration_required: bool = False
    calibration_interval_months: Optional[int] = None
    last_calibration_date: Optional[str] = None
    # Extended fields
    category: Optional[str] = None
    location: Optional[str] = None
    serial_number: Optional[str] = None
    condition: Optional[str] = None
    calibration_vendor: Optional[str] = None
    department: Optional[str] = None
    project: Optional[str] = None
    certificate_scan_file: Optional[str] = None
    handover_to: Optional[str] = None
    record_status: Optional[str] = "Active"

class ToolUpdate(BaseModel):
    model_config = ConfigDict(extra="allow")
    tool_name: Optional[str] = None
    description: Optional[str] = None
    responsible_person: Optional[str] = None
    calibration_required: Optional[bool] = None
    calibration_interval_months: Optional[int] = None
    last_calibration_date: Optional[str] = None
    category: Optional[str] = None
    location: Optional[str] = None
    serial_number: Optional[str] = None
    condition: Optional[str] = None
    calibration_vendor: Optional[str] = None
    department: Optional[str] = None
    project: Optional[str] = None
    certificate_scan_file: Optional[str] = None
    handover_to: Optional[str] = None
    record_status: Optional[str] = None

@router.get("")
async def get_tools(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    from utils.paging import parse_paging, build_filter
    skip, limit, q = parse_paging(request.query_params)
    flt = build_filter(q, ["tool_id", "tool_name", "category", "location", "serial_number", "responsible_person", "department", "project"])
    if request.query_params.get("paged") == "1" or q or request.query_params.get("skip") or request.query_params.get("limit"):
        total = await db.tools.count_documents(flt)
        items = await db.tools.find(flt, {"_id": 0}).skip(skip).limit(limit).to_list(limit)
        for t in items:
            if not t.get("next_calibration_date"):
                t["next_calibration_date"] = _next_cal_date(t.get("last_calibration_date"), t.get("calibration_interval_months"))
        return {"items": items, "total": total, "skip": skip, "limit": limit}
    tools = await db.tools.find({}, {"_id": 0}).to_list(5000)
    for t in tools:
        if not t.get("next_calibration_date"):
            t["next_calibration_date"] = _next_cal_date(t.get("last_calibration_date"), t.get("calibration_interval_months"))
    return tools

@router.post("")
async def create_tool(request: Request, data: ToolCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)

    payload = data.model_dump()
    payload["next_calibration_date"] = _next_cal_date(payload.get("last_calibration_date"), payload.get("calibration_interval_months"))
    tool_doc = {
        **payload,
        "created_by": user["email"],
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat()
    }

    await db.tools.insert_one(tool_doc)
    tool_doc.pop("_id", None)
    await log_audit(db, user["email"], "CREATE", "tool", data.tool_id, tool_doc)
    return tool_doc

@router.put("/{tool_id}")
async def update_tool(request: Request, tool_id: str, data: ToolUpdate):
    db = request.app.mongodb
    user = await get_current_user(request, db)

    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    if "last_calibration_date" in update_data or "calibration_interval_months" in update_data:
        existing = await db.tools.find_one({"tool_id": tool_id}) or {}
        last = update_data.get("last_calibration_date", existing.get("last_calibration_date"))
        interval = update_data.get("calibration_interval_months", existing.get("calibration_interval_months"))
        nxt = _next_cal_date(last, interval)
        if nxt:
            update_data["next_calibration_date"] = nxt
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()

    result = await db.tools.update_one({"tool_id": tool_id}, {"$set": update_data})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Tool not found")

    updated = await db.tools.find_one({"tool_id": tool_id}, {"_id": 0})
    await log_audit(db, user["email"], "UPDATE", "tool", tool_id, update_data)
    return updated

@router.delete("/{tool_id}")
async def delete_tool(request: Request, tool_id: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    result = await db.tools.delete_one({"tool_id": tool_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Tool not found")
    await log_audit(db, user["email"], "DELETE", "tool", tool_id, {})
    return {"message": "Tool deleted"}
