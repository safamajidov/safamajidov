"""Iteration 9 tests: Lookup autofill, Expiry/ICS, Excel template, Pagination on all list routes,
Management KPIs, Overdue WO endpoint."""
import os
import io
import asyncio
import pytest
import requests
import openpyxl
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv
load_dotenv("/app/backend/.env")

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "http://localhost:8001").rstrip("/")
ADMIN_EMAIL = "admin@glensol.com"
ADMIN_PASSWORD = "Admin@123"


@pytest.fixture(scope="module")
def admin_session():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    return s


# ------------- LOOKUP -------------
class TestLookup:
    def test_asset_pump001(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/lookup/asset/PUMP-001")
        assert r.status_code == 200, r.text
        d = r.json()
        for k in ["asset_id", "description", "manufacturer", "model", "serial_number",
                  "area_location_service", "discipline", "category", "criticality",
                  "status", "parent_asset_id", "asset_sub_type_id", "project_wbs"]:
            assert k in d, f"Missing key {k}"
        assert d["asset_id"] == "PUMP-001"

    def test_asset_404(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/lookup/asset/NOPE-XYZ-999")
        assert r.status_code == 404

    def test_employee(self, admin_session):
        list_r = admin_session.get(f"{BASE_URL}/api/employees")
        assert list_r.status_code == 200
        emps = list_r.json()
        if not emps:
            pytest.skip("No employees seeded")
        eid = emps[0].get("employee_id")
        r = admin_session.get(f"{BASE_URL}/api/lookup/employee/{eid}")
        assert r.status_code == 200, r.text
        d = r.json()
        assert "full_name" in d
        expected = f"{emps[0].get('first_name', '')} {emps[0].get('last_name', '')}".strip()
        assert d["full_name"] == expected

    def test_employee_404(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/lookup/employee/NO_SUCH_EMP")
        assert r.status_code == 404

    def test_project(self, admin_session):
        list_r = admin_session.get(f"{BASE_URL}/api/projects")
        assert list_r.status_code == 200
        projects = list_r.json()
        if not projects:
            pytest.skip("No projects seeded")
        wbs = projects[0].get("project_wbs")
        r = admin_session.get(f"{BASE_URL}/api/lookup/project/{wbs}")
        assert r.status_code == 200
        d = r.json()
        assert d["project_wbs"] == wbs
        assert "project_name" in d and "client" in d

    def test_part(self, admin_session):
        list_r = admin_session.get(f"{BASE_URL}/api/parts")
        assert list_r.status_code == 200
        parts = list_r.json()
        if not parts:
            pytest.skip("No parts seeded")
        pn = parts[0].get("part_number")
        r = admin_session.get(f"{BASE_URL}/api/lookup/part/{pn}")
        assert r.status_code == 200
        d = r.json()
        assert d["part_number"] == pn


# ------------- EXPIRY UPCOMING -------------
class TestExpiryUpcoming:
    def test_default(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/expiry/upcoming?days=30")
        assert r.status_code == 200, r.text
        d = r.json()
        for k in ["horizon_days", "lead_time", "items", "counts"]:
            assert k in d
        for ck in ["overdue", "due_soon", "expiring", "upcoming"]:
            assert ck in d["counts"]
        assert d["horizon_days"] == 30
        for it in d["items"]:
            assert it["type"] in ("pat_test", "training", "tool_calibration", "calibration")
            assert "title" in it and "due_date" in it and "days_left" in it and "status" in it

    def test_horizon_growth(self, admin_session):
        r7 = admin_session.get(f"{BASE_URL}/api/expiry/upcoming?days=7").json()
        r365 = admin_session.get(f"{BASE_URL}/api/expiry/upcoming?days=365").json()
        # 365 must have >= items vs 7
        assert len(r365["items"]) >= len(r7["items"])


# ------------- LEAD TIME -------------
class TestLeadTime:
    def test_a_set(self, admin_session):
        r = admin_session.put(f"{BASE_URL}/api/expiry/lead-time",
                              json={"days_warning": 14, "days_critical": 3})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["days_warning"] == 14 and d["days_critical"] == 3

    def test_b_reflected_in_upcoming(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/expiry/upcoming?days=30")
        d = r.json()
        assert d["lead_time"]["days_warning"] == 14
        assert d["lead_time"]["days_critical"] == 3

    def test_c_non_admin_forbidden(self):
        anon = requests.Session()
        r = anon.put(f"{BASE_URL}/api/expiry/lead-time", json={"days_warning": 1, "days_critical": 1})
        assert r.status_code in (401, 403)

    def test_zz_restore(self, admin_session):
        r = admin_session.put(f"{BASE_URL}/api/expiry/lead-time",
                              json={"days_warning": 30, "days_critical": 7})
        assert r.status_code == 200


# ------------- CALENDAR TOKEN + ICS -------------
class TestCalendarICS:
    token = None

    def test_a_no_token_401(self):
        anon = requests.Session()
        r = anon.get(f"{BASE_URL}/api/expiry/calendar.ics")
        assert r.status_code == 401

    def test_b_invalid_token_401(self):
        r = requests.get(f"{BASE_URL}/api/expiry/calendar.ics?token=INVALID_NOPE")
        assert r.status_code == 401

    def test_c_issue_token(self, admin_session):
        r = admin_session.post(f"{BASE_URL}/api/expiry/calendar-token")
        assert r.status_code == 200, r.text
        d = r.json()
        assert "token" in d and "url" in d
        assert "/api/expiry/calendar.ics?token=" in d["url"]
        TestCalendarICS.token = d["token"]

    def test_d_token_persisted(self):
        mongo_url = os.environ.get("MONGO_URL")
        db_name = os.environ.get("DB_NAME")
        if not mongo_url or not db_name:
            pytest.skip("Mongo env not set")

        async def _check():
            client = AsyncIOMotorClient(mongo_url)
            try:
                user = await client[db_name].users.find_one({"email": ADMIN_EMAIL})
                return user.get("calendar_token") if user else None
            finally:
                client.close()
        tok = asyncio.new_event_loop().run_until_complete(_check())
        assert tok == TestCalendarICS.token

    def test_e_valid_token_returns_ics(self):
        assert TestCalendarICS.token is not None
        r = requests.get(f"{BASE_URL}/api/expiry/calendar.ics?token={TestCalendarICS.token}")
        assert r.status_code == 200
        assert "text/calendar" in r.headers.get("content-type", "")
        body = r.text
        assert body.startswith("BEGIN:VCALENDAR")
        assert "END:VCALENDAR" in body
        # If any VEVENT was emitted, it must include VALARM TRIGGER:-P7D
        if "BEGIN:VEVENT" in body:
            assert "TRIGGER:-P7D" in body


# ------------- EXCEL TEMPLATE -------------
class TestExcelTemplate:
    def test_assets_template(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/reports/assets/template.xlsx")
        assert r.status_code == 200, r.text
        wb = openpyxl.load_workbook(io.BytesIO(r.content))
        ws = wb.active
        headers = [c.value for c in ws[1]]
        for col in ["asset_id", "parent_asset_id", "asset_sub_type_id", "part_number",
                    "serial_number", "description", "manufacturer", "model",
                    "area_location_service", "category", "criticality", "status",
                    "asset_image_path", "document_file", "cost"]:
            assert col in headers, f"Missing column {col}"

    def test_other_templates(self, admin_session):
        for res in ["work-orders", "parts", "employees"]:
            r = admin_session.get(f"{BASE_URL}/api/reports/{res}/template.xlsx")
            assert r.status_code == 200, f"{res}: {r.status_code}"
            wb = openpyxl.load_workbook(io.BytesIO(r.content))
            headers = [c.value for c in wb.active[1]]
            assert len(headers) > 0

    def test_unknown_resource(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/reports/foobar/template.xlsx")
        assert r.status_code == 404


# ------------- PAGINATION ALL LIST ROUTES -------------
LIST_ROUTES = [
    ("/api/parts", "pump"),
    ("/api/employees", "a"),
    ("/api/projects", "a"),
    ("/api/tools", "a"),
    ("/api/training", "a"),
    ("/api/pat-tests", "a"),
]


@pytest.mark.parametrize("route,q", LIST_ROUTES)
def test_pagination_backward_compat(route, q, admin_session):
    r = admin_session.get(f"{BASE_URL}{route}")
    assert r.status_code == 200, f"{route}: {r.text}"
    assert isinstance(r.json(), list), f"{route} no-param must be flat list"


@pytest.mark.parametrize("route,q", LIST_ROUTES)
def test_pagination_paged_envelope(route, q, admin_session):
    r = admin_session.get(f"{BASE_URL}{route}?paged=1&limit=2")
    assert r.status_code == 200, f"{route}: {r.text}"
    d = r.json()
    assert isinstance(d, dict)
    for k in ["items", "total", "skip", "limit"]:
        assert k in d, f"{route} missing {k}"
    assert len(d["items"]) <= 2


@pytest.mark.parametrize("route,q", LIST_ROUTES)
def test_pagination_q_filter(route, q, admin_session):
    r = admin_session.get(f"{BASE_URL}{route}?q={q}")
    # filter triggers paged envelope (q is a paged param)
    assert r.status_code == 200


# ------------- MANAGEMENT KPIs -------------
class TestManagementKPIs:
    def test_full_structure(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/dashboard/management-kpis")
        assert r.status_code == 200, r.text
        d = r.json()
        for k in ["kpis", "by_type", "by_priority", "by_discipline", "by_status"]:
            assert k in d
        kpi_keys = ["total_wo", "open_wo", "closed_wo", "overdue_wo", "on_time_rate",
                    "backlog_hours", "total_wo_cost", "total_po_cost", "asset_count",
                    "critical_assets", "low_stock_parts", "pat_overdue", "pat_due",
                    "training_expired", "training_expiring", "tool_overdue"]
        for k in kpi_keys:
            assert k in d["kpis"], f"Missing KPI {k}"

    def test_filter_discipline(self, admin_session):
        base = admin_session.get(f"{BASE_URL}/api/dashboard/management-kpis").json()
        filt = admin_session.get(f"{BASE_URL}/api/dashboard/management-kpis?discipline=Mechanical").json()
        # filtered <= base
        assert filt["kpis"]["total_wo"] <= base["kpis"]["total_wo"]


# ------------- OVERDUE WO -------------
class TestOverdueWO:
    def test_endpoint(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/dashboard/overdue-work-orders")
        assert r.status_code == 200, r.text
        items = r.json()
        assert isinstance(items, list)
        for it in items:
            assert "days_overdue" in it
            assert it.get("wo_status") in ("Open", "In Progress", None)
