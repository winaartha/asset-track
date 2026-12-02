"""Response models for the readiness endpoint.

Declaring the payload as Pydantic models keeps the OpenAPI schema (and thus the
generated TypeScript client in `packages/api-client`) in sync with the actual
`GET /api/v1/health` response.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class HealthComponents(BaseModel):
    """Per-component readiness flags."""

    database: Literal["ok", "down"]
    storage: Literal["ok", "down"]


class HealthResponse(BaseModel):
    """Readiness payload returned by `GET /api/v1/health`."""

    status: Literal["ok", "degraded"]
    environment: str
    version: str
    components: HealthComponents
