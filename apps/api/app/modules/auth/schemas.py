"""Request/response models for the auth endpoints (module 02, task 2.1)."""

from __future__ import annotations

from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
)

from app.db.models import Company, Office, User, UserRole


def _enforce_password_policy(value: str) -> str:
    """Minimum viable password policy (PRD NFR-02 / Bagian 27).

    Length is enforced by ``Field``; this adds the composition rule so a
    password cannot be all digits or all letters.
    """
    if not any(character.isalpha() for character in value):
        raise ValueError("Password harus mengandung minimal satu huruf.")
    if not any(character.isdigit() for character in value):
        raise ValueError("Password harus mengandung minimal satu angka.")
    return value


PasswordStr = Annotated[
    str,
    Field(min_length=8, max_length=128),
    AfterValidator(_enforce_password_policy),
]

NameStr = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=120),
]
CompanyNameStr = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=160),
]
OfficeCodeStr = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=2,
        max_length=32,
        pattern=r"^[A-Za-z0-9_-]+$",
    ),
]


# --------------------------------------------------------------------------- #
# Requests
# --------------------------------------------------------------------------- #


class RegisterRequest(BaseModel):
    """Bootstrap a company, its first office, and its ``company_owner``."""

    name: NameStr = Field(description="Nama lengkap pemilik")
    email: EmailStr
    password: PasswordStr
    company_name: CompanyNameStr
    office_name: NameStr = Field(description="Nama kantor pertama")
    office_code: OfficeCodeStr = Field(
        default="MAIN",
        description="Kode kantor pertama (unik per perusahaan, default MAIN)",
    )


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(min_length=1, max_length=512)


class LogoutRequest(RefreshTokenRequest):
    """Logout revokes the refresh token (and its rotation family)."""


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=1, max_length=512)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=1, max_length=512)
    new_password: PasswordStr


class ChangePasswordRequest(BaseModel):
    """Authenticated password change (Profile & Settings, task 3.4)."""

    current_password: str = Field(min_length=1, max_length=128)
    new_password: PasswordStr


# --------------------------------------------------------------------------- #
# Responses
# --------------------------------------------------------------------------- #


class CompanySummary(BaseModel):
    """Company metadata returned by ``GET /auth/me``."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    status: str


class OfficeSummary(BaseModel):
    """Office metadata returned by ``GET /auth/me``."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    code: str
    is_primary: bool
    is_active: bool


class UserProfile(BaseModel):
    """Identity and RBAC scope of the authenticated user."""

    id: UUID
    name: str
    email: str
    role: UserRole
    company_id: UUID | None
    office_id: UUID | None
    is_email_verified: bool

    @classmethod
    def from_user(cls, user: User) -> UserProfile:
        return cls(
            id=user.id,
            name=user.name,
            email=user.email,
            role=user.role,
            company_id=user.company_id,
            office_id=user.office_id,
            is_email_verified=user.is_email_verified,
        )


class MeResponse(UserProfile):
    """``GET /auth/me`` adds the active company/office metadata."""

    company: CompanySummary | None = None
    office: OfficeSummary | None = None

    @classmethod
    def from_user(
        cls,
        user: User,
        company: Company | None = None,
        office: Office | None = None,
    ) -> MeResponse:
        return cls(
            **UserProfile.from_user(user).model_dump(),
            company=CompanySummary.model_validate(company) if company else None,
            office=OfficeSummary.model_validate(office) if office else None,
        )


class MessageResponse(BaseModel):
    """Generic acknowledgement for state-changing auth actions."""

    message: str


class RegisterResponse(MessageResponse):
    user: UserProfile


class TokenPair(BaseModel):
    """Access + rotating refresh token pair."""

    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = Field(description="Access-token lifetime in seconds")


class LoginResponse(TokenPair):
    user: UserProfile


__all__ = [
    "ChangePasswordRequest",
    "CompanySummary",
    "ForgotPasswordRequest",
    "LoginRequest",
    "LoginResponse",
    "LogoutRequest",
    "MeResponse",
    "MessageResponse",
    "OfficeCodeStr",
    "OfficeSummary",
    "PasswordStr",
    "RefreshTokenRequest",
    "RegisterRequest",
    "RegisterResponse",
    "ResetPasswordRequest",
    "TokenPair",
    "UserProfile",
    "VerifyEmailRequest",
]
