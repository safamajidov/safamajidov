import os
from datetime import datetime, timezone
from utils.auth_utils import hash_password, verify_password

async def seed_admin(db):
    admin_email = os.environ.get("ADMIN_EMAIL", "admin@glensol.com")
    admin_password = os.environ.get("ADMIN_PASSWORD", "Admin@123")
    
    existing = await db.users.find_one({"email": admin_email})
    if existing is None:
        hashed = hash_password(admin_password)
        await db.users.insert_one({
            "email": admin_email,
            "password_hash": hashed,
            "first_name": "Admin",
            "last_name": "User",
            "role": "Admin",
            "job_title": "System Administrator",
            "department": "IT",
            "status": "Active",
            "created_at": datetime.now(timezone.utc).isoformat()
        })
        print(f"Admin user created: {admin_email}")
    elif not verify_password(admin_password, existing["password_hash"]):
        await db.users.update_one(
            {"email": admin_email},
            {"$set": {"password_hash": hash_password(admin_password)}}
        )
        print(f"Admin password updated: {admin_email}")
    
    os.makedirs("/app/memory", exist_ok=True)
    with open("/app/memory/test_credentials.md", "w") as f:
        f.write("# Test Credentials\n\n")
        f.write("## Admin Account\n")
        f.write(f"- Email: {admin_email}\n")
        f.write(f"- Password: {admin_password}\n")
        f.write("- Role: Admin\n\n")
        f.write("## API Endpoints\n")
        f.write("- POST /api/auth/login\n")
        f.write("- GET /api/auth/me\n")
        f.write("- POST /api/auth/logout\n")

async def seed_lists(db):
    lists_data = [
        {"list_id": "maintenance_types", "values": ["Preventive", "Predictive", "Corrective"]},
        {"list_id": "work_types", "values": ["Inspection", "Test", "Calibration", "Lubrication", "Repair", "Maintenance", "Replacement", "Greasing", "Cleaning", "NDT", "Functional Test"]},
        {"list_id": "priorities", "values": ["Critical", "High", "Medium", "Low"]},
        {"list_id": "wo_statuses", "values": ["Open", "In Progress", "Completed", "Closed", "Canceled", "On Hold"]},
        {"list_id": "frequencies", "values": ["Daily", "Weekly", "Monthly", "2 Months", "Quarterly", "Semi-Annual", "Annual", "2 Years", "3 Years"]},
        {"list_id": "criticalities", "values": ["Critical", "High", "Medium", "Low"]},
        {"list_id": "asset_statuses", "values": ["Active", "Inactive", "Under Maintenance", "Retired"]},
        {"list_id": "disciplines", "values": ["Electrical", "Mechanical", "Instrumentation", "Control", "Civil", "HVAC", "Piping", "Structural"]},
        {"list_id": "roles", "values": ["Admin", "Manager", "Supervisor", "Planner", "Technician", "Engineer", "HR", "Viewer"]},
        {"list_id": "asset_categories", "values": ["Pump", "Compressor", "Generator", "Tank", "Heat Exchanger", "Valve", "Motor", "Vessel", "Filter", "Analyzer", "Instrument", "Tool", "Lifting Equipment", "Vehicle"]},
        {"list_id": "departments", "values": ["Maintenance", "Operations", "Engineering", "HSE", "HR", "IT", "Procurement", "Planning"]},
        {"list_id": "shift_types", "values": ["Day Shift", "Night Shift", "Rotational", "5/2 Day", "14/14", "28/28"]},
        {"list_id": "work_locations", "values": ["Onshore", "Offshore", "Site", "Office"]},
        {"list_id": "order_statuses", "values": ["MSR", "PR", "PO", "Delivered", "Canceled"]},
        {"list_id": "training_types", "values": ["Company Induction", "HSE Induction", "Site Induction", "Toolbox Talk", "Risk Assessment", "JSA", "Permit to Work", "LOTO", "Working at Height", "Confined Space", "H2S Awareness", "Lifting & Rigging", "Manual Handling", "Chemical Safety"]},
    ]
    
    for list_item in lists_data:
        existing = await db.lists.find_one({"list_id": list_item["list_id"]})
        if not existing:
            await db.lists.insert_one(list_item)

async def seed_role_permissions(db):
    """Seed default role permissions matrix"""
    modules = ["dashboard", "assets", "work_orders", "parts", "tools", "calibration", 
               "training", "employees", "projects", "order_tracking", "pat_tests", 
               "reliability", "reports", "settings", "users", "audit_log"]
    
    default_perms = {
        "Admin": {"read": True, "create": True, "edit": True, "delete": True, "approve": True, "close": True, "export": True},
        "Manager": {"read": True, "create": True, "edit": True, "delete": False, "approve": True, "close": True, "export": True},
        "Supervisor": {"read": True, "create": True, "edit": True, "delete": False, "approve": True, "close": True, "export": True},
        "Planner": {"read": True, "create": True, "edit": True, "delete": False, "approve": False, "close": False, "export": True},
        "Engineer": {"read": True, "create": True, "edit": True, "delete": False, "approve": False, "close": False, "export": True},
        "Technician": {"read": True, "create": False, "edit": True, "delete": False, "approve": False, "close": False, "export": False},
        "HR": {"read": True, "create": True, "edit": True, "delete": False, "approve": False, "close": False, "export": True},
        "Viewer": {"read": True, "create": False, "edit": False, "delete": False, "approve": False, "close": False, "export": False},
    }
    
    for role, perms in default_perms.items():
        for module in modules:
            existing = await db.role_permissions.find_one({"role": role, "module": module})
            if not existing:
                await db.role_permissions.insert_one({
                    "role": role,
                    "module": module,
                    "permissions": perms,
                    "created_at": datetime.now(timezone.utc).isoformat()
                })
