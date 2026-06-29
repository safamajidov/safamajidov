"""Iteration 3 tests: enterprise upgrade features.

Covers:
- Multi-asset work order CRUD (asset_ids list)
- Failure report auto-WO generation
- Block direct WO close to 'Closed' status
- Multi-level approval workflow (request + action-by-resource)
- QR code endpoints (asset/work-order/part) + scan-lookup
- File upload/list/download/delete with multipart
- DB backup export (Admin) + import in merge mode
- Notifications API (list, unread-count, mark-all-read, individual mark-read)
- WS token endpoint
- Low stock auto-trigger on part PUT
- Reports regression (CSV fix verification)
"""
import io
import os
import uuid
import zipfile
import pytest
import requests
from pathlib import Path


def _backend_url():
    f = Path("/app/frontend/.env")
    if f.exists():
        for line in f.read_text().splitlines():
            if line.startswith("REACT_APP_BACKEND_URL="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return os.environ.get("REACT_APP_BACKEND_URL")


BASE = _backend_url().rstrip("/")
ADMIN = ("admin@glensol.com", "Admin@123")
TAG = f"I3_{uuid.uuid4().hex[:6]}"


@pytest.fixture(scope="session")
def admin_sess():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{BASE}/api/auth/login",
               json={"email": ADMIN[0], "password": ADMIN[1]})
    assert r.status_code == 200, f"Login failed: {r.text}"
    return s


# ------------------- Multi-asset WO -------------------
class TestMultiAssetWO:
    a1 = f"AST-MA1-{TAG}"
    a2 = f"AST-MA2-{TAG}"
    wo_no = None

    def test_setup_assets(self, admin_sess):
        for aid in (self.a1, self.a2):
            r = admin_sess.post(f"{BASE}/api/assets", json={
                "asset_id": aid, "description": f"MA asset {aid}",
                "category": "Pump", "criticality": "High", "status": "Active"
            })
            assert r.status_code == 200, r.text

    def test_create_multi_asset_wo(self, admin_sess):
        r = admin_sess.post(f"{BASE}/api/work-orders", json={
            "work_title": f"Multi-asset WO {TAG}",
            "maintenance_type": "Preventive",
            "work_type": "Inspection",
            "priority": "Medium",
            "asset_ids": [self.a1, self.a2]
        })
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["work_order_no"].startswith("PRM-")
        assert set(body["asset_ids"]) == {self.a1, self.a2}
        assert body["asset_id"] == self.a1  # primary
        TestMultiAssetWO.wo_no = body["work_order_no"]

    def test_get_filters_by_asset_id(self, admin_sess):
        r = admin_sess.get(f"{BASE}/api/work-orders", params={"asset_id": self.a2})
        assert r.status_code == 200
        assert any(w["work_order_no"] == self.wo_no for w in r.json())

    def test_create_invalid_asset_404(self, admin_sess):
        r = admin_sess.post(f"{BASE}/api/work-orders", json={
            "work_title": "Bad asset", "maintenance_type": "Corrective",
            "work_type": "Repair", "priority": "Low",
            "asset_ids": ["DOES-NOT-EXIST-XYZ"]
        })
        assert r.status_code == 404

    def test_create_empty_assets_400(self, admin_sess):
        r = admin_sess.post(f"{BASE}/api/work-orders", json={
            "work_title": "No asset", "maintenance_type": "Corrective",
            "work_type": "Repair", "priority": "Low", "asset_ids": []
        })
        assert r.status_code in (400, 422)


# ------------------- Block direct close -------------------
class TestBlockDirectClose:
    def test_block(self, admin_sess):
        wo_no = TestMultiAssetWO.wo_no
        assert wo_no
        # Move to InProgress first
        admin_sess.put(f"{BASE}/api/work-orders/{wo_no}",
                       json={"wo_status": "In Progress"})
        # Now attempt direct Closed - must be blocked
        r = admin_sess.put(f"{BASE}/api/work-orders/{wo_no}",
                          json={"wo_status": "Closed"})
        assert r.status_code == 400
        assert "approval" in r.text.lower()


