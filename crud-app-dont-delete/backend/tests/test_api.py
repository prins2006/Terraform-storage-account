import os
from pathlib import Path
import sys
import tempfile

from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def _make_backend_env(db_path: Path, internal_use: bool = False) -> dict[str, str]:
    return {
        "DATABASE_URL": f"sqlite:///{db_path}",
        "JWT_SECRET_KEY": "test-jwt-secret-key-at-least-32-chars",
        "ADMIN_EMAIL": "admin@test.local",
        "ADMIN_PASSWORD": "StrongAdminPassword123!",
        "CORS_ORIGINS": "http://localhost:5173,https://app.example.com",
        "INTERNAL_SERVICE_USE": "true" if internal_use else "false",
        "SEED_SAMPLE_DATA": "true",
    }


def test_settings_require_internal_service_config_when_enabled():
    from app.config import Settings

    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            jwt_secret_key="a-very-strong-secret-key",
            admin_email="admin@test.local",
            admin_password="StrongPassword123!",
            internal_service_use=True,
        )

    settings = Settings(
        _env_file=None,
        jwt_secret_key="a-very-strong-secret-key",
        admin_email="admin@test.local",
        admin_password="StrongPassword123!",
        **{"internal-service-use": "true"},
        internal_service_url="http://internal:8001/",
        internal_service_api_key="super-secret-key",
    )
    assert settings.internal_service_use is True
    assert settings.internal_service_url == "http://internal:8001"
    assert settings.service_mode == "internal-service"


def test_settings_reject_wildcard_cors_and_normalize_postgres_url():
    from app.config import Settings

    settings = Settings(
        _env_file=None,
        jwt_secret_key="a-very-strong-secret-key",
        admin_email="admin@test.local",
        admin_password="StrongPassword123!",
        database_url="postgres://user:pass@rds.example.com:5432/anivault",
    )
    assert settings.resolved_database_url().startswith("postgresql+psycopg://")
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            jwt_secret_key="a-very-strong-secret-key",
            admin_email="admin@test.local",
            admin_password="StrongPassword123!",
            cors_origins="*",
        )


def test_solo_mode_auth_rbac_cors_and_crud():
    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "solo.db"
        env = _make_backend_env(db_path, internal_use=False)
        for key, value in env.items():
            os.environ[key] = value
        os.environ.pop("INTERNAL_SERVICE_URL", None)
        os.environ.pop("INTERNAL_SERVICE_API_KEY", None)

        from app import config, main

        config.get_settings.cache_clear()
        with TestClient(main.app) as client:
            health = client.get("/api/health")
            assert health.status_code == 200
            assert health.json()["mode"] == "solo"
            assert health.json()["internal_service_use"] is False

            ready = client.get("/api/ready")
            assert ready.status_code == 200
            assert ready.json()["internal_service"] == "disabled"

            internal_health = client.get("/api/internal/health")
            assert internal_health.status_code == 200
            assert internal_health.json()["status"] == "disabled"
            assert internal_health.json()["internal_service_use"] is False

            preflight = client.options(
                "/api/anime",
                headers={
                    "Origin": "https://app.example.com",
                    "Access-Control-Request-Method": "GET",
                    "Access-Control-Request-Headers": "Authorization",
                },
            )
            assert preflight.headers.get("access-control-allow-origin") == "https://app.example.com"

            blocked = client.options(
                "/api/anime",
                headers={
                    "Origin": "https://evil.example.com",
                    "Access-Control-Request-Method": "GET",
                },
            )
            assert "access-control-allow-origin" not in blocked.headers

            assert client.get("/api/anime").status_code == 401
            assert client.get("/api/anime/stats").status_code == 401
            assert client.get("/api/users").status_code == 401
            assert client.post("/api/anime", json={}).status_code == 401

            bad_token = {"Authorization": "Bearer not-a-real-jwt"}
            assert client.get("/api/anime", headers=bad_token).status_code == 401

            assert client.post("/api/auth/register", json={}).status_code == 404

            admin_login = client.post(
                "/api/auth/login",
                json={"email": "admin@test.local", "password": "StrongAdminPassword123!"},
            )
            assert admin_login.status_code == 200
            admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
            assert admin_login.json()["user"]["role"] == "admin"

            from app import database, models, security

            with database.get_session_factory()() as db:
                db.add(
                    models.User(
                        email="member@test.local",
                        display_name="Member One",
                        password_hash=security.hash_password("MemberPassword123!"),
                        role="user",
                    )
                )
                db.commit()

            member_login = client.post(
                "/api/auth/login",
                json={"email": "member@test.local", "password": "MemberPassword123!"},
            )
            assert member_login.status_code == 200
            assert member_login.json()["user"]["role"] == "user"
            user_headers = {"Authorization": f"Bearer {member_login.json()['access_token']}"}

            assert client.get("/api/users", headers=user_headers).status_code == 403
            users_admin = client.get("/api/users", headers=admin_headers)
            assert users_admin.status_code == 200
            assert len(users_admin.json()) == 2

            initial_list = client.get("/api/anime", headers=user_headers)
            assert initial_list.status_code == 200
            seeded_id = initial_list.json()[0]["id"]

            assert (
                client.patch(
                    f"/api/anime/{seeded_id}",
                    headers=user_headers,
                    json={"title": "Unauthorized Edit"},
                ).status_code
                == 403
            )
            assert client.delete(f"/api/anime/{seeded_id}", headers=user_headers).status_code == 403

            bad_cover = client.post(
                "/api/anime",
                headers=user_headers,
                json={
                    "title": "XSS Check",
                    "studio": "Test",
                    "genre": "Action",
                    "release_year": 2024,
                    "episodes": 12,
                    "cover_url": "javascript:alert(1)",
                },
            )
            assert bad_cover.status_code == 422

            proto_rel_cover = client.post(
                "/api/anime",
                headers=user_headers,
                json={
                    "title": "Proto Relative Check",
                    "studio": "Test",
                    "genre": "Action",
                    "release_year": 2024,
                    "episodes": 12,
                    "cover_url": "//evil.example.com/a.png",
                },
            )
            assert proto_rel_cover.status_code == 422

            created = client.post(
                "/api/anime",
                headers=user_headers,
                json={
                    "title": "Samurai Champloo",
                    "japanese_title": "サムライチャンプルー",
                    "studio": "Manglobe",
                    "genre": "Action",
                    "release_year": 2004,
                    "episodes": 26,
                    "status": "completed",
                    "rating": 8.9,
                    "synopsis": "Hip-hop samurai road trip.",
                    "accent_theme": "vermilion",
                    "cover_url": "/covers/cowboy-bebop.png",
                },
            )
            assert created.status_code == 201
            entry_id = created.json()["id"]

            updated = client.patch(
                f"/api/anime/{entry_id}",
                headers=user_headers,
                json={"rating": 9.3, "status": "watching"},
            )
            assert updated.status_code == 200
            assert updated.json()["rating"] == 9.3
            assert updated.json()["status"] == "watching"

            stats = client.get("/api/anime/stats", headers=user_headers)
            assert stats.status_code == 200
            assert stats.json()["total"] == 7

            deleted = client.delete(f"/api/anime/{entry_id}", headers=admin_headers)
            assert deleted.status_code == 204
            assert client.get(f"/api/anime/{entry_id}", headers=admin_headers).status_code == 404
