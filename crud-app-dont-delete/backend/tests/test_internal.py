import os
from pathlib import Path
import sys
import tempfile
import uuid

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def test_internal_service_api_key_and_ownership():
    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "internal.db"
        os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
        os.environ["INTERNAL_SERVICE_API_KEY"] = "shared-test-internal-key"

        from app import config, database, internal_main, models

        config.get_internal_settings.cache_clear()
        with TestClient(internal_main.app) as client:
            assert client.get("/health").status_code == 200
            assert client.get("/ready").status_code == 200
            assert client.get("/internal/health").status_code == 401
            assert (
                client.get(
                    "/internal/health",
                    headers={"X-Internal-API-Key": "wrong-key"},
                ).status_code
                == 403
            )
            ok_health = client.get(
                "/internal/health",
                headers={"X-Internal-API-Key": "shared-test-internal-key"},
            )
            assert ok_health.status_code == 200
            assert ok_health.json()["database"] == "connected"

            assert client.get("/internal/anime").status_code == 401
            assert (
                client.get(
                    "/internal/anime",
                    headers={"X-Internal-API-Key": "wrong-key"},
                ).status_code
                == 403
            )

            user_id = uuid.uuid4()
            other_user_id = uuid.uuid4()
            with database.get_session_factory()() as db:
                db.add(
                    models.User(
                        id=user_id,
                        email="owner@test.local",
                        display_name="Owner",
                        password_hash="hash",
                        role="user",
                    )
                )
                db.add(
                    models.User(
                        id=other_user_id,
                        email="other@test.local",
                        display_name="Other",
                        password_hash="hash",
                        role="user",
                    )
                )
                db.commit()

            api_headers = {"X-Internal-API-Key": "shared-test-internal-key"}
            owner_headers = {
                **api_headers,
                "X-User-Id": str(user_id),
                "X-User-Role": "user",
            }
            other_headers = {
                **api_headers,
                "X-User-Id": str(other_user_id),
                "X-User-Role": "user",
            }
            admin_headers = {
                **api_headers,
                "X-User-Id": str(other_user_id),
                "X-User-Role": "admin",
            }

            created = client.post(
                "/internal/anime",
                headers=owner_headers,
                json={
                    "title": "Pluto",
                    "studio": "Studio M2",
                    "genre": "Sci-Fi",
                    "release_year": 2023,
                    "episodes": 8,
                    "status": "completed",
                    "rating": 8.8,
                },
            )
            assert created.status_code == 201
            entry_id = created.json()["id"]

            assert (
                client.patch(
                    f"/internal/anime/{entry_id}",
                    headers=other_headers,
                    json={"title": "Nope"},
                ).status_code
                == 403
            )
            assert (
                client.delete(
                    f"/internal/anime/{entry_id}",
                    headers=other_headers,
                ).status_code
                == 403
            )

            stats = client.get("/internal/anime/stats", headers=api_headers)
            assert stats.status_code == 200
            assert stats.json()["total"] == 1

            assert (
                client.delete(
                    f"/internal/anime/{entry_id}",
                    headers=admin_headers,
                ).status_code
                == 204
            )
