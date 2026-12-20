"""Smoke tests for the FastAPI skeleton (no database required).

These verify the app boots, exposes the configured prefix, resolves the repo
root correctly, and that `.env.example` is never loaded as a real env source.
"""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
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
    settings = Settings()
    assert settings.api_v1_prefix.startswith("/")
    assert "app_user" in settings.database_url
    assert settings.migration_database_url.startswith("postgresql+psycopg")


def test_repo_root_points_to_repository_root() -> None:
    # Guard against the off-by-one that pointed _REPO_ROOT at apps/.
    root = Settings().repo_root
    assert (root / "docker-compose.yml").exists(), f"unexpected repo root: {root}"
    assert (root / "package.json").exists()
    assert (root / ".env.example").exists()
    assert (root / "apps" / "api" / "pyproject.toml").exists()


def test_env_example_exists_and_is_not_used_as_env_file() -> None:
    root = Settings().repo_root
    assert (root / ".env.example").exists()

    # `.env.example` must never be treated as a settings source: it would let
    # template values override the real `.env` (and leak dev defaults).
    env_files = Settings.model_config.get("env_file")
    env_files = env_files if isinstance(env_files, (list, tuple)) else [env_files]
    resolved = [Path(p).resolve() for p in env_files if p]
    assert resolved, "expected at least one env_file entry"
    assert all(p.name != ".env.example" for p in resolved)


def test_process_env_overrides_defaults(monkeypatch) -> None:
    monkeypatch.setenv("APP_NAME", "Overridden API")
    get_settings.cache_clear()
    try:
        assert Settings().app_name == "Overridden API"
    finally:
        get_settings.cache_clear()


def test_dev_cors_allows_local_origins(monkeypatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.delenv("CORS_ALLOW_ORIGINS", raising=False)
    get_settings.cache_clear()
    try:
        client = TestClient(create_app())
        resp = client.options(
            "/api/v1/health",
            headers={
                "Origin": "http://localhost:8081",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert resp.status_code == 200
        assert resp.headers.get("access-control-allow-origin") == "*"
    finally:
        get_settings.cache_clear()
