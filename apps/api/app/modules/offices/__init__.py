"""Read-only office directory used by user management (module 02, task 3.3).

The full office CRUD belongs to module ``05-organization-and-offices``; this
module only exposes the list needed to pick a destination office when inviting
or moving a member.
"""

from app.modules.offices.router import router

__all__ = ["router"]
