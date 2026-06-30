from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict
from typing import Optional
from datetime import datetime, timezone, timedelta
from utils.auth_utils import get_current_user
from utils.audit import log_audit

router = APIRouter()

class PATTestCreate(BaseModel):
    model_config = ConfigDict(extra="allow")
    equipment_id: str
    equipment_name: str
    test_date: str
    re_test_interval_months: int = 12
    tester_model: Optional[str] = None
    test_engineer: Optional[str] = None
    test_result: str = "PASS"
    notes: Optional[str] = None
    # Extended fields
    pat_id: Optional[str] = None
    location: Optional[str] = None
    owner: Optional[str] = None
    test_methodology: Optional[str] = None
    tester_calibration_due_date: Optional[str] = None
    certificate_scan_file: Optional[str] = None
    comments: Optional[str] = None

def calc_status(re_test_due_date: str) -> str:
    try:
        due = datetime.fromisoformat(re_test_due_date.replace("Z", "+00:00"))
        now = datetime.now(timezone.utc)
        days = (due - now).days
        if days < 0:
            return "OVERDUE"
        elif days <= 30:
            return "DUE SOON"
        return "OK"
    except Exception:
        return "OK"

@router.get("")
async def get_pat_tests(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    from utils.paging import parse_paging, build_filter
    skip, limit, q = parse_paging(request.query_params)
    flt = build_filter(q, ["equipment_id", "equipment_name", "pat_id", "location", "owner", "test_engineer"])
    if request.query_params.get("paged") == "1" or q or request.query_params.get("skip") or request.query_params.get("limit"):
        total = await db.pat_tests.count_documents(flt)
        items = await db.pat_tests.find(flt, {"_id": 0}).skip(skip).limit(limit).to_list(limit)
        for t in items:
            if t.get("re_test_due_date"):
                t["status"] = calc_status(t["re_test_due_date"])
        return {"items": items, "total": total, "skip": skip, "limit": limit}
    tests = await db.pat_tests.find({}, {"_id": 0}).to_list(1000)
    for test in tests:
        if test.get("re_test_due_date"):
            test["status"] = calc_status(test["re_test_due_date"])
    return tests

@router.post("")
async def create_pat_test(request: Request, data: PATTestCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    test_date = datetime.fromisoformat(data.test_date.replace("Z", "+00:00"))
    due_date = test_date + timedelta(days=30 * data.re_test_interval_months)
    
    test_doc = {
        **data.model_dump(),
        "re_test_due_date": due_date.isoformat(),
        "status": "OK",
        "created_by": user["email"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    result = await db.pat_tests.insert_one(test_doc)
    test_doc.pop("_id", None)
    test_doc["test_id"] = str(result.inserted_id)
    await log_audit(db, user["email"], "CREATE", "pat_test", data.equipment_id, test_doc)
    return test_doc

@router.delete("/{equipment_id}")
async def delete_pat_test(request: Request, equipment_id: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    result = await db.pat_tests.delete_one({"equipment_id": equipment_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="PAT test not found")
    await log_audit(db, user["email"], "DELETE", "pat_test", equipment_id, {})
    return {"message": "PAT test deleted"}
