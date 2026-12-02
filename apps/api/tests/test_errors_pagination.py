"""Tests for the standardized error envelope and pagination (task 2.3)."""

from __future__ import annotations

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient

from app.core.errors import AppError, NotFoundError, install_error_handlers
from app.core.pagination import (
    MAX_PAGE_SIZE,
    PaginatedResponse,
    PaginationParams,
    pagination_params,
)
from app.main import create_app


@pytest.fixture
def client() -> TestClient:
    app = create_app()

    @app.get("/_test/not-found")
    async def _not_found() -> None:
        raise NotFoundError()

    @app.get("/_test/app-error")
    async def _app_error() -> None:
        raise AppError("khusus", code="SPECIAL", status_code=418, details={"x": 1})

    @app.get("/_test/boom")
    async def _boom() -> None:
        raise RuntimeError("kaboom")

    @app.get("/_test/validate")
    async def _validate(n: int) -> dict[str, int]:
        return {"n": n}

    @app.get("/_test/list")
    async def _list(params: PaginationParams = Depends(pagination_params)):
        return params

    install_error_handlers(app)
    return TestClient(app, raise_server_exceptions=False)


def _assert_envelope(body: dict, code: str) -> None:
    assert set(body) == {"error"}
    assert set(body["error"]) == {"code", "message", "details"}
    assert body["error"]["code"] == code
    assert isinstance(body["error"]["message"], str) and body["error"]["message"]


def test_domain_error_envelope(client: TestClient) -> None:
    resp = client.get("/_test/not-found")
    assert resp.status_code == 404
    _assert_envelope(resp.json(), "NOT_FOUND")


def test_custom_app_error_envelope(client: TestClient) -> None:
    resp = client.get("/_test/app-error")
    assert resp.status_code == 418
    body = resp.json()
    _assert_envelope(body, "SPECIAL")
    assert body["error"]["details"] == {"x": 1}


def test_http_exception_envelope(client: TestClient) -> None:
    resp = client.get("/_no_such_route")
    assert resp.status_code == 404
    _assert_envelope(resp.json(), "NOT_FOUND")


def test_validation_error_envelope(client: TestClient) -> None:
    resp = client.get("/_test/validate")
    assert resp.status_code == 422
    body = resp.json()
    _assert_envelope(body, "VALIDATION_ERROR")
    fields = body["error"]["details"]["fields"]
    assert any(f["field"] == "n" for f in fields)


def test_unexpected_error_envelope(client: TestClient) -> None:
    resp = client.get("/_test/boom")
    assert resp.status_code == 500
    _assert_envelope(resp.json(), "INTERNAL_ERROR")


def test_pagination_defaults(client: TestClient) -> None:
    body = client.get("/_test/list").json()
    assert body["limit"] == 20
    assert body["offset"] == 0


def test_pagination_rejects_limit_over_max(client: TestClient) -> None:
    resp = client.get(f"/_test/list?limit={MAX_PAGE_SIZE + 1}")
    assert resp.status_code == 422
    _assert_envelope(resp.json(), "VALIDATION_ERROR")


def test_pagination_accepts_max_boundary(client: TestClient) -> None:
    resp = client.get(f"/_test/list?limit={MAX_PAGE_SIZE}")
    assert resp.status_code == 200
    assert resp.json()["limit"] == MAX_PAGE_SIZE


def test_paginated_response_helpers() -> None:
    page = PaginatedResponse[int](items=[1, 2], total=5, limit=2, offset=0)
    assert page.has_more is True
    last = PaginatedResponse[int](items=[5], total=5, limit=2, offset=4)
    assert last.has_more is False


def test_page_property() -> None:
    assert PaginationParams(limit=10, offset=20).page == 3
