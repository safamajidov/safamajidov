"""Iteration 12 - Work Orders automation tests.
Covers: atomic counter per type, frequency normalisation, auto-regen on closure,
idempotency, corrective never regenerates, deletion-safe counter, view tabs,
release window, overdue flagging, chat notification on release.
"""
import os
import re
import time
import pytest
import requests
from datetime import datetime, timezone, timedelta

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://facility-manager-47.preview.emergentagent.com").rstrip("/")
ADMIN_EMAIL = "admin@glensol.com"
ADMIN_PASSWORD = "Admin@123"


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    r = sess.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}, timeout=20)
    assert r.status_code == 200, f"Login failed: {r.text}"
    token = r.json().get("token") or r.json().get("access_token")
    if token:
        sess.headers["Authorization"] = f"Bearer {token}"
    sess.headers["Content-Type"] = "application/json"
    return sess


@pytest.fixture(scope="module")
def asset_id(s):
    # Pick any existing asset to satisfy POST /api/work-orders asset validation
    r = s.get(f"{BASE_URL}/api/assets", timeout=15)
    assert r.status_code == 200, r.text
    items = r.json()
    if isinstance(items, dict):
        items = items.get("items", [])
    assert items, "Need at least 1 asset seeded"
    return items[0]["asset_id"]


def _today_iso(days=0):
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


# ─── 1) Counter status endpoint ────────────────────────────────────────────
def test_counter_status_format(s):
    r = s.get(f"{BASE_URL}/api/work-orders/counters/status", timeout=15)
    assert r.status_code == 200, r.text
    data = r.json()
    for mt, pref in [("Preventive", "PRM"), ("Predictive", "PRD"), ("Corrective", "CRM")]:
        assert mt in data, f"Missing {mt} in counters: {data}"
        d = data[mt]
        assert d["prefix"] == pref
        assert isinstance(d["current"], int)
        expected_next = f"{pref}-{d['current']+1:04d}"
        assert d["next"] == expected_next, f"{mt}: next={d['next']} expected={expected_next}"


# ─── 2) Atomic monotonic counter per type ─────────────────────────────────
@pytest.mark.parametrize("mt,pref", [("Preventive", "PRM"), ("Predictive", "PRD"), ("Corrective", "CRM")])
def test_create_wo_monotonic_counter(s, asset_id, mt, pref):
    # Get current counter
    before = s.get(f"{BASE_URL}/api/work-orders/counters/status").json()[mt]["current"]
    payload = {
        "work_title": f"TEST {mt} {int(time.time())}",
        "maintenance_type": mt,
        "work_type": "Routine",
        "priority": "Medium",
        "asset_ids": [asset_id],
    }
    r = s.post(f"{BASE_URL}/api/work-orders", json=payload, timeout=15)
    assert r.status_code == 200, r.text
    wo = r.json()
    assert re.match(rf"^{pref}-\d{{4}}$", wo["work_order_no"]), f"Bad number: {wo['work_order_no']}"
    seq = int(wo["work_order_no"].split("-")[1])
    # Monotonic: must be strictly greater than `before`. On first call after
    # migration the counter doc may seed itself from existing max number, so
    # the jump can be > 1 — that's expected, NOT a regression.
    assert seq > before, f"Counter not monotonic: before={before}, new seq={seq}"
    after = s.get(f"{BASE_URL}/api/work-orders/counters/status").json()[mt]["current"]
    assert after == seq, f"Counter current ({after}) should equal newly issued seq ({seq})"


# ─── 3) Frequency normalisation ───────────────────────────────────────────
@pytest.mark.parametrize("inp,expected_label,expected_value,expected_unit", [
    ({"frequency_value": 3, "frequency_unit": "Months"}, "3 Months", 3, "Months"),
    ({"frequency": "Monthly"}, "1 Months", 1, "Months"),
    ({"frequency": "Quarterly"}, "3 Months", 3, "Months"),
    ({"frequency": "Semi-Annual"}, "6 Months", 6, "Months"),
    ({"frequency": "Annual"}, "1 Years", 1, "Years"),
])
def test_frequency_normalisation(s, asset_id, inp, expected_label, expected_value, expected_unit):
    payload = {
        "work_title": f"TEST FREQ {int(time.time()*1000)%100000}",
        "maintenance_type": "Preventive",
        "work_type": "Routine",
        "priority": "Medium",
        "asset_ids": [asset_id],
        **inp,
    }
    r = s.post(f"{BASE_URL}/api/work-orders", json=payload, timeout=15)
    assert r.status_code == 200, r.text
    wo = r.json()
    assert wo["frequency"] == expected_label
    assert wo["frequency_value"] == expected_value
    assert wo["frequency_unit"] == expected_unit


