"""Tests for CORS Access-Control-Max-Age, gzip compression, and user_profiles TTL cache."""
import gzip
import json
from unittest.mock import patch

from backend.app import create_app
from backend.auth import clear_profile_cache
from backend.models import UserProfile, db


def _make_app(monkeypatch, cors_origins="https://uni-schedule-brown.vercel.app"):
    monkeypatch.setenv("TESTING", "1")
    monkeypatch.setenv("CORS_ORIGINS", cors_origins)
    app = create_app(testing=True, database_url="sqlite:///:memory:")
    app.config["PROFILE_CACHE_IN_TESTS"] = True
    clear_profile_cache()
    return app


def test_cors_max_age_header_on_preflight_and_get(monkeypatch):
    app = _make_app(monkeypatch)
    client = app.test_client()

    opt_resp = client.options(
        "/health",
        headers={"Origin": "https://uni-schedule-brown.vercel.app"},
    )
    assert opt_resp.status_code == 204
    assert opt_resp.headers.get("Access-Control-Allow-Origin") == "https://uni-schedule-brown.vercel.app"
    assert opt_resp.headers.get("Access-Control-Max-Age") == "86400"

    get_resp = client.get(
        "/health",
        headers={"Origin": "https://uni-schedule-brown.vercel.app"},
    )
    assert get_resp.status_code == 200
    assert get_resp.headers.get("Access-Control-Max-Age") == "86400"


def test_gzip_compression_for_large_json(monkeypatch):
    app = _make_app(monkeypatch)

    @app.route("/api/_test_large_json")
    def _large_json():
        from flask import jsonify
        return jsonify({"items": [{"id": i, "label": f"Item number {i}"} for i in range(60)]})

    gzip_uid = "00000000-0000-0000-0000-000000000001"
    client = app.test_client()
    with patch("backend.auth.verify_supabase_jwt", return_value={"sub": gzip_uid, "email": "g@example.com"}):
        with app.app_context():
            db.session.add(UserProfile(id=gzip_uid, email="g@example.com", full_name="Gzip", role="admin", is_active=True))
            db.session.commit()

        resp = client.get(
            "/api/_test_large_json",
            headers={
                "Authorization": "Bearer tok",
                "Accept-Encoding": "gzip, deflate",
            },
        )
        assert resp.status_code == 200
        assert resp.headers.get("Content-Encoding") == "gzip"
        decoded = json.loads(gzip.decompress(resp.data).decode("utf-8"))
        assert len(decoded["items"]) == 60


def test_profile_cache_hit_and_invalidation_on_patch_and_delete(monkeypatch):
    app = _make_app(monkeypatch)
    client = app.test_client()
    admin_uid = "00000000-0000-0000-0000-000000000010"
    staff_uid = "00000000-0000-0000-0000-000000000020"

    with app.app_context():
        db.session.add(UserProfile(id=admin_uid, email="admin@example.com", full_name="Admin", role="admin", is_active=True))
        db.session.add(UserProfile(id=staff_uid, email="staff@example.com", full_name="Staff", role="viewer", is_active=True))
        db.session.commit()

    def fake_verify(token):
        if token == "admin-tok":
            return {"sub": admin_uid, "email": "admin@example.com"}
        return {"sub": staff_uid, "email": "staff@example.com"}

    with patch("backend.auth.verify_supabase_jwt", side_effect=fake_verify):
        # 1. Prime cache for staff_uid
        r1 = client.get("/api/me", headers={"Authorization": "bearer staff-tok"})
        assert r1.status_code == 200
        assert r1.get_json()["role"] == "viewer"

        # 2. Mutate DB directly without invalidating cache -> cache hit still returns "viewer"
        with app.app_context():
            p = db.session.get(UserProfile, staff_uid)
            p.role = "coordinator"
            db.session.commit()

        r2 = client.get("/api/me", headers={"Authorization": "Bearer staff-tok"})
        assert r2.status_code == 200
        assert r2.get_json()["role"] == "viewer"

        # 3. PATCH /api/admin/users/<staff_uid> immediately evicts cache
        patch_resp = client.patch(
            f"/api/admin/users/{staff_uid}",
            json={"role": "coordinator", "is_active": False},
            headers={"Authorization": "Bearer admin-tok"},
        )
        assert patch_resp.status_code == 200

        r3 = client.get("/api/me", headers={"Authorization": "Bearer staff-tok"})
        assert r3.status_code == 403
        assert r3.get_json()["code"] == "ACCOUNT_DEACTIVATED"

        # 4. Re-activate and then DELETE /api/admin/users/<staff_uid> -> cache evicted immediately
        client.patch(
            f"/api/admin/users/{staff_uid}",
            json={"is_active": True},
            headers={"Authorization": "Bearer admin-tok"},
        )
        assert client.get("/api/me", headers={"Authorization": "Bearer staff-tok"}).status_code == 200

        del_resp = client.delete(
            f"/api/admin/users/{staff_uid}",
            headers={"Authorization": "Bearer admin-tok"},
        )
        assert del_resp.status_code == 200
        assert del_resp.get_json()["deleted"] is True

        # Subsequent /api/me recreates default viewer (not stale cached admin/coordinator)
        r4 = client.get("/api/me", headers={"Authorization": "Bearer staff-tok"})
        assert r4.status_code == 200
        assert r4.get_json()["role"] == "viewer"
