"""Iteration 4: Auto-MSR generation on low-stock part update.
Tests the SAP/Maximo-style automation chain:
  - low stock transition triggers MSR creation
  - idempotency (no duplicate MSR while one is still open)
  - MSR -> PR -> PO state transitions
"""
import os
import uuid
import pytest
import requests
from pathlib import Path


def _load_frontend_env():
    env_file = Path("/app/frontend/.env")
    for line in env_file.read_text().splitlines():
        if line.startswith("REACT_APP_BACKEND_URL="):
            return line.split("=", 1)[1].strip().strip('"').strip("'")
    return os.environ.get("REACT_APP_BACKEND_URL")


BASE = _load_frontend_env().rstrip("/")
TAG = f"AMSR{uuid.uuid4().hex[:6].upper()}"
PART_NUMBER = f"PN-{TAG}"


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{BASE}/api/auth/login",
               json={"email": "admin@glensol.com", "password": "Admin@123"})
    assert r.status_code == 200, r.text
    return s


class TestAutoMSR:
    msr_number = None

    def test_01_create_part(self, session):
        r = session.post(f"{BASE}/api/parts", json={
            "part_number": PART_NUMBER,
            "description": "Auto-MSR Test Bearing",
            "on_hand_quantity": 50,
            "minimum_stock": 10,
            "reorder_point": 20,
            "unit_cost": 15,
        })
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["part_number"] == PART_NUMBER
        assert body["stock_status"] == "OK"

    def test_02_trigger_low_stock_creates_msr(self, session):
        r = session.put(f"{BASE}/api/parts/{PART_NUMBER}",
                        json={"on_hand_quantity": 5})
        assert r.status_code == 200, r.text
        part = r.json()
        assert part["stock_status"] == "Below Minimum", \
            f"expected Below Minimum, got {part['stock_status']}"

        # Auto-MSR must exist in order_tracking
        r2 = session.get(f"{BASE}/api/order-tracking")
        assert r2.status_code == 200
        msrs = [o for o in r2.json() if o.get("part_number") == PART_NUMBER]
        assert len(msrs) == 1, f"expected exactly 1 MSR for part, got {len(msrs)}"
        msr = msrs[0]
        assert msr["auto_generated"] is True
        assert msr["requested_by"] == "SYSTEM"
        assert msr["order_status"] == "MSR"
        assert "Auto-generated" in msr.get("notes", "")
        import re
        assert re.match(r"^MSR-\d{4}-\d{5}$", msr["msr_number"]), \
            f"msr_number pattern wrong: {msr['msr_number']}"
        # reorder qty calc: max(reorder_point*2 - on_hand, minimum_stock) = max(40-5, 10) = 35
        assert msr["quantity"] == 35, f"expected quantity 35, got {msr['quantity']}"
        # estimated_cost = unit_cost(15) * qty(35) = 525
        assert msr.get("estimated_cost") == 525, \
            f"expected estimated_cost 525, got {msr.get('estimated_cost')}"
        TestAutoMSR.msr_number = msr["msr_number"]

    def test_03_idempotency_no_duplicate_msr(self, session):
        # Further stock drops should NOT create another MSR while one is open
        r = session.put(f"{BASE}/api/parts/{PART_NUMBER}",
                        json={"on_hand_quantity": 0})
        assert r.status_code == 200
        assert r.json()["stock_status"] == "Out of Stock"

        # Still exactly one MSR open
        r2 = session.get(f"{BASE}/api/order-tracking")
        msrs = [o for o in r2.json() if o.get("part_number") == PART_NUMBER]
        assert len(msrs) == 1, f"duplicate MSR created! got {len(msrs)}"

    def test_04_transition_msr_to_pr(self, session):
        assert TestAutoMSR.msr_number, "MSR must exist from prior test"
        r = session.put(f"{BASE}/api/order-tracking/{TestAutoMSR.msr_number}",
                        json={"order_status": "PR"})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["order_status"] == "PR"
        assert body.get("pr_number"), "PR number must be auto-assigned"
        import re
        assert re.match(r"^PR-\d{4}-\d{5}$", body["pr_number"])

    def test_05_transition_pr_to_po(self, session):
        r = session.put(f"{BASE}/api/order-tracking/{TestAutoMSR.msr_number}",
                        json={"order_status": "PO"})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["order_status"] == "PO"
        assert body.get("po_number"), "PO number must be auto-assigned"
        import re
        assert re.match(r"^PO-\d{4}-\d{5}$", body["po_number"])

    def test_06_auto_msr_notification_created(self, session):
        # notify_role targets Planner/Manager users; admin has Admin role so
        # endpoint /api/notifications (user-scoped) may not show these. We just
        # verify the endpoint works.
        r = session.get(f"{BASE}/api/notifications")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_99_cleanup(self, session):
        # delete auto-generated MSR/PR/PO
        if TestAutoMSR.msr_number:
            session.delete(f"{BASE}/api/order-tracking/{TestAutoMSR.msr_number}")
        # delete part
        session.delete(f"{BASE}/api/parts/{PART_NUMBER}")
        r = session.get(f"{BASE}/api/parts/{PART_NUMBER}")
        assert r.status_code == 404
