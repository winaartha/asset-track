#!/usr/bin/env python
"""Seed the initial platform ``super_admin`` and verify the three plan seeds.

The command is idempotent: rerunning it with the same email reconciles the
existing platform account instead of creating a duplicate. Before touching
``users`` it verifies that ``subscription_plans`` still matches
``SUBSCRIPTION_PLANS`` (Free/Pro/Enterprise quotas and feature flags), so a
drifted seed cannot silently weaken every tenant's entitlements.

Usage (from ``apps/api``):

    python scripts/seed_super_admin.py \\
        --email admin@assettrack.id \\
        --password 'Rahasia123' \\
        --name 'Super Admin'

The database URL comes from ``DATABASE_URL`` (runtime role). Run
``alembic upgrade head`` first so the schema and plan seeds exist.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

# Make `app` importable when the script is executed from anywhere.
API_ROOT = Path(__file__).resolve().parents[1]
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from pydantic import EmailStr, TypeAdapter, ValidationError  # noqa: E402
from sqlalchemy.ext.asyncio import (  # noqa: E402
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings  # noqa: E402
from app.db.bootstrap import (  # noqa: E402
    PlanSeedMismatchError,
    SuperAdminSeedConflict,
    seed_super_admin,
    verify_subscription_plans,
)
from app.modules.auth.schemas import NameStr, PasswordStr  # noqa: E402

_EMAIL = TypeAdapter(EmailStr)
_PASSWORD = TypeAdapter(PasswordStr)
_NAME = TypeAdapter(NameStr)


def _email_arg(value: str) -> str:
    try:
        return str(_EMAIL.validate_python(value)).lower()
    except ValidationError as exc:
        raise argparse.ArgumentTypeError(f"email tidak valid: {exc}") from exc


def _password_arg(value: str) -> str:
    try:
        return str(_PASSWORD.validate_python(value))
    except ValidationError as exc:
        raise argparse.ArgumentTypeError(f"password tidak valid: {exc}") from exc


def _name_arg(value: str) -> str:
    try:
        return str(_NAME.validate_python(value))
    except ValidationError as exc:
        raise argparse.ArgumentTypeError(f"nama tidak valid: {exc}") from exc


async def _run(*, email: str, password: str, name: str) -> int:
    settings = get_settings()
    engine = create_async_engine(settings.database_url, pool_pre_ping=True)
    maker = async_sessionmaker(bind=engine, expire_on_commit=False)
    try:
        async with maker() as session:
            async with session.begin():
                plans = await verify_subscription_plans(session)
                result = await seed_super_admin(
                    session, email=email, password=password, name=name
                )
    finally:
        await engine.dispose()

    print(
        "OK  Seed 3 paket terverifikasi: "
        + ", ".join(f"{plan.code} ({plan.name})" for plan in plans)
    )
    if result.created:
        state = "dibuat"
    elif result.changed:
        state = "diperbarui"
    else:
        state = "sudah sesuai"
    print(f"OK  Akun super_admin {state}: {result.user.email} ({result.user.id})")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--email",
        required=True,
        type=_email_arg,
        help="email akun platform super_admin",
    )
    parser.add_argument(
        "--password",
        required=True,
        type=_password_arg,
        help="password (min. 8 karakter, mengandung huruf dan angka)",
    )
    parser.add_argument(
        "--name",
        default="Super Admin",
        type=_name_arg,
        help="nama tampilan (default: %(default)s)",
    )
    args = parser.parse_args(argv)

    try:
        return asyncio.run(_run(email=args.email, password=args.password, name=args.name))
    except PlanSeedMismatchError as exc:
        print(f"GAGAL: {exc}", file=sys.stderr)
        return 1
    except SuperAdminSeedConflict as exc:
        print(f"GAGAL: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
