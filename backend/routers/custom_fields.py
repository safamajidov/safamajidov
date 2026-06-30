"""Dynamic custom field designer.
Admin can add/remove/reorder fields per module (asset, work_order, part, employee, project, etc.).
Field values store transparently via Pydantic ConfigDict(extra='allow') already configured on each Create model.

Schema:
{
  resource_type: "asset" | "work_order" | "part" | "employee" | "project" | "tool" | "pat_test" | "training" | "order_tracking",
  field_name: snake_case unique key,
  field_label: human label (any language),
  field_type: "text" | "number" | "date" | "select" | "textarea" | "checkbox" | "url",
  options: [str] (for select),
  order: int,
  required: bool,
  visible_in_list: bool,
  default_value: any,
  help_text: str
}
"""
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import Optional, List, Any
from datetime import datetime, timezone
import re

from utils.auth_utils import get_current_user

router = APIRouter()

ALLOWED_RESOURCES = {
    "asset", "work_order", "part", "employee", "project", "tool",
    "pat_test", "training", "order_tracking"
}
ALLOWED_TYPES = {"text", "number", "date", "select", "textarea", "checkbox", "url"}
SNAKE = re.compile(r"^[a-z][a-z0-9_]*$")


class FieldCreate(BaseModel):
    field_name: str
    field_label: str
    field_type: str = "text"
    options: Optional[List[str]] = None
    order: int = 100
    required: bool = False
    visible_in_list: bool = False
    default_value: Optional[Any] = None
    help_text: Optional[str] = None


class FieldUpdate(BaseModel):
    field_label: Optional[str] = None
    field_type: Optional[str] = None
    options: Optional[List[str]] = None
    order: Optional[int] = None
    required: Optional[bool] = None
    visible_in_list: Optional[bool] = None
    default_value: Optional[Any] = None
    help_text: Optional[str] = None


class ReorderPayload(BaseModel):
    field_names: List[str]  # ordered list


async def _require_admin(user):
    if user.get("role") != "Admin":
        raise HTTPException(status_code=403, detail="Admin only")


def _validate(resource_type: str, data: FieldCreate):
    if resource_type not in ALLOWED_RESOURCES:
        raise HTTPException(status_code=400, detail=f"Invalid resource_type. Allowed: {sorted(ALLOWED_RESOURCES)}")
    if data.field_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail=f"Invalid field_type. Allowed: {sorted(ALLOWED_TYPES)}")
    if not SNAKE.match(data.field_name):
        raise HTTPException(status_code=400, detail="field_name must be snake_case (lowercase, digits, underscore)")
    # Reserve common names from clobbering routes and DB internals
    reserved = {"_id", "id", "created_at", "updated_at", "created_by", "reorder"}
    if data.field_name in reserved:
        raise HTTPException(status_code=400, detail=f"Reserved field name: {data.field_name}")


@router.get("/{resource_type}")
async def list_fields(request: Request, resource_type: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    if resource_type not in ALLOWED_RESOURCES:
        raise HTTPException(status_code=400, detail="Invalid resource_type")
    fields = await db.custom_fields.find(
        {"resource_type": resource_type},
        {"_id": 0}
    ).sort("order", 1).to_list(500)
    return fields


@router.post("/{resource_type}")
async def create_field(request: Request, resource_type: str, data: FieldCreate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    await _require_admin(user)
    _validate(resource_type, data)

    existing = await db.custom_fields.find_one({
        "resource_type": resource_type, "field_name": data.field_name
    })
    if existing:
        raise HTTPException(status_code=400, detail="Field name already exists for this resource")

    doc = {
        "resource_type": resource_type,
        **data.model_dump(),
        "created_by": user["email"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.custom_fields.insert_one(doc)
    doc.pop("_id", None)
    return doc


@router.put("/{resource_type}/{field_name}")
async def update_field(request: Request, resource_type: str, field_name: str, data: FieldUpdate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    await _require_admin(user)

    if data.field_type and data.field_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail="Invalid field_type")

    update = {k: v for k, v in data.model_dump().items() if v is not None}
    update["updated_at"] = datetime.now(timezone.utc).isoformat()

    res = await db.custom_fields.update_one(
        {"resource_type": resource_type, "field_name": field_name},
        {"$set": update}
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Field not found")

    updated = await db.custom_fields.find_one(
        {"resource_type": resource_type, "field_name": field_name}, {"_id": 0}
    )
    return updated


@router.delete("/{resource_type}/{field_name}")
async def delete_field(request: Request, resource_type: str, field_name: str):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    await _require_admin(user)

    res = await db.custom_fields.delete_one(
        {"resource_type": resource_type, "field_name": field_name}
    )
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Field not found")
    return {"message": "Field deleted"}


@router.post("/{resource_type}/reorder")
async def reorder_fields(request: Request, resource_type: str, payload: ReorderPayload):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    await _require_admin(user)

    for idx, name in enumerate(payload.field_names):
        await db.custom_fields.update_one(
            {"resource_type": resource_type, "field_name": name},
            {"$set": {"order": idx * 10}}
        )
    return {"message": "Order updated"}


@router.get("")
async def list_all(request: Request):
    """Get all custom fields grouped by resource_type — used by frontend useCustomFields hook."""
    db = request.app.mongodb
    await get_current_user(request, db)
    fields = await db.custom_fields.find({}, {"_id": 0}).sort([("resource_type", 1), ("order", 1)]).to_list(2000)
    grouped = {}
    for f in fields:
        grouped.setdefault(f["resource_type"], []).append(f)
    return grouped
