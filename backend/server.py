from dotenv import load_dotenv
load_dotenv()

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
from contextlib import asynccontextmanager

from routers import auth, assets, work_orders, parts, tools, calibration, training, reliability, dashboard, notifications, reports, lists_router, settings
from utils.seed import seed_admin, seed_lists

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    app.mongodb_client = AsyncIOMotorClient(os.environ.get("MONGO_URL"))
    app.mongodb = app.mongodb_client[os.environ.get("DB_NAME")]
    
    # Create indexes
    await app.mongodb.users.create_index("email", unique=True)
    await app.mongodb.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)
    await app.mongodb.login_attempts.create_index("identifier")
    await app.mongodb.assets.create_index("asset_id", unique=True)
    await app.mongodb.work_orders.create_index("work_order_no", unique=True)
    await app.mongodb.parts.create_index("part_number", unique=True)
    
    # Seed admin and lists
    await seed_admin(app.mongodb)
    await seed_lists(app.mongodb)
    
    yield
    
    # Shutdown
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