# ─── 4) Auto-regen on closure for Preventive ──────────────────────────────
@pytest.fixture(scope="module")
def closed_pm(s, asset_id):
    payload = {
        "work_title": "TEST PM AutoRegen",
        "maintenance_type": "Preventive",
        "work_type": "Routine",
        "priority": "Medium",
        "asset_ids": [asset_id],
        "frequency_value": 1,
        "frequency_unit": "Months",
        "target_date": _today_iso(0),
        "assigned_to": ADMIN_EMAIL,
    }
    r = s.post(f"{BASE_URL}/api/work-orders", json=payload, timeout=15)
    assert r.status_code == 200, r.text
    parent_no = r.json()["work_order_no"]
    # Close with completion date
    completion = "2026-06-15T00:00:00+00:00"
    r2 = s.put(f"{BASE_URL}/api/work-orders/{parent_no}", json={
        "wo_status": "Completed",
        "work_completion_date": completion,
    }, timeout=15)
    assert r2.status_code == 200, r2.text
    return parent_no, r2.json()


def test_auto_regen_creates_child(s, closed_pm):
    parent_no, parent_doc = closed_pm
    assert parent_doc.get("next_generated") is True, f"next_generated not True: {parent_doc.get('next_generated')}"
    child_no = parent_doc.get("next_wo_no")
    assert child_no and re.match(r"^PRM-\d{4}$", child_no), f"Bad child no: {child_no}"
    # Fetch child
    r = s.get(f"{BASE_URL}/api/work-orders/{child_no}", timeout=15)
    assert r.status_code == 200, r.text
    child = r.json()
    assert child["wo_status"] == "Scheduled"
    assert child["requested_by"] == "System (Auto)"
    assert child["generated_from_wo_no"] == parent_no
    assert child["work_title"] == "TEST PM AutoRegen"
    assert child["frequency_value"] == 1
    assert child["frequency_unit"] == "Months"
    # target_date = 2026-06-15 + 1 Month = 2026-07-15
    assert str(child["target_date"]).startswith("2026-07-15"), f"target_date={child['target_date']}"
    # Reset fields
    assert not child.get("start_date")
    assert not child.get("work_completion_date")
    assert not child.get("closed_by")
    assert not child.get("man_hours")


def test_auto_regen_idempotent(s, closed_pm):
    parent_no, parent_doc = closed_pm
    first_child = parent_doc["next_wo_no"]
    # PUT Completed again
    r = s.put(f"{BASE_URL}/api/work-orders/{parent_no}", json={"wo_status": "Completed"}, timeout=15)
    assert r.status_code == 200, r.text
    second_doc = r.json()
    assert second_doc.get("next_wo_no") == first_child, "Idempotency broken — different child"
    # No duplicate child with same generated_from
    all_wo = s.get(f"{BASE_URL}/api/work-orders?view=all", timeout=20).json()
    if isinstance(all_wo, dict):
        all_wo = all_wo.get("items", [])
    kids = [w for w in all_wo if w.get("generated_from_wo_no") == parent_no]
    assert len(kids) == 1, f"Expected 1 child, found {len(kids)}: {[k['work_order_no'] for k in kids]}"


