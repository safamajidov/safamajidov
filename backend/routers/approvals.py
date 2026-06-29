"""Multi-level approval workflow router"""
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, timezone
from utils.auth_utils import get_current_user
from utils.audit import log_audit
from utils.notifications import create_notification

router = APIRouter()

class ApprovalRequest(BaseModel):
    resource_type: str  # work_order, msr, etc.
    resource_id: str
    approvers: List[str]  # list of user emails who must approve
    notes: Optional[str] = None

class ApprovalAction(BaseModel):
    decision: str  # "approve" or "reject"
    comments: Optional[str] = None


@router.post("/request")
async def request_approval(request: Request, data: ApprovalRequest):
    """Submit a resource for multi-level approval"""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    if not data.approvers:
        raise HTTPException(status_code=400, detail="At least one approver required")
    
    # Check for existing pending approval
    existing = await db.approvals.find_one({
        "resource_type": data.resource_type,
        "resource_id": data.resource_id,
        "status": "Pending"
    })
    if existing:
        raise HTTPException(status_code=400, detail="Approval already pending for this resource")
    
    approval_doc = {
        "resource_type": data.resource_type,
        "resource_id": data.resource_id,
        "requested_by": user["email"],
        "approvers": data.approvers,
        "approvals": [],  # list of {approver, decision, timestamp, comments}
        "status": "Pending",
        "notes": data.notes,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    result = await db.approvals.insert_one(approval_doc)
    approval_doc["approval_id"] = str(result.inserted_id)
    approval_doc.pop("_id", None)
    
    # Update WO status if applicable
    if data.resource_type == "work_order":
        await db.work_orders.update_one(
            {"work_order_no": data.resource_id},
            {"$set": {"wo_status": "Pending Approval", "approval_id": str(result.inserted_id)}}
        )
    
    # Notify all approvers
    for approver_email in data.approvers:
        await create_notification(
            db, approver_email,
            "Approval Required",
            f"{data.resource_type.replace('_', ' ').title()} {data.resource_id} requires your approval",
            n_type="approval",
            severity="warning",
            reference_id=data.resource_id,
            link="/work-orders" if data.resource_type == "work_order" else "/"
        )
    
    await log_audit(db, user["email"], "REQUEST_APPROVAL", data.resource_type, data.resource_id, {"approvers": data.approvers})
    return approval_doc


@router.get("/pending")
async def my_pending_approvals(request: Request):
    """Get approvals waiting for the current user"""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    pending = await db.approvals.find({
        "status": "Pending",
        "approvers": user["email"]
    }, {"_id": 0}).sort("created_at", -1).to_list(100)
    
    # Filter out those already actioned by this user
    result = []
    for a in pending:
        already_acted = any(act.get("approver") == user["email"] for act in a.get("approvals", []))
        if not already_acted:
            result.append(a)
    
    return result


@router.get("/{approval_id}")
async def get_approval(request: Request, approval_id: str):
    db = request.app.mongodb
    await get_current_user(request, db)
    
    from bson import ObjectId
    try:
        approval = await db.approvals.find_one({"_id": ObjectId(approval_id)}, {"_id": 0})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid approval ID")
    
    if not approval:
        raise HTTPException(status_code=404, detail="Approval not found")
    return approval


@router.post("/{approval_id}/action")
async def take_action(request: Request, approval_id: str, data: ApprovalAction):
    """Approve or reject (current user must be in approvers list)"""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    from bson import ObjectId
    try:
        oid = ObjectId(approval_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid approval ID")
    
    approval = await db.approvals.find_one({"_id": oid})
    if not approval:
        raise HTTPException(status_code=404, detail="Approval not found")
    
    if user["email"] not in approval["approvers"]:
        raise HTTPException(status_code=403, detail="You are not an approver for this request")
    
    if approval["status"] != "Pending":
        raise HTTPException(status_code=400, detail=f"Approval already {approval['status']}")
    
    # Check if user already acted
    if any(a.get("approver") == user["email"] for a in approval.get("approvals", [])):
        raise HTTPException(status_code=400, detail="You have already submitted your decision")
    
    decision = data.decision.lower()
    if decision not in ("approve", "reject"):
        raise HTTPException(status_code=400, detail="decision must be 'approve' or 'reject'")
    
    action_entry = {
        "approver": user["email"],
        "decision": decision,
        "comments": data.comments,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }
    
    # Append decision
    await db.approvals.update_one({"_id": oid}, {"$push": {"approvals": action_entry}})
    
    # Reload and determine overall status
    approval = await db.approvals.find_one({"_id": oid})
    
    new_status = "Pending"
    if any(a["decision"] == "reject" for a in approval["approvals"]):
        new_status = "Rejected"
    elif len(approval["approvals"]) == len(approval["approvers"]) and \
         all(a["decision"] == "approve" for a in approval["approvals"]):
        new_status = "Approved"
    
    if new_status != "Pending":
        await db.approvals.update_one({"_id": oid}, {"$set": {
            "status": new_status,
            "completed_at": datetime.now(timezone.utc).isoformat()
        }})
        
        # Update Work Order accordingly
        if approval["resource_type"] == "work_order":
            if new_status == "Approved":
                await db.work_orders.update_one(
                    {"work_order_no": approval["resource_id"]},
                    {"$set": {"wo_status": "Closed", "closed_at": datetime.now(timezone.utc).isoformat(),
                              "closed_by": ",".join(approval["approvers"])}}
                )
            elif new_status == "Rejected":
                await db.work_orders.update_one(
                    {"work_order_no": approval["resource_id"]},
                    {"$set": {"wo_status": "In Progress"}}
                )
        
        # Notify requester
        await create_notification(
            db, approval["requested_by"],
            f"Approval {new_status}",
            f"Your approval request for {approval['resource_type']} {approval['resource_id']} has been {new_status.lower()}",
            n_type="approval_result",
            severity="info" if new_status == "Approved" else "danger",
            reference_id=approval["resource_id"]
        )
    
    await log_audit(db, user["email"], "APPROVAL_ACTION", approval["resource_type"], approval["resource_id"], action_entry)
    
    return {"message": f"Decision recorded: {decision}", "approval_status": new_status}


@router.post("/action-by-resource")
async def action_by_resource(request: Request, body: dict):
    """Approve/reject by resource_type + resource_id (simpler for frontend)"""
    db = request.app.mongodb
    user = await get_current_user(request, db)
    
    resource_type = body.get("resource_type")
    resource_id = body.get("resource_id")
    decision = body.get("decision", "").lower()
    comments = body.get("comments")
    
    if not resource_type or not resource_id:
        raise HTTPException(status_code=400, detail="resource_type and resource_id required")
    if decision not in ("approve", "reject"):
        raise HTTPException(status_code=400, detail="decision must be 'approve' or 'reject'")
    
    approval = await db.approvals.find_one({
        "resource_type": resource_type,
        "resource_id": resource_id,
        "status": "Pending"
    })
    if not approval:
        raise HTTPException(status_code=404, detail="No pending approval found")
    
    if user["email"] not in approval["approvers"]:
        raise HTTPException(status_code=403, detail="You are not an approver for this request")
    
    if any(a.get("approver") == user["email"] for a in approval.get("approvals", [])):
        raise HTTPException(status_code=400, detail="You have already submitted your decision")
    
    action_entry = {
        "approver": user["email"],
        "decision": decision,
        "comments": comments,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }
    await db.approvals.update_one({"_id": approval["_id"]}, {"$push": {"approvals": action_entry}})
    
    # Reload and finalize
    approval = await db.approvals.find_one({"_id": approval["_id"]})
    new_status = "Pending"
    if any(a["decision"] == "reject" for a in approval["approvals"]):
        new_status = "Rejected"
    elif len(approval["approvals"]) == len(approval["approvers"]) and \
         all(a["decision"] == "approve" for a in approval["approvals"]):
        new_status = "Approved"
    
    if new_status != "Pending":
        await db.approvals.update_one({"_id": approval["_id"]}, {"$set": {
            "status": new_status,
            "completed_at": datetime.now(timezone.utc).isoformat()
        }})
        if resource_type == "work_order":
            if new_status == "Approved":
                await db.work_orders.update_one(
                    {"work_order_no": resource_id},
                    {"$set": {"wo_status": "Closed", "closed_at": datetime.now(timezone.utc).isoformat(),
                              "closed_by": ",".join(approval["approvers"])}}
                )
            elif new_status == "Rejected":
                await db.work_orders.update_one(
                    {"work_order_no": resource_id},
                    {"$set": {"wo_status": "In Progress"}}
                )
        await create_notification(
            db, approval["requested_by"],
            f"Approval {new_status}",
            f"Your approval request for {resource_type} {resource_id} has been {new_status.lower()}",
            n_type="approval_result",
            severity="info" if new_status == "Approved" else "danger",
            reference_id=resource_id
        )
    
    await log_audit(db, user["email"], "APPROVAL_ACTION", resource_type, resource_id, action_entry)
    return {"message": f"Decision recorded: {decision}", "approval_status": new_status}


@router.get("/by-resource/{resource_type}/{resource_id}")
async def get_by_resource(request: Request, resource_type: str, resource_id: str):
    """Get approval history for a specific resource"""
    db = request.app.mongodb
    await get_current_user(request, db)
    
    approvals = await db.approvals.find({
        "resource_type": resource_type,
        "resource_id": resource_id
    }, {"_id": 0}).sort("created_at", -1).to_list(50)
    
    return approvals
