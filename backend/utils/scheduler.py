"""Background scheduler jobs for CMMS automation"""
from datetime import datetime, timezone, timedelta
import logging

logger = logging.getLogger(__name__)

# Lazy import to avoid circular import (chat → ws manager → ... )
async def _chat(db, to_user, body, related_type=None, related_id=None):
    if not to_user:
        return
    try:
        from routers.chat import system_message
        await system_message(db, to_user, body, related_type, related_id)
    except Exception as e:
        logger.debug(f"Chat system_message failed: {e}")

FREQUENCY_DAYS = {
    "Daily": 1, "Weekly": 7, "Monthly": 30, "2 Months": 60,
    "Quarterly": 90, "Semi-Annual": 180, "Annual": 365,
    "2 Years": 730, "3 Years": 1095
}

async def run_pm_auto_generation(db):
    """Daily PM/PdM auto-generation - creates next work order for Preventive/Predictive maintenance"""
    try:
        now = datetime.now(timezone.utc)
        warning_window = now + timedelta(days=7)
        
        # Find closed PM/PdM WOs that need next cycle
        recently_closed = await db.work_orders.find({
            "maintenance_type": {"$in": ["Preventive", "Predictive"]},
            "wo_status": "Closed",
            "frequency": {"$exists": True, "$ne": None}
        }).to_list(1000)
        
        for wo in recently_closed:
            # Check if next WO already exists
            next_exists = await db.work_orders.find_one({
                "asset_id": wo["asset_id"],
                "work_title": wo["work_title"],
                "wo_status": {"$in": ["Open", "In Progress"]}
            })
            
            if next_exists:
                continue
            
            # Calculate next target date
            freq = wo.get("frequency", "Monthly")
            days = FREQUENCY_DAYS.get(freq, 30)
            
            completion = wo.get("work_completion_date")
            if completion:
                try:
                    base = datetime.fromisoformat(completion.replace("Z", "+00:00"))
                except Exception:
                    base = now
            else:
                base = now
            
            next_date = base + timedelta(days=days)
            
            if next_date <= warning_window:
                # Generate next WO
                prefix = "PRM" if wo["maintenance_type"] == "Preventive" else "PRD"
                last_wo = await db.work_orders.find_one(
                    {"work_order_no": {"$regex": f"^{prefix}"}},
                    sort=[("work_order_no", -1)]
                )
                new_num = int(last_wo["work_order_no"].split("-")[1]) + 1 if last_wo else 1
                new_wo_no = f"{prefix}-{new_num:06d}"
                
                new_wo = {
                    "work_order_no": new_wo_no,
                    "work_title": wo["work_title"],
                    "maintenance_type": wo["maintenance_type"],
                    "work_type": wo.get("work_type", "Maintenance"),
                    "priority": wo.get("priority", "Medium"),
                    "wo_status": "Open",
                    "asset_id": wo["asset_id"],
                    "asset_description": wo.get("asset_description"),
                    "location": wo.get("location"),
                    "manufacturer": wo.get("manufacturer"),
                    "model": wo.get("model"),
                    "serial_number": wo.get("serial_number"),
                    "frequency": freq,
                    "target_date": next_date.isoformat(),
                    "assigned_to": wo.get("assigned_to"),
                    "requested_by": "SYSTEM",
                    "generated_from_wo_no": wo["work_order_no"],
                    "auto_generated": True,
                    "created_at": now.isoformat(),
                    "updated_at": now.isoformat()
                }
                
                await db.work_orders.insert_one(new_wo)
                logger.info(f"Auto-generated WO: {new_wo_no}")
        
    except Exception as e:
        logger.error(f"PM auto-generation error: {e}")


