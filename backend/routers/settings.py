"""System settings: menu ordering, branding, login customization, generic key-value.
Only Admin can write; all authenticated users can read."""
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import Optional, List, Any, Dict
from utils.auth_utils import get_current_user

router = APIRouter()

# Default sidebar order (must match Layout.js menu items)
DEFAULT_MENU_ORDER = [
    "/", "/assets", "/work-orders", "/parts", "/tools", "/employees",
    "/projects", "/order-tracking", "/pat-tests", "/calibration",
    "/training", "/approvals", "/reliability", "/reports", "/settings"
]

DEFAULT_BRANDING = {
    "site_name": "CMMS",
    "company_name": "GLENSOL",
    "logo_url": "",
    "tagline": "Maintenance System",
    "primary_color": "#facc15",  # yellow-400
    "login_title": "CMMS",
    "login_subtitle": "GLENSOL Maintenance System",
    "login_show_default_credentials": False,
    "login_background_url": ""
}


# Built-in menu items (paths must match real React routes)
DEFAULT_MENUS = [
    {"path": "/", "label": "Dashboard", "icon": "House"},
    {"path": "/projects", "label": "Project Info", "icon": "Briefcase"},
    {"path": "/employees", "label": "Employees", "icon": "Users"},
    {"path": "/assets", "label": "Assets", "icon": "Package"},
    {"path": "/work-orders", "label": "Work Orders", "icon": "ClipboardText"},
    {"path": "/parts", "label": "Parts", "icon": "Wrench"},
    {"path": "/order-tracking", "label": "Order Tracking", "icon": "ShoppingCart"},
    {"path": "/pat-tests", "label": "PAT Test", "icon": "Lightning"},
    {"path": "/tools", "label": "Tools", "icon": "Toolbox"},
    {"path": "/training", "label": "Training Plan", "icon": "GraduationCap"},
    {"path": "/reliability", "label": "Reliability", "icon": "ChartBar"},
    {"path": "/due-expiring", "label": "Due / Expiring", "icon": "Bell"},
    {"path": "/settings", "label": "Settings", "icon": "Gear"},
]


class SettingUpdate(BaseModel):
    key: str
    value: Any


class MenuOrderUpdate(BaseModel):
    order: List[str]
    hidden: Optional[List[str]] = None  # paths to hide
    labels: Optional[Dict[str, str]] = None  # path -> custom label
    icons: Optional[Dict[str, str]] = None  # path -> icon name
    custom: Optional[List[Dict[str, Any]]] = None  # custom menu entries


class BrandingUpdate(BaseModel):
    site_name: Optional[str] = None
    company_name: Optional[str] = None
    logo_url: Optional[str] = None
    tagline: Optional[str] = None
    primary_color: Optional[str] = None
    login_title: Optional[str] = None
    login_subtitle: Optional[str] = None
    login_show_default_credentials: Optional[bool] = None
    login_background_url: Optional[str] = None


async def _require_admin(user):
    """Settings is reserved for the Super-Admin only (per Block 1+2 spec)."""
    if not user.get("is_super_admin"):
        raise HTTPException(status_code=403, detail="Super-Admin only")


@router.get("")
async def get_settings(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    settings = await db.settings.find({}, {"_id": 0}).to_list(200)
    return settings


@router.put("")
async def update_setting(request: Request, data: SettingUpdate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    await _require_admin(user)
    await db.settings.update_one(
        {"key": data.key},
        {"$set": {"key": data.key, "value": data.value}},
        upsert=True
    )
    return {"message": "Setting updated"}


# ---------- Menu ordering ----------

@router.get("/menu-order")
async def get_menu_order(request: Request):
    db = request.app.mongodb
    await get_current_user(request, db)
    doc = await db.settings.find_one({"key": "menu_order"}, {"_id": 0})
    cfg = doc.get("value", {}) if doc and isinstance(doc.get("value"), dict) else {}
    order = cfg.get("order") or [m["path"] for m in DEFAULT_MENUS]
    hidden = cfg.get("hidden") or []
    labels = cfg.get("labels") or {}
    icons = cfg.get("icons") or {}
    custom = cfg.get("custom") or []
    # Build resolved menu list (in saved order, including any custom items)
    built_in_by_path = {m["path"]: m for m in DEFAULT_MENUS}
    custom_by_path = {c.get("path"): c for c in custom if isinstance(c, dict) and c.get("path")}
    resolved = []
    seen = set()
    for path in order:
        if path in seen:
            continue
        seen.add(path)
        base = built_in_by_path.get(path) or custom_by_path.get(path)
        if not base:
            continue
        resolved.append({
            "path": path,
            "label": labels.get(path) or base.get("label") or path,
            "icon": icons.get(path) or base.get("icon") or "List",
            "hidden": path in hidden,
            "custom": path in custom_by_path,
        })
    # Append any built-ins not present in saved order (so newly-added menus appear)
    for m in DEFAULT_MENUS:
        if m["path"] not in seen:
            resolved.append({
                "path": m["path"],
                "label": labels.get(m["path"]) or m["label"],
                "icon": icons.get(m["path"]) or m["icon"],
                "hidden": m["path"] in hidden,
                "custom": False,
            })
    return {"order": order, "hidden": hidden, "labels": labels, "icons": icons, "custom": custom, "menus": resolved}


@router.put("/menu-order")
async def update_menu_order(request: Request, data: MenuOrderUpdate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    await _require_admin(user)

    value = {
        "order": data.order,
        "hidden": data.hidden or [],
        "labels": data.labels or {},
        "icons": data.icons or {},
        "custom": data.custom or [],
    }
    await db.settings.update_one(
        {"key": "menu_order"},
        {"$set": {"key": "menu_order", "value": value}},
        upsert=True,
    )
    return value


# ---------- Branding ----------

@router.get("/branding")
async def get_branding(request: Request):
    """Public-ish: needed before login for the Login page; we keep auth required and
    let the Login page show defaults if call fails."""
    db = request.app.mongodb
    doc = await db.settings.find_one({"key": "branding"}, {"_id": 0})
    if doc and isinstance(doc.get("value"), dict):
        merged = {**DEFAULT_BRANDING, **doc["value"]}
        return merged
    return DEFAULT_BRANDING


@router.put("/branding")
async def update_branding(request: Request, data: BrandingUpdate):
    db = request.app.mongodb
    user = await get_current_user(request, db)
    await _require_admin(user)

    current = await db.settings.find_one({"key": "branding"}, {"_id": 0})
    current_value = current.get("value", {}) if current else {}
    update_value = {**current_value, **{k: v for k, v in data.model_dump().items() if v is not None}}
    await db.settings.update_one(
        {"key": "branding"},
        {"$set": {"key": "branding", "value": update_value}},
        upsert=True
    )
    return {**DEFAULT_BRANDING, **update_value}
