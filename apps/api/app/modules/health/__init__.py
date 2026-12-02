"""Health check module: `GET /api/v1/health`."""

from app.modules.health.router import router

__all__ = ["router"]
