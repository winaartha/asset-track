"""Root API router.

Aggregates every module router under the configured API prefix. Modules must
expose an `APIRouter` and be included here as they are implemented.
"""

from fastapi import APIRouter

from app.modules.assets.router import router as assets_router
from app.modules.auth.router import router as auth_router
from app.modules.borrowings.router import router as borrowings_router
from app.modules.companies.router import router as companies_router
from app.modules.dashboard.router import router as dashboard_router
from app.modules.depreciation.router import router as depreciation_router
from app.modules.health.router import router as health_router
from app.modules.invitations.router import router as invitations_router
from app.modules.notifications.router import router as notifications_router
from app.modules.offices.router import router as offices_router
from app.modules.reports.router import router as reports_router
from app.modules.subscriptions.router import router as subscriptions_router
from app.modules.super_admin.router import router as super_admin_router
from app.modules.users.router import router as users_router

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(users_router)
api_router.include_router(invitations_router)
api_router.include_router(offices_router)
api_router.include_router(companies_router)
api_router.include_router(subscriptions_router)
api_router.include_router(super_admin_router)
api_router.include_router(notifications_router)
api_router.include_router(assets_router)
api_router.include_router(depreciation_router)
api_router.include_router(borrowings_router)
api_router.include_router(dashboard_router)
api_router.include_router(reports_router)
