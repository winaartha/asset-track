"""Application settings loaded from environment variables / `.env`.

`pydantic-settings` reads, in order of precedence: explicit kwargs, process
environment, then the repo-root `.env` file. The runtime URL (`DATABASE_URL`)
connects as the non-superuser `app_user` so PostgreSQL RLS is enforced; the
migration URL (`MIGRATION_DATABASE_URL`) is the owner role used only by Alembic.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# apps/api/app/core/config.py -> repo root is four levels up.
_REPO_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    """Typed application settings.

    Only the fields needed by the current foundation are declared here; later
    modules extend this class as they introduce new configuration.
    """

    model_config = SettingsConfigDict(
        env_file=(_REPO_ROOT / ".env", _REPO_ROOT / ".env.example"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # --- General -----------------------------------------------------------
    environment: str = Field(default="development")
    app_name: str = Field(default="AssetTrack API")
    api_v1_prefix: str = Field(default="/api/v1")
    app_base_url: str = Field(default="http://localhost:8000")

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


@lru_cache
def get_settings() -> Settings:
    """Return a cached settings instance (one per process)."""
    return Settings()
