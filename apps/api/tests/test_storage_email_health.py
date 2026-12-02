"""Tests for storage/email adapters and the health endpoint (task 2.4).

Adapters are tested with monkeypatched clients so no network is required; the
health endpoint is exercised by replacing its component checks.
"""

from __future__ import annotations

import importlib

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.email import EmailAdapter, EmailError
from app.core.storage import S3Storage, StorageError
from app.main import create_app

# `app.modules.health.router` is re-exported as an APIRouter from the package
# __init__, so import the module object explicitly for monkeypatching.
health_module = importlib.import_module("app.modules.health.router")


# --- Storage ----------------------------------------------------------------


async def test_storage_upload_returns_key(monkeypatch) -> None:
    storage = S3Storage(Settings())

    class _Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def put_object(self, **kwargs):
            assert kwargs["Bucket"] == storage.bucket
            assert kwargs["Key"] == "photos/a.jpg"

    monkeypatch.setattr(storage._session, "client", lambda **kwargs: _Client())
    assert await storage.upload("photos/a.jpg", b"data") == "photos/a.jpg"


async def test_storage_upload_wraps_errors(monkeypatch) -> None:
    storage = S3Storage(Settings())

    class _Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def put_object(self, **kwargs):
            raise RuntimeError("boom")

    monkeypatch.setattr(storage._session, "client", lambda **kwargs: _Client())
    with pytest.raises(StorageError):
        await storage.upload("x", b"data")


async def test_storage_healthcheck_false_on_error(monkeypatch) -> None:
    storage = S3Storage(Settings())

    class _Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def head_bucket(self, **kwargs):
            raise RuntimeError("down")

    monkeypatch.setattr(storage._session, "client", lambda **kwargs: _Client())
    assert await storage.healthcheck() is False


# --- Email ------------------------------------------------------------------


async def test_email_send_success(monkeypatch) -> None:
    adapter = EmailAdapter(Settings())
    sent: dict = {}

    async def fake_send(message, **kwargs):
        sent["subject"] = message["Subject"]
        sent["to"] = message["To"]

    monkeypatch.setattr("aiosmtplib.send", fake_send)
    await adapter.send("user@example.com", "Halo", "Isi")
    assert sent["subject"] == "Halo"
    assert sent["to"] == "user@example.com"


async def test_email_send_wraps_errors(monkeypatch) -> None:
    adapter = EmailAdapter(Settings())

    async def fake_send(*args, **kwargs):
        raise RuntimeError("smtp down")

    monkeypatch.setattr("aiosmtplib.send", fake_send)
    with pytest.raises(EmailError):
        await adapter.send("u@example.com", "S", "B")


async def test_email_send_safe_returns_false(monkeypatch) -> None:
    adapter = EmailAdapter(Settings())

    async def fake_send(*args, **kwargs):
        raise RuntimeError("smtp down")

    monkeypatch.setattr("aiosmtplib.send", fake_send)
    assert await adapter.send_safe("u@example.com", "S", "B") is False


# --- Health endpoint --------------------------------------------------------


def test_health_ok_when_components_up(monkeypatch) -> None:
    async def up() -> bool:
        return True

    monkeypatch.setattr(health_module, "_check_database", up)
    monkeypatch.setattr(health_module, "_check_storage", up)
    client = TestClient(create_app())
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["components"] == {"database": "ok", "storage": "ok"}


def test_health_503_when_a_component_down(monkeypatch) -> None:
    async def up() -> bool:
        return True

    async def down() -> bool:
        return False

    monkeypatch.setattr(health_module, "_check_database", up)
    monkeypatch.setattr(health_module, "_check_storage", down)
    client = TestClient(create_app())
    resp = client.get("/api/v1/health")
    assert resp.status_code == 503
    body = resp.json()
    assert body["status"] == "degraded"
    assert body["components"]["storage"] == "down"
