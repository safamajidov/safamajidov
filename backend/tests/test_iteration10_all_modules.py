"""Iteration 10: Comprehensive CRUD + templates test for all 10 modules post HARD-RESET.

Modules: projects, employees, assets, work-orders, parts, order-tracking,
         pat-tests, tools, training, reliability (read-only)
"""
import os
import io
import requests
import pytest
import openpyxl
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "http://localhost:8001").rstrip("/")
ADMIN_EMAIL = "admin@glensol.com"
ADMIN_PASSWORD = "Admin@123"


@pytest.fixture(scope="session")
def session():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login",
               json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"Login failed: {r.status_code} {r.text}"
    body = r.json()
    if "access_token" in body:
        s.headers.update({"Authorization": f"Bearer {body['access_token']}"})
    return s


# ---------------- Templates / Exports ----------------
# Reliability is read-only and has its own CSV export in the UI;
# no /api/reports/reliability/* endpoint required.
RESOURCES_TEMPLATES = [
    "projects", "employees", "assets", "work-orders", "parts",
    "order-tracking", "pat-tests", "tools", "training",
]


@pytest.mark.parametrize("res", RESOURCES_TEMPLATES)
def test_template_xlsx_download(session, res):
    r = session.get(f"{BASE_URL}/api/reports/{res}/template.xlsx")
    assert r.status_code == 200, f"{res} template returned {r.status_code}: {r.text[:200]}"
    assert "spreadsheet" in r.headers.get("content-type", "").lower() or \
           "octet-stream" in r.headers.get("content-type", "").lower()
    # Parse xlsx to verify it's valid
    wb = openpyxl.load_workbook(io.BytesIO(r.content))
    ws = wb.active
    headers = [c.value for c in ws[1] if c.value]
    assert len(headers) > 0, f"{res} template has no headers"


@pytest.mark.parametrize("res", RESOURCES_TEMPLATES)
def test_export_xlsx(session, res):
    r = session.get(f"{BASE_URL}/api/reports/{res}/xlsx")
    assert r.status_code == 200, f"{res} export returned {r.status_code}"
    openpyxl.load_workbook(io.BytesIO(r.content))


# ---------------- List endpoints (GET) ----------------
LIST_RESOURCES = [
    ("projects", None), ("employees", None), ("assets", None),
    ("work-orders", None), ("parts", None), ("order-tracking", None),
    ("pat-tests", None), ("tools", None), ("training", None),
    ("reliability", None),
]


@pytest.mark.parametrize("res,_", LIST_RESOURCES)
def test_list_paged(session, res, _):
    r = session.get(f"{BASE_URL}/api/{res}?paged=1&skip=0&limit=10")
    assert r.status_code == 200, f"{res} GET failed: {r.status_code} {r.text[:200]}"
    data = r.json()
    if isinstance(data, dict):
        assert "items" in data
        assert "total" in data


# ---------------- CRUD: Projects ----------------
class TestProjects:
    PID = "WBS-TEST-001"

    def test_create(self, session):
        # Cleanup if leftover
        session.delete(f"{BASE_URL}/api/projects/{self.PID}")
        r = session.post(f"{BASE_URL}/api/projects", json={
            "project_wbs": self.PID,
            "project_name": "QA Test Project",
            "client": "ACME",
            "project_status": "Active",
        })
        assert r.status_code in (200, 201), r.text
        body = r.json()
        assert body.get("project_wbs") == self.PID

    def test_update(self, session):
        r = session.put(f"{BASE_URL}/api/projects/{self.PID}",
                        json={"project_status": "On Hold"})
        assert r.status_code == 200, r.text

    def test_delete(self, session):
        r = session.delete(f"{BASE_URL}/api/projects/{self.PID}")
        assert r.status_code in (200, 204), r.text


# ---------------- CRUD: Employees ----------------
class TestEmployees:
    EID = "EMP-T-001"

    def test_create(self, session):
        session.delete(f"{BASE_URL}/api/employees/{self.EID}")
        r = session.post(f"{BASE_URL}/api/employees", json={
            "employee_id": self.EID,
            "first_name": "John",
            "last_name": "Doe",
            "full_name": "John Doe",
            "email": "john@test.com",
        })
        assert r.status_code in (200, 201), r.text

    def test_delete(self, session):
        r = session.delete(f"{BASE_URL}/api/employees/{self.EID}")
        assert r.status_code in (200, 204), r.text


# ---------------- CRUD: Assets ----------------
class TestAssets:
    AID = "AST-T-001"

    def test_create(self, session):
        session.delete(f"{BASE_URL}/api/assets/{self.AID}")
        r = session.post(f"{BASE_URL}/api/assets", json={
            "asset_id": self.AID,
            "description": "Pump Test",
            "category": "Mechanical",
            "criticality": "High",
            "status": "Operational",
        })
        assert r.status_code in (200, 201), r.text

    def test_delete(self, session):
        r = session.delete(f"{BASE_URL}/api/assets/{self.AID}")
        assert r.status_code in (200, 204), r.text


