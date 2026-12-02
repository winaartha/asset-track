"""Domain modules (Modular Monolith).

Each module owns its router, service and repository/model layers and is wired
into the app in `app.modules.router`. Business modules are added in tasks 2.x
and later; this package only provides the aggregation point.
"""

from app.modules.router import api_router

__all__ = ["api_router"]
