"""Reusable pagination schemas with a hard cap on page size.

List endpoints use `PaginationParams` as a dependency; `limit` is rejected above
`MAX_PAGE_SIZE` (validation error) rather than silently clamped, matching the
spec scenario "client requests more than the maximum".
"""

from __future__ import annotations

from typing import Generic, TypeVar

from fastapi import Query
from pydantic import BaseModel, Field

MAX_PAGE_SIZE = 100
DEFAULT_PAGE_SIZE = 20

T = TypeVar("T")


class PaginationParams(BaseModel):
    """Query parameters for list endpoints (`?limit=&offset=`)."""

    limit: int = Field(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE)
    offset: int = Field(default=0, ge=0)

    @property
    def page(self) -> int:
        """1-based page number derived from offset/limit."""
        return (self.offset // self.limit) + 1


def pagination_params(
    limit: int = Query(
        default=DEFAULT_PAGE_SIZE,
        ge=1,
        le=MAX_PAGE_SIZE,
        description=f"Page size (1-{MAX_PAGE_SIZE}).",
    ),
    offset: int = Query(default=0, ge=0, description="Number of items to skip."),
) -> PaginationParams:
    """FastAPI dependency yielding validated pagination parameters."""
    return PaginationParams(limit=limit, offset=offset)


class PaginatedResponse(BaseModel, Generic[T]):  # noqa: UP046 (Pydantic needs Generic[T])
    """Standard paginated list envelope."""

    items: list[T]
    total: int = Field(ge=0)
    limit: int = Field(ge=1, le=MAX_PAGE_SIZE)
    offset: int = Field(ge=0)

    @property
    def has_more(self) -> bool:
        return self.offset + len(self.items) < self.total