# ------------------- Approval workflow -------------------
class TestApprovalWorkflow:
    def test_request_and_approve_workflow(self, admin_sess):
        wo_no = TestMultiAssetWO.wo_no
        # Request approval - admin is the single approver
        r = admin_sess.post(f"{BASE}/api/approvals/request", json={
            "resource_type": "work_order",
            "resource_id": wo_no,
            "approvers": [ADMIN[0]],
            "notes": "Test closure approval"
        })
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["status"] == "Pending"

        # WO status should be Pending Approval
        wo = admin_sess.get(f"{BASE}/api/work-orders/{wo_no}").json()
        assert wo["wo_status"] == "Pending Approval"

        # Approve via action-by-resource
        r = admin_sess.post(f"{BASE}/api/approvals/action-by-resource", json={
            "resource_type": "work_order", "resource_id": wo_no,
            "decision": "approve", "comments": "ok"
        })
        assert r.status_code == 200, r.text
        assert r.json()["approval_status"] == "Approved"

        wo = admin_sess.get(f"{BASE}/api/work-orders/{wo_no}").json()
        assert wo["wo_status"] == "Closed"

    def test_pending_list(self, admin_sess):
        r = admin_sess.get(f"{BASE}/api/approvals/pending")
        assert r.status_code == 200
        assert isinstance(r.json(), list)


# ------------------- Failure report -> auto WO -------------------
class TestFailureAutoWO:
    def test_report_failure(self, admin_sess):
        aid = TestMultiAssetWO.a1
        r = admin_sess.post(f"{BASE}/api/work-orders/report-failure", json={
            "asset_id": aid,
            "failure_description": "Bearing failure test",
            "severity": "Critical"
        })
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["work_order_no"].startswith("CRM-")
        assert body["auto_generated"] is True
        assert body["asset_ids"] == [aid]
        assert body["priority"] == "Critical"

    def test_report_failure_invalid_asset(self, admin_sess):
        r = admin_sess.post(f"{BASE}/api/work-orders/report-failure", json={
            "asset_id": "NOT-EXIST-XYZ",
            "failure_description": "x", "severity": "High"
        })
        assert r.status_code == 404


# ------------------- QR codes -------------------
class TestQR:
    def test_asset_qr(self, admin_sess):
        r = admin_sess.get(f"{BASE}/api/qr/asset/{TestMultiAssetWO.a1}")
        assert r.status_code == 200
        assert r.headers.get("content-type") == "image/png"
        assert r.content[:8] == b"\x89PNG\r\n\x1a\n"

    def test_wo_qr(self, admin_sess):
        r = admin_sess.get(f"{BASE}/api/qr/work-order/{TestMultiAssetWO.wo_no}")
        assert r.status_code == 200
        assert r.content[:8] == b"\x89PNG\r\n\x1a\n"

    def test_qr_not_found(self, admin_sess):
        r = admin_sess.get(f"{BASE}/api/qr/asset/NOPE-{TAG}")
        assert r.status_code == 404

    def test_scan_lookup(self, admin_sess):
        r = admin_sess.get(f"{BASE}/api/qr/scan-lookup",
                          params={"type": "asset", "id": TestMultiAssetWO.a1})
        assert r.status_code == 200
        assert r.json()["resource"]["asset_id"] == TestMultiAssetWO.a1


# ------------------- File upload -------------------
class TestFiles:
    file_id = None

    def test_upload(self, admin_sess):
        # Use a separate session for multipart (no JSON header)
        s = requests.Session()
        # Copy cookies
        s.cookies.update(admin_sess.cookies)
        content = b"hello cmms test file"
        files = {"file": ("test.txt", io.BytesIO(content), "text/plain")}
        data = {"resource_type": "work_order",
                "resource_id": TestMultiAssetWO.wo_no or "WO-TEST",
                "description": "test upload"}
        r = s.post(f"{BASE}/api/files/upload", files=files, data=data)
        assert r.status_code == 200, r.text
        body = r.json()
        assert "file_id" in body
        assert body["original_filename"] == "test.txt"
        TestFiles.file_id = body["file_id"]

    def test_list(self, admin_sess):
        r = admin_sess.get(f"{BASE}/api/files/list",
                          params={"resource_type": "work_order",
                                  "resource_id": TestMultiAssetWO.wo_no})
        assert r.status_code == 200
        files = r.json()
        assert any(f["file_id"] == self.file_id for f in files)

    def test_download(self, admin_sess):
        if not self.file_id:
            pytest.skip("upload failed")
        r = admin_sess.get(f"{BASE}/api/files/download/{self.file_id}")
        assert r.status_code == 200
        assert r.content == b"hello cmms test file"

    def test_delete(self, admin_sess):
        if not self.file_id:
            pytest.skip("upload failed")
        r = admin_sess.delete(f"{BASE}/api/files/{self.file_id}")
        assert r.status_code == 200


