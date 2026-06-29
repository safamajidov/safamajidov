"""Iteration 6 tests: branding, menu-order, excel import, extended fields."""
import io
import os
import pytest
import requests
import openpyxl

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://facility-manager-47.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

ADMIN_EMAIL = "admin@glensol.com"
ADMIN_PASS = "Admin@123"

DEFAULT_MENU_ORDER = [
    "/", "/assets", "/work-orders", "/parts", "/tools", "/employees",
    "/projects", "/order-tracking", "/pat-tests", "/calibration",
    "/training", "/approvals", "/reliability", "/reports", "/settings"
]


# ---------- fixtures ----------
@pytest.fixture(scope="module")
def admin_session():
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASS})
    assert r.status_code == 200, f"Admin login failed: {r.status_code} {r.text}"
    return s


@pytest.fixture(scope="module")
def non_admin_session(admin_session):
    """Create a Viewer user and return its session."""
    email = "TEST_iter6_viewer@example.com"
    payload = {"email": email, "first_name": "Iter6", "last_name": "Viewer", "name": "Iter6 Viewer",
               "password": "TestPass@123", "role": "Viewer"}
    admin_session.post(f"{API}/users", json=payload)  # idempotent: may already exist
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json={"email": email, "password": "TestPass@123"})
    if r.status_code != 200:
        pytest.skip(f"Could not create/login non-admin user: {r.status_code} {r.text}")
    return s


# ---------- Branding ----------
class TestBranding:
    def test_get_branding_default(self, admin_session):
        r = admin_session.get(f"{API}/settings/branding")
        assert r.status_code == 200
        data = r.json()
        for key in ["site_name", "company_name", "logo_url", "tagline", "primary_color",
                    "login_title", "login_subtitle", "login_show_default_credentials",
                    "login_background_url"]:
            assert key in data, f"Missing key {key}"
        assert data["site_name"] == "CMMS"
        assert data["login_show_default_credentials"] is False

    def test_put_branding_admin(self, admin_session):
        payload = {"site_name": "TEST_CMMS_iter6", "login_title": "TEST_Login_iter6"}
        r = admin_session.put(f"{API}/settings/branding", json=payload)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["site_name"] == "TEST_CMMS_iter6"
        assert data["login_title"] == "TEST_Login_iter6"

        # GET again - merged
        r2 = admin_session.get(f"{API}/settings/branding")
        assert r2.status_code == 200
        assert r2.json()["site_name"] == "TEST_CMMS_iter6"

    def test_put_branding_non_admin_forbidden(self, non_admin_session):
        r = non_admin_session.put(f"{API}/settings/branding", json={"site_name": "Hacked"})
        assert r.status_code == 403

    def test_zz_restore_branding(self, admin_session):
        """Restore to default."""
        payload = {"site_name": "CMMS", "login_title": "CMMS"}
        r = admin_session.put(f"{API}/settings/branding", json=payload)
        assert r.status_code == 200


# ---------- Menu Order ----------
class TestMenuOrder:
    def test_get_menu_order_default(self, admin_session):
        r = admin_session.get(f"{API}/settings/menu-order")
        assert r.status_code == 200
        data = r.json()
        assert "order" in data and "hidden" in data
        assert isinstance(data["order"], list)
        assert len(data["order"]) == 15

    def test_put_menu_order_admin(self, admin_session):
        new_order = ["/dashboard", "/assets", "/work-orders"] + DEFAULT_MENU_ORDER[3:]
        payload = {"order": new_order, "hidden": ["/training"]}
        r = admin_session.put(f"{API}/settings/menu-order", json=payload)
        assert r.status_code == 200, r.text
        # GET back
        r2 = admin_session.get(f"{API}/settings/menu-order")
        assert r2.status_code == 200
        data = r2.json()
        assert data["order"][0] == "/dashboard"
        assert "/training" in data["hidden"]

    def test_put_menu_order_non_admin_forbidden(self, non_admin_session):
        r = non_admin_session.put(f"{API}/settings/menu-order",
                                   json={"order": DEFAULT_MENU_ORDER, "hidden": []})
        assert r.status_code == 403

    def test_zz_restore_menu_order(self, admin_session):
        r = admin_session.put(f"{API}/settings/menu-order",
                                json={"order": DEFAULT_MENU_ORDER, "hidden": []})
        assert r.status_code == 200


