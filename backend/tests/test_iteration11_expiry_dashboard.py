"""Iteration 11 - Expiry tracking + Management Dashboard tests."""
import os
import pytest
import requests
from datetime import datetime, timezone, timedelta

BASE = os.environ.get("REACT_APP_BACKEND_URL", "https://facility-manager-47.preview.emergentagent.com").rstrip("/")
API = f"{BASE}/api"
ADMIN = {"email": "admin@glensol.com", "password": "Admin@123"}


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json=ADMIN, timeout=30)
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    return s


# ---------- Expiry endpoints ----------
class TestExpiry:
    def test_upcoming_default(self, session):
        r = session.get(f"{API}/expiry/upcoming?days=90", timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        for k in ["items", "counts", "by_module", "lead_time"]:
            assert k in data, f"missing {k}"
        assert {"pat_test", "training", "tool_calibration"} <= set(data["by_module"].keys())
        if data["items"]:
            it = data["items"][0]
            for k in ["type", "id", "title", "due_date", "days_left", "status", "expiry_status", "severity", "link"]:
                assert k in it, f"item missing key {k}"
            assert it["type"] in ("pat_test", "training", "tool_calibration")
            assert it["expiry_status"] in ("Valid", "Expiring Soon", "Expired")

    def test_upcoming_lead_override(self, session):
        r1 = session.get(f"{API}/expiry/upcoming?days=90", timeout=30)
        r2 = session.get(f"{API}/expiry/upcoming?days=90&lead_warning=45&lead_notice=20&lead_critical=10", timeout=30)
        assert r1.status_code == 200 and r2.status_code == 200
        d1, d2 = r1.json(), r2.json()
        # Lead time echoed back reflects override
        assert d2["lead_time"]["lead_warning"] == 45
        assert d2["lead_time"]["lead_notice"] == 20
        assert d2["lead_time"]["lead_critical"] == 10
        # With larger lead_warning, expiring_soon should be >= baseline (and valid <= baseline)
        assert d2["counts"]["expiring_soon"] >= d1["counts"]["expiring_soon"]


# ---------- Dashboard endpoints ----------
class TestDashboard:
    def test_management_kpis(self, session):
        r = session.get(f"{API}/dashboard/management-kpis", timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        kpis = d.get("kpis", {})
        for k in ["total_wo", "open_wo", "in_progress_wo", "closed_wo", "overdue_wo",
                  "on_time_rate", "backlog_count", "backlog_hours",
                  "total_wo_cost", "total_po_cost", "low_stock_parts",
                  "asset_count", "critical_assets"]:
            assert k in kpis, f"missing kpi {k}"
        for k in ["by_type", "by_priority", "by_status", "by_discipline", "by_criticality"]:
            assert isinstance(d.get(k), list), f"{k} must be list"
        eo = d.get("expiry_overview", {})
        for mod in ["pat_test", "training", "tool_calibration"]:
            assert mod in eo
            for b in ["valid", "expiring_soon", "expired"]:
                assert b in eo[mod]

    def test_management_kpis_filter_project_wbs(self, session):
        # First get total to compare; use a fake/known wbs.
        r_all = session.get(f"{API}/dashboard/management-kpis", timeout=30).json()
        # Use a project_wbs that likely doesn't exist to ensure smaller (or zero) totals
        r_f = session.get(f"{API}/dashboard/management-kpis?project_wbs=NON_EXISTENT_WBS_TEST", timeout=30)
        assert r_f.status_code == 200
        d = r_f.json()
        assert d["kpis"]["total_wo"] <= r_all["kpis"]["total_wo"]

    def test_filter_options(self, session):
        r = session.get(f"{API}/dashboard/filter-options", timeout=30)
        assert r.status_code == 200
        d = r.json()
        for k in ["projects", "disciplines", "areas"]:
            assert k in d and isinstance(d[k], list)
        if d["projects"]:
            p = d["projects"][0]
            assert "project_wbs" in p and "project_name" in p

    def test_low_stock_parts(self, session):
        r = session.get(f"{API}/dashboard/low-stock-parts", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert isinstance(d, list)
        for p in d:
            assert p.get("on_hand_quantity") is None or p.get("reorder_point") is None or \
                   p["on_hand_quantity"] <= p["reorder_point"]

    def test_reliability_kpis(self, session):
        r = session.get(f"{API}/dashboard/reliability-kpis?top=10", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert isinstance(d, list)
        for it in d:
            for k in ["asset_id", "description", "criticality", "failures",
                      "mtbf_hours", "mttr_hours", "availability"]:
                assert k in it
            assert it["criticality"] == "Critical"
        # sorted ascending by availability
        avails = [x["availability"] for x in d]
        assert avails == sorted(avails)

    def test_overdue_work_orders(self, session):
        r = session.get(f"{API}/dashboard/overdue-work-orders", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert isinstance(d, list)
        for w in d:
            assert "days_overdue" in w


# ---------- End-to-end expiry workflow ----------
class TestE2EExpiry:
    def test_pat_test_within_critical_lead(self, session):
        eq_id = "TEST_PAT_EXP_001"
        # cleanup if exists
        session.delete(f"{API}/pat-tests/{eq_id}")
        # PAT due date is computed as test_date + 30 * re_test_interval_months days
        # To get due in ~5 days, use test_date 25 days ago and 1 month interval
        test_date_iso = (datetime.now(timezone.utc) - timedelta(days=25)).isoformat()
        payload = {
            "equipment_id": eq_id,
            "equipment_name": "TEST Expiry PAT Device",
            "test_date": test_date_iso,
            "re_test_interval_months": 1,
            "test_result": "PASS",
        }
        r = session.post(f"{API}/pat-tests", json=payload, timeout=30)
        # accept 200/201
        assert r.status_code in (200, 201), r.text
        # Verify shows in /api/expiry/upcoming
        u = session.get(f"{API}/expiry/upcoming?days=90", timeout=30).json()
        match = [i for i in u["items"] if i["id"] == eq_id and i["type"] == "pat_test"]
        assert match, "created PAT not found in upcoming expiries"
        item = match[0]
        # 5 days within default critical lead (7) → Expiring Soon, severity critical
        assert item["expiry_status"] == "Expiring Soon"
        assert item["severity"] == "critical"
        # cleanup
        session.delete(f"{API}/pat-tests/{eq_id}")

    def test_tool_expired_workflow(self, session):
        tool_id = "TEST_TOOL_EXP_001"
        session.delete(f"{API}/tools/{tool_id}")
        # last calibration 30 days ago; interval 1 month so next is roughly today/past
        last_cal = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
        payload = {
            "tool_id": tool_id,
            "tool_name": "TEST Expiring Tool",
            "calibration_required": True,
            "last_calibration_date": last_cal,
            "calibration_interval_months": 1,
            "status": "Active",
        }
        r = session.post(f"{API}/tools", json=payload, timeout=30)
        assert r.status_code in (200, 201), r.text
        u = session.get(f"{API}/expiry/upcoming?days=90", timeout=30).json()
        match = [i for i in u["items"] if i["id"] == tool_id and i["type"] == "tool_calibration"]
        assert match, "created Tool not found in upcoming expiries"
        item = match[0]
        # Status should be Expiring Soon (critical) or Expired
        assert item["expiry_status"] in ("Expiring Soon", "Expired")
        assert item["severity"] == "critical"
        session.delete(f"{API}/tools/{tool_id}")