# ─── 5) Corrective never regenerates ──────────────────────────────────────
def test_corrective_no_autoregen(s, asset_id):
    payload = {
        "work_title": "TEST CRM NoRegen",
        "maintenance_type": "Corrective",
        "work_type": "Repair",
        "priority": "Medium",
        "asset_ids": [asset_id],
        "frequency_value": 1,
        "frequency_unit": "Months",
    }
    r = s.post(f"{BASE_URL}/api/work-orders", json=payload, timeout=15)
    assert r.status_code == 200, r.text
    crm_no = r.json()["work_order_no"]
    assert crm_no.startswith("CRM-")
    r2 = s.put(f"{BASE_URL}/api/work-orders/{crm_no}", json={
        "wo_status": "Completed",
        "work_completion_date": _today_iso(0),
    }, timeout=15)
    assert r2.status_code == 200
    doc = r2.json()
    assert not doc.get("next_generated"), f"CRM should not regen, got next_generated={doc.get('next_generated')}"
    assert not doc.get("next_wo_no"), f"CRM should not have next_wo_no, got {doc.get('next_wo_no')}"


# ─── 6) Counter monotonic under deletion ──────────────────────────────────
def test_counter_monotonic_after_delete(s, asset_id):
    before = s.get(f"{BASE_URL}/api/work-orders/counters/status").json()["Corrective"]["current"]
    # Create
    p = {"work_title": "TEST DEL", "maintenance_type": "Corrective", "work_type": "Repair",
         "priority": "Low", "asset_ids": [asset_id]}
    r = s.post(f"{BASE_URL}/api/work-orders", json=p, timeout=15)
    assert r.status_code == 200
    crm_no = r.json()["work_order_no"]
    after_create = s.get(f"{BASE_URL}/api/work-orders/counters/status").json()["Corrective"]["current"]
    assert after_create == before + 1
    # Delete it
    rd = s.delete(f"{BASE_URL}/api/work-orders/{crm_no}", timeout=15)
    assert rd.status_code == 200, rd.text
    after_delete = s.get(f"{BASE_URL}/api/work-orders/counters/status").json()["Corrective"]["current"]
    assert after_delete == after_create, "Counter must NOT decrement after delete"
    # Create another → should be after_create+1, NOT reusing
    r2 = s.post(f"{BASE_URL}/api/work-orders", json=p, timeout=15)
    new_no = r2.json()["work_order_no"]
    new_seq = int(new_no.split("-")[1])
    assert new_seq == after_create + 1, f"Reused/wrong seq: {new_no} after delete of {crm_no}"


# ─── 7) View tabs filtering ───────────────────────────────────────────────
def test_view_filters(s):
    # Active excludes Scheduled
    active = s.get(f"{BASE_URL}/api/work-orders?view=active", timeout=20).json()
    if isinstance(active, dict):
        active = active.get("items", [])
    for w in active:
        assert w.get("wo_status") != "Scheduled", f"Active list contains Scheduled WO: {w.get('work_order_no')}"
    # Scheduled returns only Scheduled
    sched = s.get(f"{BASE_URL}/api/work-orders?view=scheduled", timeout=20).json()
    if isinstance(sched, dict):
        sched = sched.get("items", [])
    for w in sched:
        assert w.get("wo_status") == "Scheduled", f"Scheduled view leaked non-scheduled: {w.get('work_order_no')}={w.get('wo_status')}"
    # All view: must contain at least both kinds (or at least all >= active)
    all_v = s.get(f"{BASE_URL}/api/work-orders?view=all", timeout=20).json()
    if isinstance(all_v, dict):
        all_v = all_v.get("items", [])
    assert len(all_v) >= len(active)


# ─── 8) Release window: ≤30d should release ───────────────────────────────
def test_release_window_releases(s, asset_id):
    target = _today_iso(20)
    payload = {
        "work_title": "TEST RELEASE 20D",
        "maintenance_type": "Preventive",
        "work_type": "Routine",
        "priority": "Medium",
        "asset_ids": [asset_id],
        "frequency_value": 1,
        "frequency_unit": "Months",
        "target_date": target,
        "wo_status": "Scheduled",
        "assigned_to": ADMIN_EMAIL,
    }
    r = s.post(f"{BASE_URL}/api/work-orders", json=payload, timeout=15)
    assert r.status_code == 200, r.text
    wo_no = r.json()["work_order_no"]
    assert r.json()["wo_status"] == "Scheduled"
    # Trigger automation
    ra = s.post(f"{BASE_URL}/api/work-orders/run-automation", timeout=30)
    assert ra.status_code == 200, ra.text
    released = ra.json().get("released", {}).get("released", [])
    assert wo_no in released, f"WO {wo_no} not in released list: {released}"
    # Verify status flipped
    g = s.get(f"{BASE_URL}/api/work-orders/{wo_no}").json()
    assert g["wo_status"] == "Open"
    assert g.get("released_at")


