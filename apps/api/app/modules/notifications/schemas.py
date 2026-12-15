"""Request/response models for the notifications inbox (module 03, task 2.2)."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class NotificationResponse(BaseModel):
    """One In-App notification belonging to the authenticated user."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    type: str
    title: str
    body: str
    reference_type: str | None
    reference_id: UUID | None
    is_read: bool
    read_at: datetime | None
    created_at: datetime


class UnreadCountResponse(BaseModel):
    """Badge counter for the authenticated user's unread notifications."""

    unread_count: int = Field(ge=0, description="Jumlah notifikasi belum dibaca.")


class MarkAllReadResponse(BaseModel):
    """Result of a bulk mark-all-read request."""

    updated: int = Field(ge=0, description="Jumlah notifikasi yang ditandai dibaca.")


__all__ = [
    "MarkAllReadResponse",
    "NotificationResponse",
    "UnreadCountResponse",
]
