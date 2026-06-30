"""Iteration 8 (Phase 3) tests:
- Custom Fields CRUD + validation + admin gating
- Custom field value persistence on assets (extra='allow')
- Pagination + search on /api/assets and /api/work-orders
- Chat file attachment fields
- Chat @mention parsing + notification
- Chat search endpoint
"""
import os
import io
import time
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "http://localhost:8001").rstrip("/")
ADMIN_EMAIL = "admin@glensol.com"
ADMIN_PASSWORD = "Admin@123"


@pytest.fixture(scope="module")
def admin_session():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"Admin login failed: {r.status_code} {r.text}"
    return s


# ---------- CUSTOM FIELDS CRUD ----------

class TestCustomFieldsCRUD:
    field_name = "test_loc"

    def test_a_create(self, admin_session):
        # idempotent cleanup
        admin_session.delete(f"{BASE_URL}/api/custom-fields/asset/{self.field_name}")
        r = admin_session.post(f"{BASE_URL}/api/custom-fields/asset", json={
            "field_name": self.field_name, "field_label": "Test Location",
            "field_type": "text", "order": 50, "required": False, "visible_in_list": True
        })
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["field_name"] == self.field_name
        assert d["field_label"] == "Test Location"
        assert d["resource_type"] == "asset"

    def test_b_list_includes(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/custom-fields/asset")
        assert r.status_code == 200
        names = [f["field_name"] for f in r.json()]
        assert self.field_name in names

    def test_c_list_grouped(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/custom-fields")
        assert r.status_code == 200
        data = r.json()
        assert "asset" in data
        assert any(f["field_name"] == self.field_name for f in data["asset"])

    def test_d_update(self, admin_session):
        r = admin_session.put(f"{BASE_URL}/api/custom-fields/asset/{self.field_name}",
                              json={"field_label": "Updated"})
        assert r.status_code == 200, r.text
        assert r.json()["field_label"] == "Updated"

    def test_e_reorder(self, admin_session):
        r = admin_session.post(f"{BASE_URL}/api/custom-fields/asset/reorder",
                               json={"field_names": [self.field_name]})
        assert r.status_code == 200

    def test_f_invalid_resource(self, admin_session):
        r = admin_session.post(f"{BASE_URL}/api/custom-fields/badtype", json={
            "field_name": "x", "field_label": "x"})
        assert r.status_code == 400

    def test_g_invalid_type(self, admin_session):
        r = admin_session.post(f"{BASE_URL}/api/custom-fields/asset", json={
            "field_name": "bad_t", "field_label": "X", "field_type": "blob"})
        assert r.status_code == 400

    def test_h_invalid_name(self, admin_session):
        r = admin_session.post(f"{BASE_URL}/api/custom-fields/asset", json={
            "field_name": "Test Field", "field_label": "X"})
        assert r.status_code == 400

    def test_i_reserved(self, admin_session):
        r = admin_session.post(f"{BASE_URL}/api/custom-fields/asset", json={
            "field_name": "id", "field_label": "X"})
        assert r.status_code == 400

    def test_j_non_admin_forbidden(self, admin_session):
        # use unauthenticated session
        anon = requests.Session()
        r = anon.post(f"{BASE_URL}/api/custom-fields/asset", json={
            "field_name": "any_x", "field_label": "x"})
        assert r.status_code in (401, 403)

    def test_zz_delete(self, admin_session):
        r = admin_session.delete(f"{BASE_URL}/api/custom-fields/asset/{self.field_name}")
        assert r.status_code == 200


# ---------- VALUE PERSISTENCE ----------

class TestCustomFieldValuePersistence:
    field_name = "test_loc_persist"

    def test_a_setup_field(self, admin_session):
        admin_session.delete(f"{BASE_URL}/api/custom-fields/asset/{self.field_name}")
        r = admin_session.post(f"{BASE_URL}/api/custom-fields/asset", json={
            "field_name": self.field_name, "field_label": "Persist Test",
            "field_type": "text", "order": 60})
        assert r.status_code == 200

    def test_b_put_asset_with_custom(self, admin_session):
        # First check PUMP-001 exists
        r = admin_session.get(f"{BASE_URL}/api/assets/PUMP-001")
        assert r.status_code == 200, "PUMP-001 not seeded"
        existing = r.json()
        payload = {**{k: v for k, v in existing.items() if k != "_id"},
                   self.field_name: "Warehouse A"}
        r = admin_session.put(f"{BASE_URL}/api/assets/PUMP-001", json=payload)
        assert r.status_code == 200, r.text

    def test_c_get_returns_custom_value(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/assets/PUMP-001")
        assert r.status_code == 200
        d = r.json()
        assert d.get(self.field_name) == "Warehouse A", f"Got: {d.get(self.field_name)}"

    def test_zz_cleanup(self, admin_session):
        # remove custom value from asset
        r = admin_session.get(f"{BASE_URL}/api/assets/PUMP-001")
        existing = r.json()
        payload = {k: v for k, v in existing.items() if k not in ("_id", self.field_name)}
        admin_session.put(f"{BASE_URL}/api/assets/PUMP-001", json=payload)
        admin_session.delete(f"{BASE_URL}/api/custom-fields/asset/{self.field_name}")


# ---------- PAGINATION ----------

class TestPagination:
    def test_assets_flat_array_no_params(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/assets")
        assert r.status_code == 200
        d = r.json()
        assert isinstance(d, list), "should be flat array when no params"

    def test_assets_paged(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/assets?paged=1&skip=0&limit=5")
        assert r.status_code == 200
        d = r.json()
        assert isinstance(d, dict)
        assert "items" in d and "total" in d and "skip" in d and "limit" in d
        assert d["skip"] == 0 and d["limit"] == 5
        assert len(d["items"]) <= 5
        assert isinstance(d["total"], int)

    def test_assets_paged_search(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/assets?paged=1&skip=0&limit=50&q=pump")
        assert r.status_code == 200
        d = r.json()
        # all returned items should match 'pump' in some field (case-insensitive)
        for it in d["items"]:
            blob = " ".join(str(v) for v in it.values() if isinstance(v, (str, int, float))).lower()
            assert "pump" in blob

    def test_assets_paged_skip_beyond(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/assets?paged=1&skip=100000&limit=5")
        assert r.status_code == 200
        d = r.json()
        assert d["items"] == []

    def test_work_orders_flat(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/work-orders")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_work_orders_paged(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/work-orders?paged=1&skip=0&limit=3")
        assert r.status_code == 200
        d = r.json()
        assert isinstance(d, dict)
        assert "items" in d and "total" in d


# ---------- CHAT FILE ATTACHMENT ----------

class TestChatFileAttachment:
    file_id = None

    def test_a_upload_file(self, admin_session):
        files = {"file": ("test.txt", io.BytesIO(b"TEST_iter8 content"), "text/plain")}
        data = {"resource_type": "chat", "resource_id": "test-thread"}
        r = admin_session.post(f"{BASE_URL}/api/files/upload", files=files, data=data)
        assert r.status_code == 200, r.text
        j = r.json()
        # find file_id field
        fid = j.get("file_id") or j.get("id") or j.get("_id")
        assert fid, f"No file id in: {j}"
        TestChatFileAttachment.file_id = fid

    def test_b_send_chat_with_file(self, admin_session):
        r = admin_session.post(f"{BASE_URL}/api/chat/send", json={
            "to_role": "Admin",
            "body": "TEST_iter8 with file",
            "file_id": TestChatFileAttachment.file_id,
            "file_name": "test.txt",
            "file_type": "text/plain"
        })
        assert r.status_code == 200, r.text
        d = r.json()
        # check file_id present in returned message either at top-level or in message
        msg = d.get("message") or d
        thread_id = d.get("thread_id") or msg.get("thread_id") or "role::admin"
        # Fetch via messages endpoint to verify persistence
        r2 = admin_session.get(f"{BASE_URL}/api/chat/thread/{thread_id}/messages")
        assert r2.status_code == 200
        msgs = r2.json()
        if isinstance(msgs, dict):
            msgs = msgs.get("messages", [])
        found = [m for m in msgs if m.get("file_id") == TestChatFileAttachment.file_id]
        assert found, "Message with file_id not found in thread"
        assert found[-1].get("file_name") == "test.txt"

    def test_zz_cleanup(self, admin_session):
        # clean chat messages with TEST_iter8
        # rely on next test_zz; chat router may not expose delete. Best-effort:
        pass


# ---------- CHAT @MENTION ----------

class TestChatMention:
    def test_a_send_with_mentions(self, admin_session):
        r = admin_session.post(f"{BASE_URL}/api/chat/send", json={
            "to_role": "Manager",
            "body": "TEST_iter8 hey @admin@glensol.com and @Manager please review"
        })
        assert r.status_code == 200, r.text
        d = r.json()
        msg = d.get("message") or d
        thread_id = d.get("thread_id") or msg.get("thread_id") or "role::manager"
        r2 = admin_session.get(f"{BASE_URL}/api/chat/thread/{thread_id}/messages")
        assert r2.status_code == 200
        msgs = r2.json()
        if isinstance(msgs, dict):
            msgs = msgs.get("messages", [])
        target = [m for m in msgs if "TEST_iter8 hey" in m.get("body", "")]
        assert target, "Mention message not found"
        mentions = target[-1].get("mentions", [])
        assert "admin@glensol.com" in mentions
        assert "Manager" in mentions

    def test_b_mention_notification(self, admin_session):
        # Send to a non-self user with a mention; verify notification persisted in DB
        target_email = "tech_i3_006bab@example.com"
        body = f"TEST_iter8_mention2 ping @{target_email} please review"
        r = admin_session.post(f"{BASE_URL}/api/chat/send", json={
            "to_user": target_email, "body": body
        })
        assert r.status_code == 200, r.text
        d = r.json()
        msg = d.get("message") or d
        assert target_email in (msg.get("mentions") or d.get("mentions") or [])

        # Verify via Mongo directly that a chat_mention notification exists for that user
        import asyncio
        from motor.motor_asyncio import AsyncIOMotorClient
        mongo_url = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
        db_name = os.environ.get("DB_NAME", "test_database")

        async def _check():
            client = AsyncIOMotorClient(mongo_url)
            db = client[db_name]
            n = await db.notifications.find_one({
                "user_email": target_email, "type": "chat_mention"
            }, sort=[("created_at", -1)])
            client.close()
            return n

        n = asyncio.get_event_loop().run_until_complete(_check())
        assert n is not None, "No chat_mention notification created"
        assert "mentioned" in (n.get("title", "").lower())

        # Cleanup mention notification
        async def _clean():
            client = AsyncIOMotorClient(mongo_url)
            db = client[db_name]
            await db.notifications.delete_many({
                "user_email": target_email, "type": "chat_mention",
                "message": {"$regex": "TEST_iter8"}
            })
            client.close()
        asyncio.get_event_loop().run_until_complete(_clean())


# ---------- CHAT SEARCH ----------

class TestChatSearch:
    suffixes = ["alpha", "beta", "gamma"]

    def test_a_seed(self, admin_session):
        for s in self.suffixes:
            r = admin_session.post(f"{BASE_URL}/api/chat/send", json={
                "to_role": "Admin",
                "body": f"TEST_iter8_search_{s}"
            })
            assert r.status_code == 200
        time.sleep(0.3)

    def test_b_search_alpha(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/chat/search?q=TEST_iter8_search_alpha")
        assert r.status_code == 200
        d = r.json()
        items = d if isinstance(d, list) else d.get("items", d.get("messages", []))
        assert len(items) >= 1
        assert all("alpha" in m.get("body", "") for m in items)

    def test_c_search_broad(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/chat/search?q=TEST_iter8_search")
        assert r.status_code == 200
        d = r.json()
        items = d if isinstance(d, list) else d.get("items", d.get("messages", []))
        bodies = [m.get("body", "") for m in items]
        for s in self.suffixes:
            assert any(s in b for b in bodies), f"missing {s}"

    def test_d_search_short_query(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/chat/search?q=a")
        assert r.status_code == 200
        d = r.json()
        items = d if isinstance(d, list) else d.get("items", d.get("messages", []))
        assert items == [] or len(items) == 0
