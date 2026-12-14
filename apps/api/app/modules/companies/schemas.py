"""Request and response models for company and category management."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

NameStr = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=120),
]
CompanyNameStr = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=160),
]


class CompanyUpdateRequest(BaseModel):
    name: CompanyNameStr | None = None
    phone: str | None = Field(default=None, max_length=32)
    address: str | None = None


class CompanyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    email: str
    phone: str | None
    address: str | None
    status: str


class AssetCategoryCreateRequest(BaseModel):
    name: NameStr
    description: str | None = Field(default=None, max_length=1000)


class AssetCategoryUpdateRequest(BaseModel):
    name: NameStr | None = None
    description: str | None = None
    is_active: bool | None = None


class AssetCategoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    description: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime


__all__ = [
    "AssetCategoryCreateRequest",
    "AssetCategoryResponse",
    "AssetCategoryUpdateRequest",
    "CompanyResponse",
    "CompanyUpdateRequest",
]