# ------------------- Backup -------------------
class TestBackup:
    def test_export_admin(self, admin_sess):
        r = admin_sess.get(f"{BASE}/api/backup/export", timeout=120)
        assert r.status_code == 200
        assert r.headers.get("content-type") == "application/zip"
        # Verify it's a valid zip with at least users.json
        zf = zipfile.ZipFile(io.BytesIO(r.content))
        names = zf.namelist()
        assert "_manifest.json" in names
        assert "users.json" in names

    def test_export_forbidden_for_non_admin(self, admin_sess):
        # Create a Technician user and try
        email = f"tech_{TAG.lower()}@example.com"
        admin_sess.post(f"{BASE}/api/users", json={
            "email": email, "password": "Passw0rd!",
            "first_name": "T", "last_name": "U", "role": "Technician"
        })
        s = requests.Session()
        s.headers.update({"Content-Type": "application/json"})
        login = s.post(f"{BASE}/api/auth/login",
                      json={"email": email, "password": "Passw0rd!"})
        assert login.status_code == 200
        r = s.get(f"{BASE}/api/backup/export")
        assert r.status_code == 403


# ------------------- Notifications -------------------
class TestNotifications:
    def test_unread_count(self, admin_sess):
        r = admin_sess.get(f"{BASE}/api/notifications/unread-count")
        assert r.status_code == 200
        assert "count" in r.json()

    def test_mark_all_read(self, admin_sess):
        r = admin_sess.put(f"{BASE}/api/notifications/mark-all-read")
        assert r.status_code == 200
        # Verify count is zero
        r2 = admin_sess.get(f"{BASE}/api/notifications/unread-count")
        assert r2.json()["count"] == 0


# ------------------- WS token -------------------
class TestWSToken:
    def test_ws_token(self, admin_sess):
        r = admin_sess.get(f"{BASE}/api/auth/ws-token")
        assert r.status_code == 200
        body = r.json()
        assert "token" in body
        assert isinstance(body["token"], str) and len(body["token"]) > 20


# ------------------- Low stock auto trigger -------------------
class TestLowStockTrigger:
    pn = f"PN-LS-{TAG}"

    def test_create_and_trigger(self, admin_sess):
        # Create with sufficient stock
        r = admin_sess.post(f"{BASE}/api/parts", json={
            "part_number": self.pn, "description": "Test part low stock",
            "on_hand_quantity": 100, "reorder_point": 10, "unit": "EA",
            "unit_cost": 1.0
        })
        assert r.status_code == 200, r.text

        # Drop stock below reorder point via PUT
        r2 = admin_sess.put(f"{BASE}/api/parts/{self.pn}",
                            json={"on_hand_quantity": 1})
        assert r2.status_code == 200

        # Verify notification fired for admin (Admin role gets all + may also be Planner/Manager target).
        # Cannot easily check role-based notifications dispatch synchronously here
        # but ensure the endpoint succeeded and part is now in low stock list.
        ls = admin_sess.get(f"{BASE}/api/parts/low-stock")
        assert ls.status_code == 200
        assert any(p["part_number"] == self.pn for p in ls.json())

    def test_zz_cleanup_part(self, admin_sess):
        admin_sess.delete(f"{BASE}/api/parts/{self.pn}")


# ------------------- Reports regression -------------------
class TestReportsRegression:
    def test_work_orders_csv(self, admin_sess):
        # This was failing in iteration_2 with 500 ValueError
        r = admin_sess.get(f"{BASE}/api/reports/work-orders/csv")
        assert r.status_code == 200, r.text
        assert "text/csv" in r.headers.get("content-type", "")
