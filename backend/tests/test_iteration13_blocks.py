"""Iteration 13 — Blocks 1,2,4,5 (Users+SuperAdmin, Settings, WO sub-asset, Dashboard).
Backend tests using requests session with HttpOnly cookie auth.
"""
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://facility-manager-47.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

ADMIN_EMAIL = "admin@glensol.com"
ADMIN_PASSWORD = "Admin@123"


@pytest.fixture(scope="module")
def admin_session():
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}, timeout=30)
    assert r.status_code == 200, f"Admin login failed: {r.status_code} {r.text}"
    return s


# ─────────────────── Block 1 — Auth /me + super-admin ───────────────────
class TestAuthMe:
    def test_me_returns_is_super_admin_true(self, admin_session):
        r = admin_session.get(f"{API}/auth/me", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert data.get("is_super_admin") is True, f"Expected is_super_admin=True, got: {data}"
        assert "employee" in data or data.get("employee_id") is None  # employee field optional


# ─────────────────── Block 1 — Users + employees-for-linking ───────────────────
class TestUsersBlock:
    def test_list_users_has_employee_snapshot_field(self, admin_session):
        r = admin_session.get(f"{API}/users", timeout=15)
        assert r.status_code == 200
        users = r.json()
        assert isinstance(users, list) and len(users) > 0
        # super-admin must exist
        admins = [u for u in users if u.get("is_super_admin")]
        assert len(admins) >= 1
        # employee field is optional but if employee_id set, must have snapshot
        for u in users:
            if u.get("employee_id"):
                assert "employee" in u

    def test_employees_for_linking(self, admin_session):
        r = admin_session.get(f"{API}/users/employees-for-linking", timeout=15)
        assert r.status_code == 200, r.text
        emps = r.json()
        assert isinstance(emps, list)
        if emps:
            assert "already_linked" in emps[0]
            assert "employee_id" in emps[0]

    def test_create_user_with_employee_link(self, admin_session):
        # Find an unlinked employee
        emps = admin_session.get(f"{API}/users/employees-for-linking").json()
        unlinked = [e for e in emps if not e.get("already_linked")]
        if not unlinked:
            pytest.skip("No unlinked employee available")
        target_emp = unlinked[0]
        email = f"TEST_linked_{int(time.time())}@example.com"
        payload = {
            "email": email,
            "password": "TestPass@123",
            "first_name": "Test",
            "last_name": "Linked",
            "role": "Technician",
            "employee_id": target_emp["employee_id"],
        }
        r = admin_session.post(f"{API}/users", json=payload, timeout=15)
        assert r.status_code == 200, r.text
        created = r.json()
        assert created["employee_id"] == target_emp["employee_id"]
        # Now GET list and confirm employee snapshot present
        users = admin_session.get(f"{API}/users").json()
        match = next((u for u in users if u["email"] == email), None)
        assert match is not None
        assert match.get("employee") is not None
        assert match["employee"]["employee_id"] == target_emp["employee_id"]
        # cleanup
        admin_session.delete(f"{API}/users/{match['_id']}")


# ─────────────────── Block 1 — Safeguards on Super-Admin ───────────────────
class TestSuperAdminSafeguards:
    def _sa_id(self, s):
        users = s.get(f"{API}/users").json()
        sa = next((u for u in users if u.get("is_super_admin")), None)
        assert sa is not None
        return sa["_id"]

    def test_cannot_demote_super_admin(self, admin_session):
        sa_id = self._sa_id(admin_session)
        r = admin_session.put(f"{API}/users/{sa_id}", json={"role": "Technician"}, timeout=15)
        assert r.status_code == 400
        assert "Super-Admin" in r.text

    def test_cannot_deactivate_super_admin(self, admin_session):
        sa_id = self._sa_id(admin_session)
        r = admin_session.put(f"{API}/users/{sa_id}", json={"status": "Deactivated"}, timeout=15)
        assert r.status_code == 400

    def test_cannot_delete_super_admin(self, admin_session):
        sa_id = self._sa_id(admin_session)
        r = admin_session.delete(f"{API}/users/{sa_id}", timeout=15)
        assert r.status_code == 400


# ─────────────────── Block 2 — Settings access control ───────────────────
class TestSettingsAccess:
    @pytest.fixture(scope="class")
    def tech_session(self, admin_session):
        # Create a Technician test user
        email = f"TEST_tech_{int(time.time())}@example.com"
        pw = "TestPass@123"
        r = admin_session.post(f"{API}/users", json={
            "email": email, "password": pw, "first_name": "T", "last_name": "Tech",
            "role": "Technician"
        })
        assert r.status_code == 200, r.text
        uid = r.json()["_id"]
        s = requests.Session()
        lr = s.post(f"{API}/auth/login", json={"email": email, "password": pw})
        assert lr.status_code == 200
        yield s
        # cleanup
        admin_session.delete(f"{API}/users/{uid}")

    def test_technician_cannot_update_branding(self, tech_session):
        r = tech_session.put(f"{API}/settings/branding", json={"site_name": "Hacked"}, timeout=15)
        assert r.status_code == 403
        assert "Super-Admin" in r.text

    def test_technician_cannot_update_menu_order(self, tech_session):
        r = tech_session.put(f"{API}/settings/menu-order", json={"order": []}, timeout=15)
        assert r.status_code == 403

    def test_technician_can_read_menu_order(self, tech_session):
        r = tech_session.get(f"{API}/settings/menu-order", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert "menus" in data
        assert isinstance(data["menus"], list)
        assert len(data["menus"]) >= 13


# ─────────────────── Block 2 — Menu order resolved payload ───────────────────
class TestMenuOrder:
    def test_get_returns_resolved_menus(self, admin_session):
        r = admin_session.get(f"{API}/settings/menu-order", timeout=15)
        assert r.status_code == 200
        data = r.json()
        for key in ("order", "hidden", "labels", "icons", "custom", "menus"):
            assert key in data, f"Missing key {key}"
        assert len(data["menus"]) >= 13
        for m in data["menus"]:
            assert "path" in m and "label" in m and "icon" in m and "hidden" in m

    def test_put_accepts_labels_and_icons(self, admin_session):
        # First get current
        before = admin_session.get(f"{API}/settings/menu-order").json()
        original_order = before["order"]
        # Build update with custom labels and icons
        payload = {
            "order": original_order,
            "hidden": [],
            "labels": {"/": "Home Dash"},
            "icons": {"/": "ChartBar"},
        }
        r = admin_session.put(f"{API}/settings/menu-order", json=payload, timeout=15)
        assert r.status_code == 200, r.text
        # Verify on GET
        after = admin_session.get(f"{API}/settings/menu-order").json()
        dash = next((m for m in after["menus"] if m["path"] == "/"), None)
        assert dash is not None
        assert dash["label"] == "Home Dash", f"Label not persisted: {dash}"
        assert dash["icon"] == "ChartBar", f"Icon not persisted: {dash}"
        # Restore (no labels/icons)
        admin_session.put(f"{API}/settings/menu-order", json={"order": original_order, "hidden": [], "labels": {}, "icons": {}})


# ─────────────────── Block 1 — Transfer Super-Admin ───────────────────
class TestTransferSuperAdmin:
    def test_transfer_and_restore(self, admin_session):
        # Create a temp Admin user, transfer, then transfer back
        users_before = admin_session.get(f"{API}/users").json()
        original_sa = next(u for u in users_before if u.get("is_super_admin"))

        temp_email = f"TEST_sa_target_{int(time.time())}@example.com"
        temp_pw = "TestPass@123"
        r = admin_session.post(f"{API}/users", json={
            "email": temp_email, "password": temp_pw, "first_name": "Trg", "last_name": "User",
            "role": "Management"
        })
        assert r.status_code == 200
        target_id = r.json()["_id"]

        try:
            # Transfer to target
            tr = admin_session.post(f"{API}/users/transfer-super-admin", json={"target_user_id": target_id})
            assert tr.status_code == 200, tr.text
            assert tr.json().get("new_super_admin") == temp_email.lower()

            # Confirm — old admin no longer super and target is super + Admin role
            users_after = admin_session.get(f"{API}/users").json()
            sa_now = next(u for u in users_after if u.get("is_super_admin"))
            assert sa_now["email"] == temp_email.lower()
            assert sa_now["role"] == "Admin"
            old = next(u for u in users_after if u["_id"] == original_sa["_id"])
            assert not old.get("is_super_admin")

            # Old super-admin (admin@glensol.com) should now get 403 on settings PUT
            r403 = admin_session.put(f"{API}/settings/menu-order", json={"order": [], "hidden": []})
            assert r403.status_code == 403, f"Expected 403, got {r403.status_code}"

            # Transfer back — need to log in as target
            ts = requests.Session()
            tlog = ts.post(f"{API}/auth/login", json={"email": temp_email, "password": temp_pw})
            assert tlog.status_code == 200
            back = ts.post(f"{API}/users/transfer-super-admin", json={"target_user_id": original_sa["_id"]})
            assert back.status_code == 200, back.text
        finally:
            # Re-login as admin (cookies still valid) and cleanup target
            # Make sure original admin has SA again
            users_final = admin_session.get(f"{API}/users").json()
            sa_final = next(u for u in users_final if u.get("is_super_admin"))
            assert sa_final["email"] == ADMIN_EMAIL, f"Super-admin not restored: {sa_final['email']}"
            admin_session.delete(f"{API}/users/{target_id}")


# ─────────────────── Sanity: existing modules still load ───────────────────
class TestSanityModules:
    @pytest.mark.parametrize("path", [
        "/projects", "/employees", "/assets", "/work-orders",
        "/parts", "/order-tracking", "/pat-tests", "/tools",
        "/training", "/reliability",
    ])
    def test_module_get(self, admin_session, path):
        r = admin_session.get(f"{API}{path}", timeout=20)
        assert r.status_code == 200, f"{path} → {r.status_code}"
        assert isinstance(r.json(), list)
