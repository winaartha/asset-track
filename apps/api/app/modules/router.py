"""Root API router.

Aggregates every module router under the configured API prefix. Modules must
expose an `APIRouter` and be included here as they are implemented.
"""

from fastapi import APIRouter

api_router = APIRouter()
