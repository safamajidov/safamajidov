"""Comprehensive backend API tests for CMMS app (iteration 2).
Covers: auth, dashboard (stats + charts), CRUD for assets/work-orders/parts/
employees/projects/order-tracking/pat-tests, users + role-permissions,
audit log, reports (csv/xlsx/pdf), reliability, notifications, settings."""
import os
import uuid
import time
import pytest
import requests
from pathlib import Path


def _load_frontend_env():
    env_file = Path("/app/frontend/.env")
    if env_file.exists():
        for line in env_file.read_text().splitlines():
            if line.startswith("REACT_APP_BACKEND_URL="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return os.environ.get("REACT_APP_BACKEND_URL")


_url = _load_frontend_env()
assert _url, "REACT_APP_BACKEND_URL must be set"
BASE = _url.rstrip("/")
ADMIN_EMAIL = "admin@glensol.com"
ADMIN_PASSWORD = "Admin@123"

# tag to mark test-created data so it can be cleaned up later if needed
TAG = f"TEST_{uuid.uuid4().hex[:6]}"


@pytest.fixture(scope="session")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{BASE}/api/auth/login",
               json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"Login failed: {r.status_code} {r.text}"
    body = r.json()
    assert body["email"] == ADMIN_EMAIL
    assert body["role"] == "Admin"
    return s


# ---------------- AUTH ----------------
class TestAuth:
    def test_health(self):
        r = requests.get(f"{BASE}/api/health")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"

    def test_login_bad(self):
        r = requests.post(f"{BASE}/api/auth/login",
                          json={"email": ADMIN_EMAIL, "password": "wrong-x"})
        assert r.status_code in (401, 429)

    def test_me_requires_cookie(self):
        r = requests.get(f"{BASE}/api/auth/me")
        assert r.status_code == 401

    def test_me_with_cookie(self, session):
        r = session.get(f"{BASE}/api/auth/me")
        assert r.status_code == 200
        assert r.json()["email"] == ADMIN_EMAIL


# ---------------- DASHBOARD ----------------
class TestDashboard:
    def test_stats(self, session):
        r = session.get(f"{BASE}/api/dashboard/stats")
        assert r.status_code == 200
        d = r.json()
        for k in ["work_orders", "parts", "assets", "tools", "training",
                  "employees", "pat_tests"]:
            assert k in d, f"missing key {k}"
        assert isinstance(d["work_orders"]["total"], int)

    @pytest.mark.parametrize("path", [
        "/api/dashboard/charts/work-orders-by-type",
        "/api/dashboard/charts/work-orders-by-status",
        "/api/dashboard/charts/work-orders-trend",
        "/api/dashboard/charts/assets-by-criticality",
    ])
    def test_chart_endpoints(self, session, path):
        r = session.get(f"{BASE}{path}")
        assert r.status_code == 200
        assert isinstance(r.json(), list)


# ---------------- CRUD: ASSETS ----------------
class TestAssetCRUD:
    asset_id = f"AST-{TAG}"

    def test_create(self, session):
        payload = {
            "asset_id": self.asset_id,
            "description": "Test Pump",
            "category": "Pump",
            "criticality": "High",
            "status": "Active",
            "location": "Site-A",
        }
        r = session.post(f"{BASE}/api/assets", json=payload)
        assert r.status_code == 200, r.text
        assert r.json()["asset_id"] == self.asset_id

    def test_get(self, session):
        r = session.get(f"{BASE}/api/assets/{self.asset_id}")
        assert r.status_code == 200
        assert r.json()["description"] == "Test Pump"

    def test_list(self, session):
        r = session.get(f"{BASE}/api/assets")
        assert r.status_code == 200
        assert any(a["asset_id"] == self.asset_id for a in r.json())

    def test_hierarchy(self, session):
        r = session.get(f"{BASE}/api/assets/hierarchy")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_update(self, session):
        r = session.put(f"{BASE}/api/assets/{self.asset_id}",
                        json={"description": "Updated Pump"})
        assert r.status_code == 200
        # verify persisted
        r2 = session.get(f"{BASE}/api/assets/{self.asset_id}")
        assert r2.json()["description"] == "Updated Pump"

    def test_zz_delete(self, session):
        r = session.delete(f"{BASE}/api/assets/{self.asset_id}")
        assert r.status_code in (200, 204)
        r2 = session.get(f"{BASE}/api/assets/{self.asset_id}")
        assert r2.status_code == 404


# ---------------- CRUD: WORK ORDERS ----------------
class TestWorkOrderCRUD:
    asset_id = f"AST-WO-{TAG}"
    wo_no = None

    def test_create(self, session):
        # Need an asset first
        session.post(f"{BASE}/api/assets", json={
            "asset_id": self.asset_id, "description": "WO Test Asset",
            "category": "Pump", "criticality": "High", "status": "Active"
        })
        payload = {
            "work_title": "Test WO",
            "maintenance_type": "Corrective",
            "work_type": "Repair",
            "priority": "High",
            "asset_ids": [self.asset_id],
        }
        r = session.post(f"{BASE}/api/work-orders", json=payload)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["work_order_no"].startswith("CRM-")
        TestWorkOrderCRUD.wo_no = body["work_order_no"]

    def test_list_and_filter(self, session):
        r = session.get(f"{BASE}/api/work-orders")
        assert r.status_code == 200
        r2 = session.get(f"{BASE}/api/work-orders", params={"status": "Open"})
        assert r2.status_code == 200

    def test_update_status_to_inprogress(self, session):
        assert self.wo_no
        r = session.put(f"{BASE}/api/work-orders/{self.wo_no}",
                        json={"wo_status": "In Progress"})
        assert r.status_code == 200
        assert r.json()["wo_status"] == "In Progress"

    def test_zz_delete(self, session):
        session.delete(f"{BASE}/api/work-orders/{self.wo_no}")
        session.delete(f"{BASE}/api/assets/{self.asset_id}")


# ---------------- CRUD: PARTS ----------------
class TestPartsCRUD:
    pn = f"PN-{TAG}"

    def test_create(self, session):
        r = session.post(f"{BASE}/api/parts", json={
            "part_number": self.pn, "description": "Test Part",
            "on_hand_quantity": 1, "reorder_point": 5, "unit": "EA",
            "unit_cost": 10.0
        })
        assert r.status_code == 200, r.text

    def test_low_stock(self, session):
        r = session.get(f"{BASE}/api/parts/low-stock")
        assert r.status_code == 200
        assert any(p["part_number"] == self.pn for p in r.json())

    def test_zz_delete(self, session):
        r = session.delete(f"{BASE}/api/parts/{self.pn}")
        assert r.status_code in (200, 204)


# ---------------- CRUD: EMPLOYEES ----------------
class TestEmployees:
    eid = f"EMP-{TAG}"

    def test_create(self, session):
        r = session.post(f"{BASE}/api/employees", json={
            "employee_id": self.eid,
            "first_name": "Test", "last_name": "Emp",
            "email": f"emp_{TAG.lower()}@example.com",
            "job_title": "Tech", "department": "Maintenance"
        })
        assert r.status_code == 200, r.text

    def test_list(self, session):
        r = session.get(f"{BASE}/api/employees")
        assert r.status_code == 200
        assert any(e["employee_id"] == self.eid for e in r.json())

    def test_zz_delete(self, session):
        r = session.delete(f"{BASE}/api/employees/{self.eid}")
        assert r.status_code in (200, 204)


# ---------------- CRUD: PROJECTS ----------------
class TestProjects:
    wbs = f"WBS-{TAG}"

    def test_create(self, session):
        r = session.post(f"{BASE}/api/projects", json={
            "project_wbs": self.wbs, "project_name": "Test Project",
            "project_status": "Active"
        })
        assert r.status_code == 200, r.text

    def test_zz_delete(self, session):
        r = session.delete(f"{BASE}/api/projects/{self.wbs}")
        assert r.status_code in (200, 204)


# ---------------- ORDER TRACKING ----------------
class TestOrderTracking:
    def test_list(self, session):
        r = session.get(f"{BASE}/api/order-tracking")
        assert r.status_code == 200
        assert isinstance(r.json(), list)


# ---------------- PAT TESTS ----------------
class TestPATTests:
    def test_list(self, session):
        r = session.get(f"{BASE}/api/pat-tests")
        assert r.status_code == 200
        assert isinstance(r.json(), list)


# ---------------- USERS + PERMISSIONS ----------------
class TestUsersAndPermissions:
    created_id = None

    def test_list_users(self, session):
        r = session.get(f"{BASE}/api/users")
        assert r.status_code == 200
        users = r.json()
        assert any(u["email"] == ADMIN_EMAIL for u in users)
        # ensure no password_hash leaking and _id is string
        for u in users:
            assert "password_hash" not in u
            assert isinstance(u["_id"], str)

    def test_create_user(self, session):
        email = f"test_{TAG.lower()}@example.com"
        r = session.post(f"{BASE}/api/users", json={
            "email": email, "password": "Passw0rd!",
            "first_name": "T", "last_name": "U", "role": "Technician"
        })
        assert r.status_code == 200, r.text
        TestUsersAndPermissions.created_id = r.json()["_id"]

    def test_permissions_all(self, session):
        r = session.get(f"{BASE}/api/users/permissions/all")
        assert r.status_code == 200
        perms = r.json()
        assert len(perms) > 0
        admin_perms = [p for p in perms if p["role"] == "Admin"]
        assert len(admin_perms) > 0

    def test_update_permission(self, session):
        r = session.put(f"{BASE}/api/users/permissions", json={
            "role": "Viewer", "module": "dashboard",
            "permissions": {"read": True, "create": False, "edit": False,
                            "delete": False, "approve": False, "close": False,
                            "export": False}
        })
        assert r.status_code == 200

    def test_zz_delete_user(self, session):
        if self.created_id:
            r = session.delete(f"{BASE}/api/users/{self.created_id}")
            assert r.status_code == 200


# ---------------- AUDIT LOG ----------------
class TestAuditLog:
    def test_list(self, session):
        r = session.get(f"{BASE}/api/audit-log")
        assert r.status_code == 200
        logs = r.json()
        assert isinstance(logs, list)
        if logs:
            entry = logs[0]
            for k in ["user_email", "action", "resource_type", "timestamp"]:
                assert k in entry

    def test_filter(self, session):
        r = session.get(f"{BASE}/api/audit-log",
                        params={"resource_type": "user"})
        assert r.status_code == 200


# ---------------- REPORTS ----------------
RESOURCES = ["work-orders", "assets", "parts", "employees", "projects",
             "order-tracking", "pat-tests", "training", "tools",
             "calibration", "audit-log"]


class TestReports:
    @pytest.mark.parametrize("res", RESOURCES)
    def test_csv(self, session, res):
        r = session.get(f"{BASE}/api/reports/{res}/csv")
        assert r.status_code == 200, r.text
        assert "text/csv" in r.headers.get("content-type", "")

    @pytest.mark.parametrize("res", RESOURCES)
    def test_xlsx(self, session, res):
        r = session.get(f"{BASE}/api/reports/{res}/xlsx")
        assert r.status_code == 200

    @pytest.mark.parametrize("res", RESOURCES)
    def test_pdf(self, session, res):
        r = session.get(f"{BASE}/api/reports/{res}/pdf")
        assert r.status_code == 200
        assert r.content[:4] == b"%PDF"


# ---------------- RELIABILITY ----------------
class TestReliability:
    def test_metrics(self, session):
        r = session.get(f"{BASE}/api/reliability")
        assert r.status_code == 200
        assert isinstance(r.json(), list)


# ---------------- NOTIFICATIONS ----------------
class TestNotifications:
    def test_list(self, session):
        r = session.get(f"{BASE}/api/notifications")
        assert r.status_code == 200
        assert isinstance(r.json(), list)


# ---------------- LISTS ----------------
class TestLists:
    def test_get_all(self, session):
        r = session.get(f"{BASE}/api/lists")
        assert r.status_code == 200
        lists = r.json()
        ids = [li.get("list_id") for li in lists]
        assert "maintenance_types" in ids
        assert "roles" in ids
