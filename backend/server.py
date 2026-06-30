from dotenv import load_dotenv
load_dotenv()

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from contextlib import asynccontextmanager
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from routers import (
    auth, assets, work_orders, parts, tools, calibration, training,
    reliability, dashboard, notifications, reports, lists_router, settings,
    employees, projects, order_tracking, pat_tests, users, audit_log,
    files, qr_codes, backup, approvals, ws, chat, cross_links, custom_fields,
    lookup, expiry
)
from utils.seed import seed_admin, seed_lists, seed_role_permissions
from utils.scheduler import run_pm_auto_generation, run_daily_alerts
from utils.wo_automation import run_wo_automation_daily
from utils.storage import init_storage

logging.basicConfig(level=logging.INFO)
scheduler = AsyncIOScheduler()

@asynccontextmanager
async def lifespan(app: FastAPI):
    app.mongodb_client = AsyncIOMotorClient(os.environ.get("MONGO_URL"))
    app.mongodb = app.mongodb_client[os.environ.get("DB_NAME")]
    
    # FOUNDATION: 10 collections with foreign-key indexes for relational integrity
    # projects (PK: project_wbs)
    await app.mongodb.projects.create_index("project_wbs", unique=True)
    await app.mongodb.projects.create_index("project_status")
    # employees (PK: employee_id, FK: project_wbs → projects)
    await app.mongodb.employees.create_index("employee_id", unique=True)
    await app.mongodb.employees.create_index("email")
    await app.mongodb.employees.create_index("project_wbs")  # FK
    # assets (composite key: parent_asset_id + asset_sub_type_id)
    await app.mongodb.assets.create_index("asset_id", unique=True)
    await app.mongodb.assets.create_index([("parent_asset_id", 1), ("asset_sub_type_id", 1)])
    await app.mongodb.assets.create_index("parent_asset_id")
    await app.mongodb.assets.create_index("status")
    await app.mongodb.assets.create_index("criticality")
    await app.mongodb.assets.create_index("project_wbs")  # FK → projects
    # work_orders (PK: work_order_no, FK: assets, employees)
    await app.mongodb.work_orders.create_index("work_order_no", unique=True)
    await app.mongodb.work_orders.create_index("asset_ids")  # FK → assets
    await app.mongodb.work_orders.create_index("requested_by")  # FK → employees
    await app.mongodb.work_orders.create_index("assigned_to")   # FK → employees
    await app.mongodb.work_orders.create_index("closed_by")     # FK → employees
    await app.mongodb.work_orders.create_index("wo_status")
    await app.mongodb.work_orders.create_index("priority")
    await app.mongodb.work_orders.create_index("target_date")
    await app.mongodb.work_orders.create_index([("created_at", -1)])
    # parts (PK: part_number, planned PK alias: mmid; FK: parent_asset_id → assets)
    await app.mongodb.parts.create_index("part_number", unique=True)
    await app.mongodb.parts.create_index("mmid")
    await app.mongodb.parts.create_index("parent_asset_id")  # FK → assets
    await app.mongodb.parts.create_index("stock_status")
    # order_tracking (PK: msr_number)
    await app.mongodb.order_tracking.create_index("msr_number")
    await app.mongodb.order_tracking.create_index("part_number")
    await app.mongodb.order_tracking.create_index("order_status")
    # pat_tests (PK: pat_id alias of equipment_id)
    await app.mongodb.pat_tests.create_index("equipment_id")
    await app.mongodb.pat_tests.create_index("pat_id")
    await app.mongodb.pat_tests.create_index("re_test_due_date")
    # tools (PK: tool_id, FK: responsible_person → employees, project → projects)
    await app.mongodb.tools.create_index("tool_id", unique=True)
    await app.mongodb.tools.create_index("responsible_person")  # FK → employees
    await app.mongodb.tools.create_index("project")            # FK → projects
    await app.mongodb.tools.create_index("next_calibration_date")
    # training_plans (row number is _id; FK: employee_id → employees)
    await app.mongodb.training_plans.create_index("employee_id")  # FK → employees
    await app.mongodb.training_plans.create_index("employee_email")
    await app.mongodb.training_plans.create_index("expiry_date")
    # reliability (computed/joined from work_orders + assets; no separate table, but index helpers)
    # Supporting tables
    await app.mongodb.users.create_index("email", unique=True)
    await app.mongodb.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)
    await app.mongodb.login_attempts.create_index("identifier")
    await app.mongodb.projects.create_index("project_status")
    await app.mongodb.projects.create_index("project_status")
    await app.mongodb.audit_log.create_index([("timestamp", -1)])
    await app.mongodb.files.create_index([("resource_type", 1), ("resource_id", 1)])
    await app.mongodb.notifications.create_index([("user_email", 1), ("created_at", -1)])
    await app.mongodb.notifications.create_index([("user_email", 1), ("read", 1)])
    await app.mongodb.approvals.create_index([("resource_type", 1), ("resource_id", 1)])
    await app.mongodb.order_tracking.create_index("msr_number")
    await app.mongodb.order_tracking.create_index("part_number")
    await app.mongodb.order_tracking.create_index("order_status")
    await app.mongodb.pat_tests.create_index("equipment_id")
    await app.mongodb.pat_tests.create_index("re_test_due_date")
    await app.mongodb.tools.create_index("tool_id", unique=True)
    await app.mongodb.tools.create_index("next_calibration_date")
    await app.mongodb.training_plans.create_index("expiry_date")
    await app.mongodb.settings.create_index("key", unique=True)
    await app.mongodb.chat_messages.create_index("thread_id")
    await app.mongodb.chat_messages.create_index([("thread_id", 1), ("created_at", 1)])
    await app.mongodb.chat_messages.create_index("participants")
    await app.mongodb.chat_messages.create_index("broadcast_recipients")
    await app.mongodb.chat_messages.create_index([("from_user", 1), ("read_by", 1)])
    await app.mongodb.chat_messages.create_index([("body", "text")])
    await app.mongodb.custom_fields.create_index([("resource_type", 1), ("field_name", 1)], unique=True)
    await app.mongodb.custom_fields.create_index([("resource_type", 1), ("order", 1)])
    
    await seed_admin(app.mongodb)
    await seed_lists(app.mongodb)
    await seed_role_permissions(app.mongodb)
    
    # Init storage
    try:
        init_storage()
    except Exception as e:
        logging.error(f"Storage init failed: {e}")
    
    # Scheduled jobs
    # - Daily WO automation: release Scheduled→Open (≤30d) + flag overdue + chat alerts
    scheduler.add_job(run_wo_automation_daily, "cron", hour=0, minute=30, args=[app.mongodb])
    # - Legacy PM auto-gen kept disabled in favour of the closure-driven hook; the new
    #   release window job in wo_automation supersedes it.
    scheduler.add_job(run_pm_auto_generation, "cron", hour=1, minute=0, args=[app.mongodb])
    scheduler.add_job(run_daily_alerts, "cron", hour=2, minute=0, args=[app.mongodb])
    scheduler.start()
    
    yield
    
    scheduler.shutdown()
    app.mongodb_client.close()