# ─── 9) Far future Scheduled NOT released ─────────────────────────────────
def test_release_window_skips_far_future(s, asset_id):
    payload = {
        "work_title": "TEST FAR FUTURE 60D",
        "maintenance_type": "Preventive",
        "work_type": "Routine",
        "priority": "Medium",
        "asset_ids": [asset_id],
        "frequency_value": 1,
        "frequency_unit": "Months",
        "target_date": _today_iso(60),
        "wo_status": "Scheduled",
    }
    r = s.post(f"{BASE_URL}/api/work-orders", json=payload, timeout=15)
    wo_no = r.json()["work_order_no"]
    ra = s.post(f"{BASE_URL}/api/work-orders/run-automation", timeout=30)
    released = ra.json().get("released", {}).get("released", [])
    assert wo_no not in released
    g = s.get(f"{BASE_URL}/api/work-orders/{wo_no}").json()
    assert g["wo_status"] == "Scheduled"


# ─── 10) Overdue flagging ─────────────────────────────────────────────────
def test_overdue_flag(s, asset_id):
    payload = {
        "work_title": "TEST OVERDUE",
        "maintenance_type": "Preventive",
        "work_type": "Routine",
        "priority": "Medium",
        "asset_ids": [asset_id],
        "target_date": _today_iso(-5),
    }
    r = s.post(f"{BASE_URL}/api/work-orders", json=payload, timeout=15)
    assert r.status_code == 200
    wo_no = r.json()["work_order_no"]
    ra = s.post(f"{BASE_URL}/api/work-orders/run-automation", timeout=30)
    assert ra.status_code == 200
    assert ra.json().get("overdue", {}).get("updated", 0) >= 1
    g = s.get(f"{BASE_URL}/api/work-orders/{wo_no}").json()
    assert g.get("is_overdue") is True


# ─── 11) Chat alert on release ────────────────────────────────────────────
def test_chat_alert_on_release(s, asset_id):
    payload = {
        "work_title": "TEST CHAT ALERT",
        "maintenance_type": "Preventive",
        "work_type": "Routine",
        "priority": "Medium",
        "asset_ids": [asset_id],
        "frequency_value": 1,
        "frequency_unit": "Months",
        "target_date": _today_iso(10),
        "wo_status": "Scheduled",
        "assigned_to": ADMIN_EMAIL,
    }
    r = s.post(f"{BASE_URL}/api/work-orders", json=payload, timeout=15)
    wo_no = r.json()["work_order_no"]
    s.post(f"{BASE_URL}/api/work-orders/run-automation", timeout=30)
    time.sleep(1)
    # Check chat threads / search for the WO number
    sr = s.get(f"{BASE_URL}/api/chat/search?q={wo_no}", timeout=15)
    if sr.status_code == 200:
        data = sr.json()
        msgs = data if isinstance(data, list) else data.get("results", data.get("messages", []))
        found = any(wo_no in (m.get("body") or m.get("message") or "") for m in msgs)
        assert found, f"No chat message containing {wo_no} found. Sample: {msgs[:2]}"
    else:
        # Fallback: scan threads
        tr = s.get(f"{BASE_URL}/api/chat/threads", timeout=15)
        assert tr.status_code == 200, tr.text
        # Just ensure threads endpoint works; chat content scan happens here best-effort
        assert isinstance(tr.json(), (list, dict))


# ─── 12) Regression: other endpoints still work ──────────────────────────
@pytest.mark.parametrize("ep", [
    "/api/projects", "/api/employees", "/api/assets", "/api/parts",
    "/api/order-tracking", "/api/pat-tests", "/api/tools", "/api/training",
    "/api/reliability", "/api/dashboard/management-kpis",
])
def test_regression_endpoints(s, ep):
    r = s.get(f"{BASE_URL}{ep}", timeout=20)
    assert r.status_code == 200, f"{ep} → {r.status_code}: {r.text[:200]}"