async def run_daily_alerts(db):
    """Daily alerts: low stock, calibration due, training expiry, PAT test due"""
    try:
        now = datetime.now(timezone.utc)
        
        # Low stock alerts
        low_stock = await db.parts.find({
            "$expr": {"$lte": ["$on_hand_quantity", "$reorder_point"]}
        }).to_list(100)
        
        for part in low_stock:
            existing = await db.notifications.find_one({
                "type": "low_stock",
                "reference_id": part["part_number"],
                "read": False,
                "created_at": {"$gte": (now - timedelta(days=1)).isoformat()}
            })
            if not existing:
                await db.notifications.insert_one({
                    "user_email": "admin@glensol.com",
                    "title": "Low Stock Alert",
                    "message": f"Part {part['part_number']} ({part.get('description', '')}) is at {part['on_hand_quantity']} units (below reorder point)",
                    "type": "low_stock",
                    "reference_id": part["part_number"],
                    "severity": "warning",
                    "read": False,
                    "created_at": now.isoformat()
                })
        
        # Update PAT test statuses
        pat_tests = await db.pat_tests.find({}).to_list(1000)
        for test in pat_tests:
            if test.get("re_test_due_date"):
                try:
                    due = datetime.fromisoformat(test["re_test_due_date"].replace("Z", "+00:00"))
                    if due < now:
                        new_status = "OVERDUE"
                    elif (due - now).days <= 30:
                        new_status = "DUE SOON"
                    else:
                        new_status = "OK"
                    
                    if test.get("status") != new_status:
                        await db.pat_tests.update_one(
                            {"_id": test["_id"]},
                            {"$set": {"status": new_status}}
                        )
                        
                        if new_status in ["OVERDUE", "DUE SOON"]:
                            await db.notifications.insert_one({
                                "user_email": "admin@glensol.com",
                                "title": f"PAT Test {new_status}",
                                "message": f"Equipment {test.get('equipment_name')} re-test is {new_status.lower()}",
                                "type": "pat_test",
                                "reference_id": test.get("equipment_id"),
                                "severity": "danger" if new_status == "OVERDUE" else "warning",
                                "read": False,
                                "created_at": now.isoformat()
                            })
                            # Chat to assigned owner / test_engineer if set
                            owner = test.get("owner") or test.get("test_engineer")
                            if owner and "@" in owner:
                                await _chat(db, owner,
                                            f"⚠️ PAT Test {new_status}: {test.get('equipment_name')} ({test.get('equipment_id')}). Due: {test.get('re_test_due_date', '-')[:10]}",
                                            "pat_test", test.get("equipment_id"))
                except Exception:
                    pass
        
        # Training expiry alerts
        training = await db.training_plans.find({}).to_list(1000)
        for tr in training:
            if tr.get("expiry_date"):
                try:
                    expiry = datetime.fromisoformat(tr["expiry_date"].replace("Z", "+00:00"))
                    if expiry < now:
                        new_status = "Expired"
                    elif (expiry - now).days <= 30:
                        new_status = "Expiring Soon"
                    else:
                        new_status = "Active"
                    
                    if tr.get("status") != new_status:
                        await db.training_plans.update_one(
                            {"_id": tr["_id"]},
                            {"$set": {"status": new_status}}
                        )
                        # Notify employee directly
                        if new_status in ("Expired", "Expiring Soon"):
                            await _chat(db, tr.get("employee_email"),
                                        f"📚 Training {new_status}: {tr.get('training_name')}. Expiry: {tr.get('expiry_date', '-')[:10]}",
                                        "training", tr.get("certificate_number") or tr.get("employee_email"))
                except Exception:
                    pass

        # Tools / calibration expiry alerts
        tools = await db.tools.find({}).to_list(1000)
        for tool in tools:
            nxt = tool.get("next_calibration_date")
            if not nxt:
                continue
            try:
                due = datetime.fromisoformat(nxt.replace("Z", "+00:00"))
                if due < now:
                    new_status = "OVERDUE"
                elif (due - now).days <= 30:
                    new_status = "DUE SOON"
                else:
                    new_status = "OK"
                if tool.get("calibration_status") != new_status:
                    await db.tools.update_one(
                        {"_id": tool["_id"]},
                        {"$set": {"calibration_status": new_status}}
                    )
                    if new_status in ("OVERDUE", "DUE SOON"):
                        owner = tool.get("responsible_person") or tool.get("handover_to")
                        if owner and "@" in owner:
                            await _chat(db, owner,
                                        f"🔧 Tool Calibration {new_status}: {tool.get('tool_name')} ({tool.get('tool_id')}). Next: {nxt[:10]}",
                                        "tool", tool.get("tool_id"))
            except Exception:
                pass

        logger.info("Daily alerts processed")
    except Exception as e:
        logger.error(f"Daily alerts error: {e}")
