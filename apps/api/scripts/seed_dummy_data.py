#!/usr/bin/env python
"""Idempotent dummy data seeder for local QA & manual testing (Issue #166).

Reads the canonical JSON fixtures in ``docs/testing/dummy-data/`` and seeds:
- Platform ``super_admin`` (``superadmin@assettrack.id``);
- Pro tenant ``PT Nusantara Logistik`` (3 offices, 7 users across all tenant roles,
  24 diverse assets, 4 borrowing workflows, invoices, activity logs, notifications);
- Free tenant ``CV Sinar Mandiri`` (1 office, 2 users, 6 assets) for paywall tests.
- Optional AI-generated asset photos in ``docs/testing/dummy-data/photos/`` uploaded
  to MinIO/S3 when object storage is reachable.

Safe to execute repeatedly without creating duplicates.

Usage (from ``apps/api``):

    python scripts/seed_dummy_data.py [--password AssetTrack123]
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

# Make `app` importable when the script is executed from anywhere.
API_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = Path(__file__).resolve().parents[3]
FIXTURES_DIR = REPO_ROOT / "docs" / "testing" / "dummy-data"
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from sqlalchemy import select  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.core.database import bypass_rls_session, dispose_engine  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.core.storage import S3Storage  # noqa: E402
from app.db.bootstrap import seed_super_admin, verify_subscription_plans  # noqa: E402
from app.db.models import (  # noqa: E402
    Asset,
    AssetActivityLog,
    AssetCategory,
    AssetCondition,
    AssetOperationalStatus,
    AssetPhoto,
    BorrowingItem,
    BorrowingItemStatus,
    BorrowingRequest,
    BorrowingRequestStatus,
    BorrowingReturnCondition,
    Company,
    Invoice,
    Notification,
    Office,
    Subscription,
    SubscriptionPlan,
    User,
    UserRole,
)
from app.db.seeds import DEFAULT_ASSET_CATEGORIES  # noqa: E402
from app.modules.assets.activity_log import ASSET_PHOTO_ADDED  # noqa: E402
from app.modules.assets.service import detect_image_format  # noqa: E402

DEFAULT_PASSWORD = "AssetTrack123"
SUPER_ADMIN_EMAIL = "superadmin@assettrack.id"
SUPER_ADMIN_NAME = "Super Admin AssetTrack"


@dataclass(frozen=True, slots=True)
class DummySeedSummary:
    companies_created: int
    offices_created: int
    users_created: int
    assets_created: int
    borrowings_created: int
    invoices_created: int
    photos_created: int = 0


@dataclass(frozen=True, slots=True)
class _UserSpec:
    email: str
    name: str
    role: UserRole
    office_code: str | None = None


PRO_USERS: tuple[_UserSpec, ...] = (
    _UserSpec("owner@nusantara.example.com", "Rama Wijaya", UserRole.COMPANY_OWNER),
    _UserSpec("admin@nusantara.example.com", "Sinta Dewi", UserRole.COMPANY_ADMIN),
    _UserSpec("office.hq@nusantara.example.com", "Made Putra", UserRole.OFFICE_ADMIN, "HQ"),
    _UserSpec("office.jkt@nusantara.example.com", "Andi Pratama", UserRole.OFFICE_ADMIN, "JKT"),
    _UserSpec("office.sby@nusantara.example.com", "Rina Kusuma", UserRole.OFFICE_ADMIN, "SBY"),
    _UserSpec("inv.hq@nusantara.example.com", "Bagus Permana", UserRole.INVENTORY_MANAGER, "HQ"),
    _UserSpec("inv.jkt@nusantara.example.com", "Tari Lestari", UserRole.INVENTORY_MANAGER, "JKT"),
)

FREE_USERS: tuple[_UserSpec, ...] = (
    _UserSpec("owner@sinarmandiri.example.com", "Hendra Gunawan", UserRole.COMPANY_OWNER),
    _UserSpec("inv@sinarmandiri.example.com", "Dina Amelia", UserRole.INVENTORY_MANAGER, "MAIN"),
)


def _load_json(filename: str) -> dict[str, Any]:
    path = FIXTURES_DIR / filename
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


async def _ensure_company(
    session: AsyncSession,
    spec: dict[str, Any],
    *,
    plan_by_code: dict[str, SubscriptionPlan],
    now: datetime,
) -> tuple[Company, bool]:
    company = await session.scalar(select(Company).where(Company.email == spec["email"]))
    created = False
    if company is None:
        company = Company(
            id=uuid.uuid4(),
            name=spec["name"],
            email=spec["email"],
            phone=spec.get("phone"),
            address=spec.get("address"),
            status="active",
        )
        session.add(company)
        await session.flush()
        created = True

    plan = plan_by_code[spec["plan_code"]]
    sub = await session.scalar(select(Subscription).where(Subscription.company_id == company.id))
    if sub is None:
        period_end = now + timedelta(days=30) if spec["plan_code"] != "free" else None
        session.add(
            Subscription(
                id=uuid.uuid4(),
                company_id=company.id,
                plan_id=plan.id,
                status="active",
                current_period_start=now,
                current_period_end=period_end,
            )
        )
        await session.flush()
    return company, created


async def _ensure_offices(
    session: AsyncSession, company_id: uuid.UUID, office_specs: list[dict[str, Any]]
) -> tuple[dict[str, Office], int]:
    existing = {
        office.code: office
        for office in (
            await session.scalars(select(Office).where(Office.company_id == company_id))
        ).all()
    }
    created = 0
    for spec in office_specs:
        if spec["code"] in existing:
            continue
        office = Office(
            id=uuid.uuid4(),
            company_id=company_id,
            name=spec["name"],
            code=spec["code"],
            city=spec.get("city"),
            address=spec.get("address"),
            is_primary=bool(spec.get("is_primary", False)),
            is_active=True,
        )
        session.add(office)
        existing[office.code] = office
        created += 1
    await session.flush()
    return existing, created


async def _ensure_asset_photos(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    assets_by_code: dict[str, Asset],
    asset_specs: list[dict[str, Any]],
    uploaded_by_id: uuid.UUID,
    storage: Any | None,
) -> int:
    """Upload fixture photos once per asset when object storage is available."""
    if storage is None:
        return 0

    created = 0
    for spec in asset_specs:
        photo_rel = spec.get("photo_file")
        if not photo_rel:
            continue
        asset = assets_by_code.get(spec["asset_code"])
        if asset is None:
            continue
        photo_path = FIXTURES_DIR / photo_rel
        if not photo_path.is_file():
            continue

        has_photo = await session.scalar(
            select(AssetPhoto.id)
            .where(AssetPhoto.company_id == company_id, AssetPhoto.asset_id == asset.id)
            .limit(1)
        )
        if has_photo is not None:
            continue

        data = photo_path.read_bytes()
        image_format = detect_image_format(data)
        if image_format is None:
            continue

        photo_id = uuid.uuid4()
        object_key = f"{company_id}/assets/{asset.id}/{photo_id}.{image_format.extension}"
        await storage.upload(object_key, data, content_type=image_format.content_type)

        session.add(
            AssetPhoto(
                id=photo_id,
                company_id=company_id,
                asset_id=asset.id,
                object_key=object_key,
                content_type=image_format.content_type,
                file_size_bytes=len(data),
                sort_order=0,
                uploaded_by_user_id=uploaded_by_id,
            )
        )
        session.add(
            AssetActivityLog(
                id=uuid.uuid4(),
                company_id=company_id,
                asset_id=asset.id,
                actor_user_id=uploaded_by_id,
                action=ASSET_PHOTO_ADDED,
                description=f"Foto dummy aset {asset.asset_code} diunggah untuk QA.",
                new_values={
                    "photo_id": str(photo_id),
                    "object_key": object_key,
                    "content_type": image_format.content_type,
                    "file_size_bytes": len(data),
                    "sort_order": 0,
                },
            )
        )
        created += 1

    await session.flush()
    return created


async def _ensure_categories(
    session: AsyncSession,
    company_id: uuid.UUID,
    extra_specs: list[dict[str, Any]],
) -> dict[str, AssetCategory]:
    existing = {
        cat.name: cat
        for cat in (
            await session.scalars(
                select(AssetCategory).where(AssetCategory.company_id == company_id)
            )
        ).all()
    }
    all_specs = [*DEFAULT_ASSET_CATEGORIES] + [
        (item["name"], item.get("description")) for item in extra_specs
    ]
    for name, description in all_specs:
        if name in existing:
            continue
        cat = AssetCategory(
            id=uuid.uuid4(),
            company_id=company_id,
            name=name,
            description=description,
        )
        session.add(cat)
        existing[name] = cat
    await session.flush()
    return existing


async def _ensure_users(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    offices_by_code: dict[str, Office],
    user_specs: tuple[_UserSpec, ...],
    password_hash: str,
    now: datetime,
) -> tuple[dict[str, User], int]:
    by_email: dict[str, User] = {}
    created = 0
    for spec in user_specs:
        user = await session.scalar(select(User).where(User.email == spec.email))
        office_id = offices_by_code[spec.office_code].id if spec.office_code else None
        if user is None:
            user = User(
                id=uuid.uuid4(),
                company_id=company_id,
                office_id=office_id,
                name=spec.name,
                email=spec.email,
                password_hash=password_hash,
                role=spec.role,
                is_email_verified=True,
                is_active=True,
                email_verified_at=now,
            )
            session.add(user)
            created += 1
        by_email[spec.email] = user
    await session.flush()
    return by_email, created


async def _ensure_assets(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    offices_by_code: dict[str, Office],
    categories_by_name: dict[str, AssetCategory],
    created_by_id: uuid.UUID,
    asset_specs: list[dict[str, Any]],
) -> tuple[dict[str, Asset], int]:
    existing = {
        asset.asset_code: asset
        for asset in (
            await session.scalars(
                select(Asset).where(Asset.company_id == company_id, Asset.archived_at.is_(None))
            )
        ).all()
    }
    created = 0
    for spec in asset_specs:
        code = spec["asset_code"]
        if code in existing:
            continue
        asset_id = uuid.uuid4()
        purchase_date = (
            date.fromisoformat(spec["purchase_date"]) if spec.get("purchase_date") else None
        )
        is_depreciable = bool(spec.get("is_depreciable", False))
        op_status = AssetOperationalStatus(spec["operational_status"])
        stopped_at = (
            date(2026, 12, 1)
            if op_status in {AssetOperationalStatus.LOST, AssetOperationalStatus.RETIRED}
            and is_depreciable
            else None
        )
        asset = Asset(
            id=asset_id,
            company_id=company_id,
            home_office_id=offices_by_code[spec["home_office_code"]].id,
            current_office_id=offices_by_code[spec["current_office_code"]].id,
            category_id=categories_by_name[spec["category"]].id,
            asset_code=code,
            qr_payload=f"assettrack://assets/{asset_id}",
            asset_name=spec["asset_name"],
            brand=spec.get("brand"),
            model=spec.get("model"),
            serial_number=spec.get("serial_number"),
            condition=AssetCondition(spec["condition"]),
            operational_status=op_status,
            is_depreciable=is_depreciable,
            purchase_date=purchase_date,
            purchase_price=(
                Decimal(spec["purchase_price"]) if spec.get("purchase_price") else None
            ),
            residual_value=Decimal(spec.get("residual_value") or "0.00"),
            useful_life_months=spec.get("useful_life_months"),
            depreciation_start_date=purchase_date if is_depreciable else None,
            depreciation_stopped_at=stopped_at,
            created_by_user_id=created_by_id,
        )
        session.add(asset)
        existing[code] = asset
        created += 1
    await session.flush()

    for code, asset in existing.items():
        has_log = await session.scalar(
            select(AssetActivityLog.id).where(
                AssetActivityLog.company_id == company_id,
                AssetActivityLog.asset_id == asset.id,
                AssetActivityLog.action == "created",
            )
        )
        if has_log is None:
            session.add(
                AssetActivityLog(
                    id=uuid.uuid4(),
                    company_id=company_id,
                    asset_id=asset.id,
                    actor_user_id=created_by_id,
                    action="created",
                    description=f"Aset dummy {code} ({asset.asset_name}) didaftarkan untuk QA.",
                    new_values={"asset_code": code, "status": asset.operational_status.value},
                )
            )
    await session.flush()
    return existing, created


async def _ensure_asset_photos(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    assets_by_code: dict[str, Asset],
    asset_specs: list[dict[str, Any]],
    uploaded_by_id: uuid.UUID,
    storage: Any | None,
) -> int:
    """Upload fixture photos once per asset when object storage is available."""
    if storage is None:
        return 0

    created = 0
    for spec in asset_specs:
        photo_rel = spec.get("photo_file")
        if not photo_rel:
            continue
        asset = assets_by_code.get(spec["asset_code"])
        if asset is None:
            continue
        photo_path = FIXTURES_DIR / photo_rel
        if not photo_path.is_file():
            continue

        has_photo = await session.scalar(
            select(AssetPhoto.id)
            .where(AssetPhoto.company_id == company_id, AssetPhoto.asset_id == asset.id)
            .limit(1)
        )
        if has_photo is not None:
            continue

        data = photo_path.read_bytes()
        image_format = detect_image_format(data)
        if image_format is None:
            continue

        photo_id = uuid.uuid4()
        object_key = f"{company_id}/assets/{asset.id}/{photo_id}.{image_format.extension}"
        await storage.upload(object_key, data, content_type=image_format.content_type)

        session.add(
            AssetPhoto(
                id=photo_id,
                company_id=company_id,
                asset_id=asset.id,
                object_key=object_key,
                content_type=image_format.content_type,
                file_size_bytes=len(data),
                sort_order=0,
                uploaded_by_user_id=uploaded_by_id,
            )
        )
        session.add(
            AssetActivityLog(
                id=uuid.uuid4(),
                company_id=company_id,
                asset_id=asset.id,
                actor_user_id=uploaded_by_id,
                action=ASSET_PHOTO_ADDED,
                description=f"Foto dummy aset {asset.asset_code} diunggah untuk QA.",
                new_values={
                    "photo_id": str(photo_id),
                    "object_key": object_key,
                    "content_type": image_format.content_type,
                    "file_size_bytes": len(data),
                    "sort_order": 0,
                },
            )
        )
        created += 1

    await session.flush()
    return created


async def _ensure_borrowings(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    offices_by_code: dict[str, Office],
    assets_by_code: dict[str, Asset],
    users_by_email: dict[str, User],
    now: datetime,
) -> int:
    today = now.date()
    scenarios = [
        {
            "code": "BRW-DUMMY-001",
            "source": "HQ",
            "target": "JKT",
            "requester": "office.jkt@nusantara.example.com",
            "approver": "office.hq@nusantara.example.com",
            "receiver": "office.jkt@nusantara.example.com",
            "status": BorrowingRequestStatus.BORROWED,
            "start": today - timedelta(days=3),
            "due": today + timedelta(days=4),
            "reason": "Operasional pameran cabang Jakarta",
            "approved_at": now - timedelta(days=3),
            "ready_at": now - timedelta(days=3),
            "received_at": now - timedelta(days=2),
            "completed_at": None,
            "asset_code": "AST-HQ-002",
            "item_status": BorrowingItemStatus.BORROWED,
            "return_condition": None,
            "returned_at": None,
        },
        {
            "code": "BRW-DUMMY-002",
            "source": "JKT",
            "target": "SBY",
            "requester": "office.sby@nusantara.example.com",
            "approver": "office.jkt@nusantara.example.com",
            "receiver": "office.sby@nusantara.example.com",
            "status": BorrowingRequestStatus.OVERDUE,
            "start": today - timedelta(days=10),
            "due": today - timedelta(days=2),
            "reason": "Backup jaringan event cabang Surabaya",
            "approved_at": now - timedelta(days=10),
            "ready_at": now - timedelta(days=10),
            "received_at": now - timedelta(days=9),
            "completed_at": None,
            "asset_code": "AST-JKT-002",
            "item_status": BorrowingItemStatus.BORROWED,
            "return_condition": None,
            "returned_at": None,
        },
        {
            "code": "BRW-DUMMY-003",
            "source": "HQ",
            "target": "JKT",
            "requester": "inv.jkt@nusantara.example.com",
            "approver": None,
            "receiver": None,
            "status": BorrowingRequestStatus.PENDING_APPROVAL,
            "start": today + timedelta(days=1),
            "due": today + timedelta(days=7),
            "reason": "Kebutuhan presentasi klien tahunan Jakarta",
            "approved_at": None,
            "ready_at": None,
            "received_at": None,
            "completed_at": None,
            "asset_code": "AST-HQ-001",
            "item_status": BorrowingItemStatus.PENDING,
            "return_condition": None,
            "returned_at": None,
        },
        {
            "code": "BRW-DUMMY-004",
            "source": "JKT",
            "target": "HQ",
            "requester": "office.hq@nusantara.example.com",
            "approver": "office.jkt@nusantara.example.com",
            "receiver": "office.hq@nusantara.example.com",
            "status": BorrowingRequestStatus.COMPLETED,
            "start": today - timedelta(days=20),
            "due": today - timedelta(days=12),
            "reason": "Pelatihan internal tim Denpasar",
            "approved_at": now - timedelta(days=20),
            "ready_at": now - timedelta(days=19),
            "received_at": now - timedelta(days=19),
            "completed_at": now - timedelta(days=13),
            "asset_code": "AST-JKT-001",
            "item_status": BorrowingItemStatus.RETURNED_GOOD,
            "return_condition": BorrowingReturnCondition.GOOD,
            "returned_at": now - timedelta(days=13),
        },
    ]

    created = 0
    for sc in scenarios:
        exists = await session.scalar(
            select(BorrowingRequest).where(
                BorrowingRequest.company_id == company_id,
                BorrowingRequest.request_code == sc["code"],
            )
        )
        if exists is not None:
            continue

        req = BorrowingRequest(
            id=uuid.uuid4(),
            company_id=company_id,
            request_code=sc["code"],
            source_office_id=offices_by_code[sc["source"]].id,
            target_office_id=offices_by_code[sc["target"]].id,
            requested_by_user_id=users_by_email[sc["requester"]].id,
            approved_by_user_id=users_by_email[sc["approver"]].id if sc["approver"] else None,
            received_by_user_id=users_by_email[sc["receiver"]].id if sc["receiver"] else None,
            status=sc["status"],
            requested_start_date=sc["start"],
            expected_return_date=sc["due"],
            reason=sc["reason"],
            approved_at=sc["approved_at"],
            ready_at=sc["ready_at"],
            received_at=sc["received_at"],
            completed_at=sc["completed_at"],
            expires_at=sc["start"] + timedelta(days=7),
        )
        session.add(req)
        await session.flush()

        session.add(
            BorrowingItem(
                id=uuid.uuid4(),
                company_id=company_id,
                borrowing_request_id=req.id,
                asset_id=assets_by_code[sc["asset_code"]].id,
                status=sc["item_status"],
                returned_at=sc["returned_at"],
                return_condition=sc["return_condition"],
                return_notes=(
                    "Dikembalikan lengkap dan berfungsi normal."
                    if sc["return_condition"] == BorrowingReturnCondition.GOOD
                    else None
                ),
            )
        )
        created += 1

        if sc["status"] == BorrowingRequestStatus.PENDING_APPROVAL:
            target_user = users_by_email["office.hq@nusantara.example.com"]
            notif_title = f"Permintaan pinjam baru {sc['code']}"
            existing_notif = await session.scalar(
                select(Notification.id).where(
                    Notification.company_id == company_id,
                    Notification.user_id == target_user.id,
                    Notification.title == notif_title,
                )
            )
            if existing_notif is None:
                session.add(
                    Notification(
                        id=uuid.uuid4(),
                        company_id=company_id,
                        user_id=target_user.id,
                        type="borrowing_requested",
                        title=notif_title,
                        body="Kantor Cabang Jakarta mengajukan peminjaman MacBook Pro 14 M4.",
                        reference_type="borrowing_request",
                        reference_id=req.id,
                    )
                )

    await session.flush()
    return created


async def _ensure_invoices(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    plan_by_code: dict[str, SubscriptionPlan],
    now: datetime,
) -> int:
    sub = await session.scalar(select(Subscription).where(Subscription.company_id == company_id))
    if sub is None:
        return 0

    specs = (
        ("SIM-DUMMY-PRO-001", "pro", "paid", now - timedelta(days=5)),
        ("SIM-DUMMY-ENT-002", "enterprise", "pending", None),
    )
    created = 0
    for ext_ref, plan_code, inv_status, paid_at in specs:
        exists = await session.scalar(
            select(Invoice.id).where(
                Invoice.company_id == company_id,
                Invoice.external_reference == ext_ref,
            )
        )
        if exists is not None:
            continue
        plan = plan_by_code[plan_code]
        session.add(
            Invoice(
                id=uuid.uuid4(),
                company_id=company_id,
                subscription_id=sub.id,
                plan_id=plan.id,
                amount=plan.price_monthly,
                currency="IDR",
                status=inv_status,
                provider="internal_simulator",
                external_reference=ext_ref,
                paid_at=paid_at,
            )
        )
        created += 1
    await session.flush()
    return created


async def seed_dummy_dataset(
    session: AsyncSession,
    *,
    password: str = DEFAULT_PASSWORD,
    storage: Any | None = None,
) -> DummySeedSummary:
    """Seed platform + Pro + Free dummy dataset idempotently using ``session``."""
    plans = await verify_subscription_plans(session)
    plan_by_code = {plan.code: plan for plan in plans}

    await seed_super_admin(
        session,
        email=SUPER_ADMIN_EMAIL,
        password=password,
        name=SUPER_ADMIN_NAME,
    )

    company_data = _load_json("company-and-offices.json")
    assets_data = _load_json("assets.json")
    now = datetime.now(UTC)
    pw_hash = hash_password(password)

    companies_created = 0
    offices_created = 0
    users_created = 0
    assets_created = 0
    photos_created = 0
    borrowings_created = 0
    invoices_created = 0

    for comp_spec in company_data["companies"]:
        company, comp_new = await _ensure_company(
            session, comp_spec, plan_by_code=plan_by_code, now=now
        )
        if comp_new:
            companies_created += 1

        offices, off_new = await _ensure_offices(session, company.id, comp_spec["offices"])
        offices_created += off_new

        categories = await _ensure_categories(
            session, company.id, comp_spec.get("extra_categories", [])
        )

        is_pro = comp_spec["key"] == "pro_company"
        user_specs = PRO_USERS if is_pro else FREE_USERS
        users, usr_new = await _ensure_users(
            session,
            company_id=company.id,
            offices_by_code=offices,
            user_specs=user_specs,
            password_hash=pw_hash,
            now=now,
        )
        users_created += usr_new

        owner_user = users[user_specs[0].email]
        asset_list = (
            assets_data["pro_company_assets"] if is_pro else assets_data["free_company_assets"]
        )
        assets, ast_new = await _ensure_assets(
            session,
            company_id=company.id,
            offices_by_code=offices,
            categories_by_name=categories,
            created_by_id=owner_user.id,
            asset_specs=asset_list,
        )
        assets_created += ast_new
        photos_created += await _ensure_asset_photos(
            session,
            company_id=company.id,
            assets_by_code=assets,
            asset_specs=asset_list,
            uploaded_by_id=owner_user.id,
            storage=storage,
        )

        if is_pro:
            borrowings_created += await _ensure_borrowings(
                session,
                company_id=company.id,
                offices_by_code=offices,
                assets_by_code=assets,
                users_by_email=users,
                now=now,
            )
            invoices_created += await _ensure_invoices(
                session, company_id=company.id, plan_by_code=plan_by_code, now=now
            )

    return DummySeedSummary(
        companies_created=companies_created,
        offices_created=offices_created,
        users_created=users_created,
        assets_created=assets_created,
        borrowings_created=borrowings_created,
        invoices_created=invoices_created,
        photos_created=photos_created,
    )


async def _run(password: str) -> int:
    storage_client = S3Storage()
    storage_ready = await storage_client.healthcheck()
    storage: S3Storage | None = storage_client if storage_ready else None

    try:
        async with bypass_rls_session() as session:
            summary = await seed_dummy_dataset(session, password=password, storage=storage)
    finally:
        await dispose_engine()

    print("OK  Dummy data QA AssetTrack berhasil di-seed (idempoten)")
    print(f"    Perusahaan baru : {summary.companies_created}")
    print(f"    Kantor baru     : {summary.offices_created}")
    print(f"    Pengguna baru   : {summary.users_created}")
    print(f"    Aset baru       : {summary.assets_created}")
    print(f"    Foto aset baru  : {summary.photos_created}")
    print(f"    Peminjaman baru : {summary.borrowings_created}")
    print(f"    Invoice baru    : {summary.invoices_created}")
    if not storage_ready:
        print(
            "WARN MinIO/S3 belum terjangkau — foto aset dilewati "
            "(nyalakan Docker lalu jalankan ulang skrip ini)."
        )
    print(f"    Super Admin     : {SUPER_ADMIN_EMAIL}")
    print(f"    Password default: {password}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed dummy data lengkap untuk QA AssetTrack")
    parser.add_argument(
        "--password",
        default=DEFAULT_PASSWORD,
        help=f"Password default seluruh akun dummy (default: {DEFAULT_PASSWORD}).",
    )
    args = parser.parse_args()
    return asyncio.run(_run(args.password))


if __name__ == "__main__":
    raise SystemExit(main())