app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.environ.get("FRONTEND_URL", "http://localhost:3000")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/api/health")
async def health_check():
    return {"status": "ok"}

app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(assets.router, prefix="/api/assets", tags=["assets"])
app.include_router(work_orders.router, prefix="/api/work-orders", tags=["work-orders"])
app.include_router(parts.router, prefix="/api/parts", tags=["parts"])
app.include_router(tools.router, prefix="/api/tools", tags=["tools"])
app.include_router(calibration.router, prefix="/api/calibration", tags=["calibration"])
app.include_router(training.router, prefix="/api/training", tags=["training"])
app.include_router(reliability.router, prefix="/api/reliability", tags=["reliability"])
app.include_router(dashboard.router, prefix="/api/dashboard", tags=["dashboard"])
app.include_router(notifications.router, prefix="/api/notifications", tags=["notifications"])
app.include_router(reports.router, prefix="/api/reports", tags=["reports"])
app.include_router(lists_router.router, prefix="/api/lists", tags=["lists"])
app.include_router(settings.router, prefix="/api/settings", tags=["settings"])
app.include_router(employees.router, prefix="/api/employees", tags=["employees"])
app.include_router(projects.router, prefix="/api/projects", tags=["projects"])
app.include_router(order_tracking.router, prefix="/api/order-tracking", tags=["order-tracking"])
app.include_router(pat_tests.router, prefix="/api/pat-tests", tags=["pat-tests"])
app.include_router(users.router, prefix="/api/users", tags=["users"])
app.include_router(audit_log.router, prefix="/api/audit-log", tags=["audit-log"])
app.include_router(files.router, prefix="/api/files", tags=["files"])
app.include_router(qr_codes.router, prefix="/api/qr", tags=["qr"])
app.include_router(backup.router, prefix="/api/backup", tags=["backup"])
app.include_router(approvals.router, prefix="/api/approvals", tags=["approvals"])
app.include_router(ws.router, prefix="/api/ws", tags=["websocket"])
app.include_router(chat.router, prefix="/api/chat", tags=["chat"])
app.include_router(cross_links.router, prefix="/api/links", tags=["links"])
app.include_router(custom_fields.router, prefix="/api/custom-fields", tags=["custom-fields"])
app.include_router(lookup.router, prefix="/api/lookup", tags=["lookup"])
app.include_router(expiry.router, prefix="/api/expiry", tags=["expiry"])
