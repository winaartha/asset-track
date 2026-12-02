"""Smoke tests for the FastAPI skeleton (no database required).

These verify the app boots, exposes the configured prefix, and that the
Alembic environment can load settings without a live database.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import create_app


def test_app_boots_and_uses_api_prefix() -> None:
    app = create_app()
    client = TestClient(app)
    # OpenAPI is always served; routes are mounted under the configured prefix.
    resp = client.get("/openapi.json")
    assert resp.status_code == 200
    assert app.openapi()["info"]["title"]
    # Every registered route (other than docs) sits under /api/v1.
    for route in app.routes:
        path = getattr(route, "path", "")
        if path.startswith("/api"):
            assert path.startswith("/api/v1")


def test_settings_load_without_env_file() -> None:
    from app.core.config import Settings

    settings = Settings()
    assert settings.api_v1_prefix.startswith("/")
    assert "app_user" in settings.database_url
    assert settings.migration_database_url.startswith("postgresql+psycopg")
