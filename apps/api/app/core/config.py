"""Application settings loaded from environment variables / `.env`.

`pydantic-settings` reads, in order of precedence: explicit kwargs, process
environment, then the repo-root `.env` file. The runtime URL (`DATABASE_URL`)
connects as the non-superuser `app_user` so PostgreSQL RLS is enforced; the
migration URL (`MIGRATION_DATABASE_URL`) is the owner role used only by Alembic.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# apps/api/app/core/config.py -> repo root is five levels up:
#   config.py -> core -> app -> api -> apps -> <repo root>
_REPO_ROOT = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    """Typed application settings.

    Only the fields needed by the current foundation are declared here; later
    modules extend this class as they introduce new configuration.
    """

    model_config = SettingsConfigDict(
        # Only a real `.env` is loaded. `.env.example` is a template, not a
        # fallback: including it would let template values override `.env` and
        # leak dev defaults into non-dev environments. Field defaults below
        # cover the "no .env yet" case.
        env_file=_REPO_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    @property
    def repo_root(self) -> Path:
        """Repository root directory (exposed for tests/tooling)."""
        return _REPO_ROOT

    # --- General -----------------------------------------------------------
    environment: str = Field(default="development")
    app_name: str = Field(default="AssetTrack API")
    api_v1_prefix: str = Field(default="/api/v1")
    app_base_url: str = Field(default="http://localhost:8000")
    cors_allow_origins: list[str] = Field(default_factory=list)

    # --- Database ----------------------------------------------------------
    # Runtime (RLS-enforced) async URL. Empty default keeps import side-effect
    # free when no `.env` exists yet (e.g. tooling without a database).
    database_url: str = Field(
        default="postgresql+asyncpg://app_user:change-me-app-user@localhost:5432/asset_track",
    )
    # Owner/sync URL for Alembic migrations.
    migration_database_url: str = Field(
        default="postgresql+psycopg://postgres:postgres@localhost:5432/asset_track",
    )
    db_echo: bool = Field(default=False)

    # --- Auth / JWT ---------------------------------------------------------
    # `jwt_secret_key` has a dev-only default so imports stay side-effect free
    # without a `.env`; deployments MUST override it (see `.env.example`).
    jwt_secret_key: str = Field(default="change-me-super-secret-jwt-key-32-bytes")
    jwt_algorithm: str = Field(default="HS256")
    jwt_access_token_expire_minutes: int = Field(default=15, ge=1)
    jwt_refresh_token_expire_days: int = Field(default=7, ge=1)
    email_verification_token_expire_hours: int = Field(default=24, ge=1)
    password_reset_token_expire_minutes: int = Field(default=60, ge=1)
    invitation_token_expire_days: int = Field(default=7, ge=1)

    # Basic per-client (IP) rate limiting for abuse-prone auth endpoints.
    auth_rate_limit_window_seconds: int = Field(default=60, ge=1)
    auth_login_rate_limit: int = Field(default=10, ge=1)
    auth_forgot_password_rate_limit: int = Field(default=5, ge=1)
    auth_verify_email_rate_limit: int = Field(default=10, ge=1)

    # --- Object storage (S3 / MinIO) ---------------------------------------
    s3_endpoint_url: str = Field(default="http://localhost:9000")
    s3_access_key_id: str = Field(default="minioadmin")
    s3_secret_access_key: str = Field(default="minioadmin")
    s3_bucket_name: str = Field(default="asset-track")
    s3_region: str = Field(default="us-east-1")
    s3_use_path_style: bool = Field(default=True)

    # --- Email (SMTP / Mailpit) --------------------------------------------
    smtp_host: str = Field(default="localhost")
    smtp_port: int = Field(default=1025)
    smtp_user: str | None = Field(default=None)
    smtp_password: str | None = Field(default=None)
    smtp_use_tls: bool = Field(default=False)
    smtp_from_email: str = Field(default="no-reply@asset-track.local")
    smtp_from_name: str = Field(default="AssetTrack")
    smtp_timeout: float = Field(default=10.0)

    # --- Billing / Payment Gateway (Midtrans Sandbox) ----------------------
    payment_provider: Literal["internal_simulator", "midtrans"] = Field(
        default="internal_simulator"
    )
    midtrans_server_key: str | None = Field(default=None)
    midtrans_client_key: str | None = Field(default=None)
    midtrans_is_production: bool = Field(default=False)
    midtrans_api_base_url: str | None = Field(default=None)


@lru_cache
def get_settings() -> Settings:
    """Return a cached settings instance (one per process)."""
    return Settings()
