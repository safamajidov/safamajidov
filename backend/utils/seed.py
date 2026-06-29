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
            "created_at": datetime.now(timezone.utc)
        })
        print(f"Admin user created: {admin_email}")
    elif not verify_password(admin_password, existing["password_hash"]):
        await db.users.update_one(
            {"email": admin_email},
            {"$set": {"password_hash": hash_password(admin_password)}}
        )
        print(f"Admin password updated: {admin_email}")
    
    # Write test credentials
    with open("/app/memory/test_credentials.md", "w") as f:
        f.write("# Test Credentials\n\n")
        f.write("## Admin Account\n")
        f.write(f"- Email: {admin_email}\n")
        f.write(f"- Password: {admin_password}\n")
        f.write(f"- Role: Admin\n\n")
        f.write("## API Endpoints\n")
        f.write("- POST /api/auth/register\n")
        f.write("- POST /api/auth/login\n")
        f.write("- POST /api/auth/logout\n")
        f.write("- GET /api/auth/me\n")
        f.write("- POST /api/auth/refresh\n")
        f.write("- POST /api/auth/forgot-password\n")
        f.write("- POST /api/auth/reset-password\n")

async def seed_lists(db):
    """Seed system lists/dropdowns"""
    lists_data = [
        {"list_id": "maintenance_types", "values": ["Preventive", "Predictive", "Corrective"]},
        {"list_id": "work_types", "values": ["Inspection", "Test", "Calibration", "Lubrication", "Repair", "Maintenance", "Replacement", "Greasing", "Cleaning"]},
        {"list_id": "priorities", "values": ["Critical", "High", "Medium", "Low"]},
        {"list_id": "wo_statuses", "values": ["Open", "In Progress", "Completed", "Closed", "Canceled", "On Hold"]},
        {"list_id": "frequencies", "values": ["Daily", "Weekly", "Monthly", "Quarterly", "Semi-Annual", "Annual", "2 Years", "3 Years"]},
        {"list_id": "criticalities", "values": ["Critical", "High", "Medium", "Low"]},
        {"list_id": "asset_statuses", "values": ["Active", "Inactive", "Under Maintenance", "Retired"]},
        {"list_id": "disciplines", "values": ["Electrical", "Mechanical", "Instrumentation", "Control", "Civil", "HVAC"]},
        {"list_id": "roles", "values": ["Admin", "Manager", "Supervisor", "Planner", "Technician", "Engineer", "Viewer"]},
    ]
    
    for list_item in lists_data:
        existing = await db.lists.find_one({"list_id": list_item["list_id"]})
        if not existing:
            await db.lists.insert_one(list_item)
