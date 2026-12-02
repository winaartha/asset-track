"""FastAPI application entrypoint.

Run locally:  uvicorn app.main:app --reload --app-dir apps/api
(or `npm run dev:api` from the repo root).
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.core.config import get_settings
from app.core.database import dispose_engine
from app.core.errors import install_error_handlers
from app.modules import api_router


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Manage application startup/shutdown resources."""
    yield
    await dispose_engine()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
    )
    app.include_router(api_router, prefix=settings.api_v1_prefix)
    install_error_handlers(app)
    return app


app = create_app()
