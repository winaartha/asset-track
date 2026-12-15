"""Request and response models for office management."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from typing import Annotated

from app.modules.auth.schemas import OfficeCodeStr

NameStr = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=120),
]


class OfficeCreateRequest(BaseModel):
    name: NameStr
    code: OfficeCodeStr
    address: str | None = Field(default=None, max_length=500)
    city: str | None = Field(default=None, max_length=80)


class OfficeUpdateRequest(BaseModel):
    name: NameStr | None = None
    code: OfficeCodeStr | None = None
    address: str | None = None
    city: str | None = None
    is_active: bool | None = None


class OfficeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    code: str
    address: str | None
    city: str | None
    is_primary: bool
    is_active: bool
    created_at: datetime
    updated_at: datetime


class OfficeQuotaResponse(BaseModel):
    plan_name: str
    active_offices: int
    max_offices: int
    max_offices_unlimited: bool
    soft_locked: bool


__all__ = [
    "OfficeCreateRequest",
    "OfficeQuotaResponse",
    "OfficeResponse",
    "OfficeUpdateRequest",
]