# ---------------- CRUD: Work Orders ----------------
class TestWorkOrders:
    created_id = None

    def test_create(self, session):
        r = session.post(f"{BASE_URL}/api/work-orders", json={
            "work_title": "QA WO",
            "maintenance_type": "Preventive",
            "work_type": "Routine",
            "priority": "Medium",
            "status": "Open",
            "asset_ids": ["PUMP-001"],  # UI's beforeSave wraps parent_asset_id into asset_ids
        })
        assert r.status_code in (200, 201), r.text
        body = r.json()
        TestWorkOrders.created_id = body.get("work_order_no") or body.get("wo_id") or body.get("id")
        assert TestWorkOrders.created_id, f"No WO id returned: {body}"

    def test_delete(self, session):
        if TestWorkOrders.created_id:
            session.delete(f"{BASE_URL}/api/work-orders/{TestWorkOrders.created_id}")


# ---------------- CRUD: Parts ----------------
class TestParts:
    PID = "PRT-T-001"

    def test_create(self, session):
        session.delete(f"{BASE_URL}/api/parts/{self.PID}")
        r = session.post(f"{BASE_URL}/api/parts", json={
            "part_number": self.PID,
            "description": "Test Part",
        })
        assert r.status_code in (200, 201), r.text

    def test_delete(self, session):
        r = session.delete(f"{BASE_URL}/api/parts/{self.PID}")
        assert r.status_code in (200, 204)


# ---------------- CRUD: Order Tracking ----------------
class TestOrderTracking:
    created_id = None

    def test_create(self, session):
        r = session.post(f"{BASE_URL}/api/order-tracking", json={
            "msr_title": "Test MSR",
            "order_status": "MSR",
            "quantity": 1,  # UI sets default=1
        })
        assert r.status_code in (200, 201), r.text
        body = r.json()
        TestOrderTracking.created_id = (
            body.get("msr_number") or body.get("id") or body.get("_id")
        )

    def test_delete(self, session):
        if TestOrderTracking.created_id:
            session.delete(f"{BASE_URL}/api/order-tracking/{TestOrderTracking.created_id}")


# ---------------- CRUD: PAT Tests ----------------
class TestPAT:
    EID = "EQ-T-001"

    def test_create(self, session):
        session.delete(f"{BASE_URL}/api/pat-tests/{self.EID}")
        r = session.post(f"{BASE_URL}/api/pat-tests", json={
            "equipment_id": self.EID,
            "equipment_name": "Drill",
            "test_date": "2026-01-15",
            "re_test_interval_months": 6,
            "re_test_due_date": "2026-07-15",
        })
        assert r.status_code in (200, 201), r.text

    def test_delete(self, session):
        session.delete(f"{BASE_URL}/api/pat-tests/{self.EID}")


# ---------------- CRUD: Tools ----------------
class TestTools:
    TID = "TL-T-001"

    def test_create(self, session):
        session.delete(f"{BASE_URL}/api/tools/{self.TID}")
        r = session.post(f"{BASE_URL}/api/tools", json={
            "tool_id": self.TID,
            "tool_name": "Torque Wrench",
            "calibration_required": True,
            "last_calibration_date": "2026-01-01",
            "calibration_interval_months": 12,
            "next_calibration_date": "2027-01-01",
        })
        assert r.status_code in (200, 201), r.text

    def test_delete(self, session):
        session.delete(f"{BASE_URL}/api/tools/{self.TID}")


# ---------------- Training ----------------
class TestTraining:
    cert = "CERT-T-001"

    def test_create(self, session):
        session.delete(f"{BASE_URL}/api/training/{self.cert}")
        # Backend requires employee_email + training_date
        r = session.post(f"{BASE_URL}/api/training", json={
            "certificate_number": self.cert,
            "training_name": "Safety Induction",
            "employee_email": "john@test.com",
            "training_date": "2026-01-10",
            "full_name": "John Doe",
            "job_title": "Engineer",
        })
        assert r.status_code in (200, 201), r.text

    def test_delete(self, session):
        session.delete(f"{BASE_URL}/api/training/{self.cert}")


# ---------------- Reliability READ-only ----------------
class TestReliability:
    def test_get_only(self, session):
        r = session.get(f"{BASE_URL}/api/reliability")
        assert r.status_code == 200, r.text

    def test_no_create(self, session):
        r = session.post(f"{BASE_URL}/api/reliability", json={})
        # Should be 405 (Method Not Allowed) or 404 (no POST defined)
        assert r.status_code in (404, 405, 422), f"Reliability POST should be rejected, got {r.status_code}"