# ---------- Excel Import helper ----------
def make_xlsx(headers, rows):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(headers)
    for r in rows:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


class TestExcelImport:
    def test_import_assets(self, admin_session):
        headers = ["asset_id", "name", "area_location_service", "cost", "type"]
        rows = [
            ["TEST_AST_I6_1", "Test Pump", "Building A", 1500.0, "Pump"],
            ["TEST_AST_I6_2", "Test Motor", "Building B", 2500.0, "Motor"],
        ]
        f = make_xlsx(headers, rows)
        r = admin_session.post(f"{API}/reports/assets/import-xlsx",
                                 files={"file": ("test_assets.xlsx", f,
                                                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["total"] >= 2
        assert (data["inserted"] + data["updated"]) >= 2

        # Verify via GET
        r2 = admin_session.get(f"{API}/assets")
        assert r2.status_code == 200
        all_assets = r2.json()
        ids = [a.get("asset_id") for a in all_assets]
        assert "TEST_AST_I6_1" in ids
        # Verify extended field
        a1 = next(a for a in all_assets if a.get("asset_id") == "TEST_AST_I6_1")
        assert a1.get("area_location_service") == "Building A"
        assert a1.get("cost") in (1500.0, 1500)

    def test_import_assets_idempotent(self, admin_session):
        """Re-import same file → updated, no insert."""
        headers = ["asset_id", "name", "area_location_service", "cost"]
        rows = [
            ["TEST_AST_I6_1", "Test Pump UPD", "Building A2", 1600.0],
            ["TEST_AST_I6_2", "Test Motor UPD", "Building B2", 2600.0],
        ]
        f = make_xlsx(headers, rows)
        r = admin_session.post(f"{API}/reports/assets/import-xlsx",
                                 files={"file": ("test_assets.xlsx", f,
                                                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
        assert r.status_code == 200
        data = r.json()
        assert data["updated"] >= 2
        assert data["inserted"] == 0

    def test_import_employees(self, admin_session):
        headers = ["employee_id", "first_name", "last_name", "email", "cost_center", "ppe_size", "boot_size"]
        rows = [
            ["TEST_EMP_I6_1", "John", "Doe", "test_jd_i6@example.com", "CC100", "L", "42"],
            ["TEST_EMP_I6_2", "Jane", "Roe", "test_jr_i6@example.com", "CC200", "M", "39"],
        ]
        f = make_xlsx(headers, rows)
        r = admin_session.post(f"{API}/reports/employees/import-xlsx",
                                 files={"file": ("emp.xlsx", f,
                                                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
        assert r.status_code == 200, r.text
        data = r.json()
        assert (data["inserted"] + data["updated"]) >= 2

        r2 = admin_session.get(f"{API}/employees")
        emps = r2.json()
        e1 = next((e for e in emps if e.get("employee_id") == "TEST_EMP_I6_1"), None)
        assert e1 is not None
        assert e1.get("ppe_size") == "L"
        assert e1.get("cost_center") == "CC100"

    def test_import_parts(self, admin_session):
        headers = ["part_number", "description", "mmid", "criticality", "quantity_on_hand"]
        rows = [
            ["TEST_PRT_I6_1", "Bearing test", "MM001", "High", 5],
            ["TEST_PRT_I6_2", "Seal test", "MM002", "Low", 10],
        ]
        f = make_xlsx(headers, rows)
        r = admin_session.post(f"{API}/reports/parts/import-xlsx",
                                 files={"file": ("parts.xlsx", f,
                                                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
        assert r.status_code == 200, r.text
        d = r.json()
        assert (d["inserted"] + d["updated"]) >= 2
        r2 = admin_session.get(f"{API}/parts")
        parts = r2.json()
        p1 = next((p for p in parts if p.get("part_number") == "TEST_PRT_I6_1"), None)
        assert p1 is not None
        assert p1.get("mmid") == "MM001"
        assert p1.get("criticality") == "High"

    def test_import_projects(self, admin_session):
        headers = ["project_wbs", "project_name", "document_folder_path"]
        rows = [
            ["TEST_PRJ_I6_1", "Project Alpha", "/docs/alpha"],
            ["TEST_PRJ_I6_2", "Project Beta", "/docs/beta"],
        ]
        f = make_xlsx(headers, rows)
        r = admin_session.post(f"{API}/reports/projects/import-xlsx",
                                 files={"file": ("prj.xlsx", f,
                                                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
        assert r.status_code == 200, r.text
        d = r.json()
        assert (d["inserted"] + d["updated"]) >= 2
        r2 = admin_session.get(f"{API}/projects")
        prj = r2.json()
        p = next((x for x in prj if x.get("project_wbs") == "TEST_PRJ_I6_1"), None)
        assert p is not None
        assert p.get("document_folder_path") == "/docs/alpha"

    def test_import_unknown_resource(self, admin_session):
        f = make_xlsx(["a"], [["b"]])
        r = admin_session.post(f"{API}/reports/foobar/import-xlsx",
                                 files={"file": ("x.xlsx", f, "application/octet-stream")})
        assert r.status_code == 404

    def test_zz_cleanup_imports(self, admin_session):
        """Cleanup all test imported rows. Each router uses its unique_key in URL path."""
        for path, key, vals in [
            ("/assets", "asset_id", ["TEST_AST_I6_1", "TEST_AST_I6_2", "TEST_EXT_AST_I6"]),
            ("/employees", "employee_id", ["TEST_EMP_I6_1", "TEST_EMP_I6_2"]),
            ("/parts", "part_number", ["TEST_PRT_I6_1", "TEST_PRT_I6_2"]),
            ("/projects", "project_wbs", ["TEST_PRJ_I6_1", "TEST_PRJ_I6_2"]),
        ]:
            r = admin_session.get(f"{API}{path}")
            items = r.json()
            for it in items:
                if it.get(key) in vals:
                    # Try id first, then unique key
                    ident = it.get("id") or it.get(key)
                    admin_session.delete(f"{API}{path}/{ident}")


# ---------- Extended fields direct POST ----------
class TestExtendedFields:
    asset_id = None

    def test_create_asset_with_extended(self, admin_session):
        # Pre-cleanup in case prior run left a row
        admin_session.delete(f"{API}/assets/TEST_EXT_AST_I6")
        payload = {
            "asset_id": "TEST_EXT_AST_I6",
            "name": "Extended Asset",
            "description": "Test extended fields asset",
            "category": "Equipment",
            "criticality": "Medium",
            "status": "Active",
            "asset_sub_type_id": "ST-100",
            "area_location_service": "Service Area X",
            "asset_image_path": "/uploads/img.png",
            "document_file": "/uploads/doc.pdf",
            "cost": 9999.99,
        }
        r = admin_session.post(f"{API}/assets", json=payload)
        assert r.status_code in (200, 201), r.text
        data = r.json()
        TestExtendedFields.asset_id = data.get("id")
        assert data.get("asset_sub_type_id") == "ST-100"
        assert data.get("area_location_service") == "Service Area X"
        assert data.get("cost") in (9999.99,)

    def test_zz_cleanup_asset(self, admin_session):
        # Cleanup by asset_id (router uses asset_id in path)
        admin_session.delete(f"{API}/assets/TEST_EXT_AST_I6")
