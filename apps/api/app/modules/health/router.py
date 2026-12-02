"""System readiness endpoint.

Verifies connectivity to core services (PostgreSQL, object storage) and returns
`200 OK` with per-component status when all are ready, or `503` when any core
component is down. Kept intentionally dependency-light so it can be used by
container healthchecks and uptime monitors.
"""

from __future__ import annotations

from fastapi import APIRouter, status
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import get_settings
from app.core.database import engine
from app.core.storage import S3Storage
from app.modules.health.schemas import HealthResponse

router = APIRouter(tags=["health"])


async def _check_database() -> bool:
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:  # noqa: BLE001 - any failure means "not ready"
        return False


async def _check_storage() -> bool:
    return await S3Storage().healthcheck()


@router.get(
    "/health",
    response_model=HealthResponse,
    responses={status.HTTP_503_SERVICE_UNAVAILABLE: {"model": HealthResponse}},
)
async def health() -> JSONResponse:
    """Return readiness of core components."""
    settings = get_settings()
    db_ok, storage_ok = await _check_database(), await _check_storage()
    components = {
        "database": "ok" if db_ok else "down",
        "storage": "ok" if storage_ok else "down",
    }
    ready = all(components[c] == "ok" for c in components)
    body = {
        "status": "ok" if ready else "degraded",
        "environment": settings.environment,
        "version": "0.1.0",
        "components": components,
    }
    code = status.HTTP_200_OK if ready else status.HTTP_503_SERVICE_UNAVAILABLE
    return JSONResponse(status_code=code, content=body)
