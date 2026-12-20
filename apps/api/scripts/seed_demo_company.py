#!/usr/bin/env python
"""Reset one demo company and fill it with realistic data for manual QA.

The company is found through its owner's email. Everything the company owns is
deleted (offices, members, assets, borrowings, notifications, invoices); the
owner account and its sessions are kept so the owner can stay logged in. Then a
Pro company with three active offices, a full team, ~30 assets, and every
borrowing status is created. All of it runs in one transaction.

Development only: the script refuses to run when ``ENVIRONMENT`` is not
``development``. Without ``--yes`` it only prints what would be deleted.

Team accounts share one password. It comes from ``DEMO_TEAM_PASSWORD`` or is
generated, and it is written to ``--credentials-out`` (git-ignored), never
printed.

Usage (from ``apps/api``):

    python scripts/seed_demo_company.py --owner-email owner@demo-assettrack.id --yes
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import os
import secrets
import sys
import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from pathlib import Path

API_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = Path(__file__).resolve().parents[3]
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from sqlalchemy import delete, func, select  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.database import bypass_rls_session, dispose_engine  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.models import (  # noqa: E402
    Asset,
    AssetActivityLog,
    AssetCategory,
    AssetCondition,
    AssetOperationalStatus,
    AssetPhoto,
    BorrowingExtension,
    BorrowingExtensionStatus,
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
    UserInvitation,
    UserRole,
)

DEFAULT_CREDENTIALS_OUT = REPO_ROOT / "dev-accounts.demo-team.env.local"
EMAIL_DOMAIN = "demo-assettrack.id"

# Tables cleared for the company, children first so RESTRICT keys never fire.
RESET_ORDER = (
    Notification,
    BorrowingExtension,
    BorrowingItem,
    BorrowingRequest,
    AssetActivityLog,
    AssetPhoto,
    Asset,
    UserInvitation,
    Invoice,
)

AC = AssetCondition
AS = AssetOperationalStatus
IS = BorrowingItemStatus
RS = BorrowingRequestStatus
RC = BorrowingReturnCondition


# --------------------------------------------------------------------------- #
# Time helpers: every date is relative to "today", so the data stays realistic
# whenever the script runs.
# --------------------------------------------------------------------------- #
NOW = datetime.now(UTC)
TODAY = NOW.date()


def day(offset: int) -> date:
    return TODAY + timedelta(days=offset)


def at(offset: int, hour: int = 9, minute: int = 0) -> datetime:
    """Timestamp on day ``offset``; today's times never land in the future."""
    moment = datetime.combine(day(offset), time(hour, minute), tzinfo=UTC)
    if offset <= 0:
        moment = min(moment, NOW - timedelta(minutes=30))
    return moment


# --------------------------------------------------------------------------- #
# Dataset
# --------------------------------------------------------------------------- #
COMPANY_PROFILE = {
    "phone": "+62 21 5790 1234",
    "address": "Jl. Jenderal Sudirman Kav. 52-53, Senayan, Jakarta Selatan 12190",
}

# (code, name, city, address, is_primary, is_active)
OFFICES = (
    (
        "JKT",
        "Kantor Pusat Jakarta",
        "Jakarta Selatan",
        "Jl. Jenderal Sudirman Kav. 52-53, Senayan",
        True,
        True,
    ),
    ("BDG", "Kantor Cabang Bandung", "Bandung", "Jl. Asia Afrika No. 81, Braga", False, True),
    (
        "SBY",
        "Kantor Cabang Surabaya",
        "Surabaya",
        "Jl. Basuki Rahmat No. 129, Embong Kaliasin",
        False,
        True,
    ),
    (
        "MDN",
        "Kantor Cabang Medan",
        "Medan",
        "Jl. Gatot Subroto No. 217, Sei Sikambing",
        False,
        False,
    ),
)

# (name, description, is_active)
CATEGORIES = (
    ("Elektronik & IT", "Laptop, komputer, printer, perangkat jaringan.", True),
    ("Furnitur", "Meja, kursi, lemari, dan perabot kantor.", True),
    ("Kendaraan", "Kendaraan operasional perusahaan.", True),
    ("Peralatan Kantor", "Peralatan dan perlengkapan pendukung kantor.", True),
    ("Peralatan Jaringan", "Router, switch, dan access point.", True),
    ("Perangkat Presentasi", "Proyektor, layar, dan perangkat rapat.", True),
    ("Peralatan Studio", "Kamera dan perlengkapan konten. Tidak dipakai untuk aset baru.", False),
)


@dataclass(frozen=True, slots=True)
class MemberSpec:
    key: str
    name: str
    role: UserRole
    office: str | None
    is_active: bool = True
    last_login_days_ago: int | None = 1


MEMBERS = (
    MemberSpec("sari.wulandari", "Sari Wulandari", UserRole.COMPANY_ADMIN, None),
    MemberSpec("budi.santoso", "Budi Santoso", UserRole.OFFICE_ADMIN, "JKT"),
    MemberSpec("dewi.lestari", "Dewi Lestari", UserRole.INVENTORY_MANAGER, "JKT"),
    MemberSpec("rizky.pratama", "Rizky Pratama", UserRole.OFFICE_ADMIN, "BDG"),
    MemberSpec("nanda.putri", "Nanda Putri", UserRole.INVENTORY_MANAGER, "BDG", True, 3),
    MemberSpec("agus.setiawan", "Agus Setiawan", UserRole.OFFICE_ADMIN, "SBY"),
    MemberSpec("maya.anggraini", "Maya Anggraini", UserRole.INVENTORY_MANAGER, "SBY", True, 2),
    # Resigned staff: kept for history, cannot log in.
    MemberSpec("fajar.nugroho", "Fajar Nugroho", UserRole.INVENTORY_MANAGER, "SBY", False, 64),
)

# (email local part, role, office, state, days offset for expiry/revocation)
INVITATIONS = (
    ("hendra.gunawan", UserRole.INVENTORY_MANAGER, "BDG", "pending", 5),
    ("lina.marlina", UserRole.OFFICE_ADMIN, "SBY", "expired", -3),
    ("yoga.permana", UserRole.COMPANY_ADMIN, None, "revoked", -12),
)


@dataclass(frozen=True, slots=True)
class AssetSpec:
    code: str
    name: str
    category: str
    brand: str | None
    model: str | None
    serial: str | None
    purchase: date | None
    price: str | None
    life_months: int | None = None
    residual: str = "0"
    depreciable: bool = True
    warranty: date | None = None
    description: str | None = None
    condition: AssetCondition = AC.GOOD
    status: AssetOperationalStatus = AS.AVAILABLE
    # Status history before the borrowing flows run: (days ago, condition, status, note).
    history: tuple[tuple[int, AssetCondition, AssetOperationalStatus, str], ...] = ()
    archived_days_ago: int | None = None


IT = "Elektronik & IT"
NET = "Peralatan Jaringan"
PRES = "Perangkat Presentasi"
FURN = "Furnitur"
CAR = "Kendaraan"
OFF = "Peralatan Kantor"
STUDIO = "Peralatan Studio"

ASSETS: dict[str, tuple[AssetSpec, ...]] = {
    "JKT": (
        AssetSpec(
            "AST-JKT-0001",
            "Laptop Staf Finance",
            IT,
            "Lenovo",
            "ThinkPad T14 Gen 4",
            "PF4K2M91",
            date(2025, 3, 12),
            "18500000",
            48,
            "1500000",
            warranty=date(2028, 3, 12),
        ),
        AssetSpec(
            "AST-JKT-0002",
            "Laptop Desainer",
            IT,
            "Apple",
            "MacBook Pro 14 M3",
            "C02FK3XQMD6M",
            date(2025, 8, 4),
            "32999000",
            48,
            "4000000",
            warranty=date(2026, 8, 4),
        ),
        AssetSpec(
            "AST-JKT-0003",
            "Proyektor Ruang Rapat Utama",
            PRES,
            "Epson",
            "EB-X51",
            "X5LK1200483",
            date(2024, 11, 18),
            "7850000",
            60,
            "500000",
        ),
        AssetSpec(
            "AST-JKT-0004",
            "Printer Laser Lantai 3",
            IT,
            "HP",
            "LaserJet Pro M404dn",
            "VNB3R21877",
            date(2024, 2, 6),
            "5299000",
            48,
            "300000",
            condition=AC.DAMAGED,
            status=AS.UNDER_MAINTENANCE,
            history=(
                (
                    9,
                    AC.DAMAGED,
                    AS.UNDER_MAINTENANCE,
                    "Fuser rusak, kertas sering macet. Menunggu teknisi vendor.",
                ),
            ),
        ),
        AssetSpec(
            "AST-JKT-0005",
            "Meja Kerja Ruang Direksi",
            FURN,
            "Informa",
            "Executive Desk 160",
            None,
            date(2024, 6, 20),
            "3200000",
            depreciable=False,
        ),
        AssetSpec(
            "AST-JKT-0006",
            "Kursi Ergonomis Ruang Direksi",
            FURN,
            "Ergotec",
            "LX 935",
            None,
            None,
            None,
            depreciable=False,
        ),
        AssetSpec(
            "AST-JKT-0007",
            "Mobil Operasional",
            CAR,
            "Toyota",
            "Avanza 1.5 G CVT",
            "B 1846 SKA",
            date(2024, 1, 15),
            "265000000",
            96,
            "80000000",
            description="Dipakai untuk kunjungan klien dan antar dokumen.",
        ),
        AssetSpec(
            "AST-JKT-0008",
            "Router Inti Kantor Pusat",
            NET,
            "MikroTik",
            "CCR2004-16G-2S+",
            "HG7090B1C2D3",
            date(2024, 1, 10),
            "9450000",
            60,
            "450000",
            warranty=day(20),
            description="Garansi distributor segera habis.",
        ),
        AssetSpec(
            "AST-JKT-0009",
            "Monitor 24 inci Tim Data",
            IT,
            "Dell",
            "P2422H",
            "CN0KF6HW74",
            date(2025, 5, 2),
            "2899000",
            48,
            "200000",
        ),
        AssetSpec(
            "AST-JKT-0010",
            "Kamera Konten Media Sosial",
            STUDIO,
            "Sony",
            "ZV-E10",
            "4210587",
            date(2025, 2, 14),
            "9999000",
            48,
            "1000000",
            description="Kategori Peralatan Studio sudah dinonaktifkan.",
        ),
        AssetSpec(
            "AST-JKT-0011",
            "Laptop Staf Umum (Lama)",
            IT,
            "Asus",
            "ExpertBook B1400",
            "M7NRCV07Q312",
            date(2021, 1, 18),
            "11250000",
            48,
            "750000",
            condition=AC.GOOD,
            status=AS.RETIRED,
            history=(
                (40, AC.GOOD, AS.RETIRED, "Masa pakai habis dan performa tidak memadai lagi."),
            ),
        ),
        AssetSpec(
            "AST-JKT-0012",
            "UPS Server Room",
            IT,
            "APC",
            "Back-UPS 1500VA",
            "3B2004X19044",
            date(2022, 4, 9),
            "4100000",
            48,
            "200000",
            condition=AC.DAMAGED,
            status=AS.RETIRED,
            history=((75, AC.DAMAGED, AS.RETIRED, "Baterai menggembung, tidak layak pakai."),),
            archived_days_ago=70,
        ),
        AssetSpec(
            "AST-JKT-0013",
            "Tablet Survei Lapangan",
            IT,
            "Samsung",
            "Galaxy Tab S9 FE",
            "R52W80ABCDE",
            date(2025, 9, 1),
            "6499000",
            36,
            "500000",
        ),
        AssetSpec(
            "AST-JKT-0014",
            "Proyektor Portabel",
            PRES,
            "BenQ",
            "MW560",
            "PDH9N01234",
            date(2025, 6, 23),
            "6750000",
            60,
            "500000",
        ),
        AssetSpec(
            "AST-JKT-0015",
            "Speakerphone Rapat",
            PRES,
            "Jabra",
            "Speak2 75",
            "J75A0099211",
            date(2025, 10, 7),
            "4890000",
            48,
            "300000",
        ),
    ),
    "BDG": (
        AssetSpec(
            "AST-BDG-0001",
            "Laptop Staf Penjualan 1",
            IT,
            "HP",
            "ProBook 440 G10",
            "5CD3401KQ2",
            date(2025, 1, 21),
            "13750000",
            48,
            "1000000",
        ),
        AssetSpec(
            "AST-BDG-0002",
            "Laptop Staf Penjualan 2",
            IT,
            "HP",
            "ProBook 440 G10",
            "5CD3401KQ7",
            date(2025, 1, 21),
            "13750000",
            48,
            "1000000",
        ),
        AssetSpec(
            "AST-BDG-0003",
            "Mesin Fotokopi Cabang",
            OFF,
            "Canon",
            "imageRUNNER 2625i",
            "RQX12045",
            date(2023, 7, 3),
            "28900000",
            72,
            "2000000",
            condition=AC.UNDER_REPAIR,
            status=AS.UNDER_MAINTENANCE,
            history=(
                (6, AC.UNDER_REPAIR, AS.UNDER_MAINTENANCE, "Servis rutin dan ganti drum unit."),
            ),
        ),
        AssetSpec(
            "AST-BDG-0004",
            "Lemari Arsip Besi 4 Laci",
            FURN,
            "Brother",
            "FC-104",
            None,
            date(2023, 7, 3),
            "2350000",
            depreciable=False,
        ),
        AssetSpec(
            "AST-BDG-0005",
            "Access Point Lantai 2",
            NET,
            "Ubiquiti",
            "U6 Pro",
            "F4E2C6A1B9",
            date(2025, 4, 15),
            "2899000",
            48,
            "100000",
        ),
        AssetSpec(
            "AST-BDG-0006",
            "Motor Kurir",
            CAR,
            "Honda",
            "Vario 160 CBS",
            "D 3392 ZAK",
            date(2024, 9, 9),
            "26475000",
            60,
            "8000000",
        ),
        AssetSpec(
            "AST-BDG-0007",
            "Kamera Dokumentasi Acara",
            OFF,
            "Canon",
            "EOS R50 Kit",
            "102033004455",
            date(2025, 3, 3),
            "13299000",
            48,
            "1500000",
        ),
    ),
    "SBY": (
        AssetSpec(
            "AST-SBY-0001",
            "Laptop Staf Gudang 1",
            IT,
            "Acer",
            "TravelMate P2 P214",
            "NXVTLSN0012",
            date(2024, 10, 1),
            "11999000",
            48,
            "800000",
        ),
        AssetSpec(
            "AST-SBY-0002",
            "Laptop Staf Gudang 2",
            IT,
            "Acer",
            "TravelMate P2 P214",
            "NXVTLSN0019",
            date(2024, 10, 1),
            "11999000",
            48,
            "800000",
        ),
        AssetSpec(
            "AST-SBY-0003",
            "Proyektor Ruang Training",
            PRES,
            "Epson",
            "EB-E01",
            "X4NK2201117",
            date(2024, 5, 27),
            "5499000",
            60,
            "300000",
        ),
        AssetSpec(
            "AST-SBY-0004",
            "Smart TV Ruang Rapat 55 inci",
            PRES,
            "Samsung",
            "UA55CU8000",
            "0B7J3CAW200145",
            date(2025, 2, 10),
            "7299000",
            60,
            "500000",
        ),
        AssetSpec(
            "AST-SBY-0005",
            "AC Ruang Server",
            OFF,
            "Daikin",
            "FTKC35UVM4 1.5 PK",
            "E004318",
            date(2023, 12, 12),
            "6150000",
            60,
            "300000",
            warranty=date(2026, 12, 12),
        ),
        AssetSpec(
            "AST-SBY-0006",
            "Switch Gudang 24 Port",
            NET,
            "Cisco",
            "CBS250-24T-4G",
            "FOC2615Y0AB",
            date(2025, 7, 19),
            "5650000",
            60,
            "250000",
        ),
    ),
}


@dataclass(frozen=True, slots=True)
class ItemSpec:
    asset: str
    status: BorrowingItemStatus
    returned_days_ago: int | None = None
    condition: BorrowingReturnCondition | None = None
    notes: str | None = None
    return_requested_days_ago: int | None = None


@dataclass(frozen=True, slots=True)
class ExtensionSpec:
    requested_days_ago: int
    new_due_offset: int
    reason: str
    status: BorrowingExtensionStatus
    reviewed_days_ago: int | None = None
    review_notes: str | None = None


@dataclass(frozen=True, slots=True)
class BorrowingSpec:
    """One request. Day fields are offsets from today (negative = past)."""

    status: BorrowingRequestStatus
    source: str
    target: str
    requester: str
    reason: str
    created: int
    start: int
    due: int
    items: tuple[ItemSpec, ...]
    approved: int | None = None
    ready: int | None = None
    received: int | None = None
    closed: int | None = None  # completed / rejected / cancelled / expired
    rejection: str | None = None
    handover_notes: str | None = None
    extensions: tuple[ExtensionSpec, ...] = field(default=())


BORROWINGS = (
    BorrowingSpec(
        RS.PENDING_APPROVAL,
        "JKT",
        "SBY",
        "agus.setiawan",
        "Monitor tambahan untuk tim rekap stok akhir tahun.",
        created=-1,
        start=2,
        due=16,
        items=(ItemSpec("AST-JKT-0009", IS.PENDING),),
    ),
    BorrowingSpec(
        RS.PENDING_APPROVAL,
        "SBY",
        "BDG",
        "nanda.putri",
        "Persiapan roadshow produk di Bandung minggu depan.",
        created=0,
        start=4,
        due=11,
        items=(ItemSpec("AST-SBY-0004", IS.PENDING), ItemSpec("AST-SBY-0006", IS.PENDING)),
    ),
    BorrowingSpec(
        RS.APPROVED,
        "JKT",
        "BDG",
        "rizky.pratama",
        "Presentasi tender di kantor klien Bandung.",
        created=-3,
        start=1,
        due=6,
        approved=-1,
        items=(ItemSpec("AST-JKT-0014", IS.APPROVED),),
    ),
    BorrowingSpec(
        RS.READY_FOR_HANDOVER,
        "JKT",
        "SBY",
        "maya.anggraini",
        "Rapat koordinasi vendor ekspedisi.",
        created=-4,
        start=0,
        due=5,
        approved=-2,
        ready=0,
        handover_notes="Diambil di resepsionis lantai 1.",
        items=(ItemSpec("AST-JKT-0015", IS.READY_FOR_HANDOVER),),
    ),
    BorrowingSpec(
        RS.BORROWED,
        "JKT",
        "BDG",
        "rizky.pratama",
        "Produksi materi kampanye regional Jawa Barat.",
        created=-9,
        start=-6,
        due=8,
        approved=-8,
        ready=-7,
        received=-6,
        items=(ItemSpec("AST-JKT-0002", IS.BORROWED),),
        extensions=(
            ExtensionSpec(
                1, 15, "Revisi materi dari klien belum selesai.", BorrowingExtensionStatus.PENDING
            ),
        ),
    ),
    BorrowingSpec(
        RS.OVERDUE,
        "JKT",
        "SBY",
        "agus.setiawan",
        "Pelatihan karyawan baru gudang Surabaya.",
        created=-18,
        start=-15,
        due=-3,
        approved=-17,
        ready=-16,
        received=-15,
        items=(ItemSpec("AST-JKT-0003", IS.BORROWED),),
    ),
    BorrowingSpec(
        RS.RETURN_REQUESTED,
        "BDG",
        "JKT",
        "budi.santoso",
        "Laptop cadangan selama laptop staf finance diservis.",
        created=-12,
        start=-10,
        due=2,
        approved=-11,
        ready=-11,
        received=-10,
        items=(
            ItemSpec(
                "AST-BDG-0002",
                IS.RETURN_REQUESTED,
                return_requested_days_ago=1,
                notes="Laptop staf finance sudah kembali dari servis.",
            ),
        ),
    ),
    BorrowingSpec(
        RS.PARTIALLY_RETURNED,
        "SBY",
        "BDG",
        "rizky.pratama",
        "Pameran dagang di Trans Studio Convention Center.",
        created=-11,
        start=-8,
        due=5,
        approved=-10,
        ready=-9,
        received=-8,
        items=(
            ItemSpec("AST-SBY-0002", IS.BORROWED),
            ItemSpec(
                "AST-SBY-0003",
                IS.RETURNED_GOOD,
                returned_days_ago=2,
                condition=RC.GOOD,
                notes="Lengkap dengan kabel HDMI.",
            ),
        ),
    ),
    BorrowingSpec(
        RS.COMPLETED,
        "JKT",
        "BDG",
        "nanda.putri",
        "Audit stok tahunan cabang Bandung.",
        created=-45,
        start=-42,
        due=-28,
        approved=-44,
        ready=-43,
        received=-42,
        closed=-26,
        items=(
            ItemSpec(
                "AST-JKT-0001",
                IS.RETURNED_GOOD,
                returned_days_ago=26,
                condition=RC.GOOD,
                notes="Kondisi baik, charger lengkap.",
            ),
        ),
        extensions=(
            ExtensionSpec(
                31,
                -26,
                "Audit diperpanjang dua hari.",
                BorrowingExtensionStatus.APPROVED,
                30,
                "Disetujui, kembalikan sebelum tanggal baru.",
            ),
        ),
    ),
    BorrowingSpec(
        RS.COMPLETED,
        "BDG",
        "SBY",
        "maya.anggraini",
        "Dokumentasi acara gathering pelanggan Surabaya.",
        created=-30,
        start=-27,
        due=-22,
        approved=-29,
        ready=-28,
        received=-27,
        closed=-21,
        items=(
            ItemSpec(
                "AST-BDG-0007",
                IS.RETURNED_DAMAGED,
                returned_days_ago=21,
                condition=RC.DAMAGED,
                notes="Lensa kit tergores dan tutup baterai patah.",
            ),
        ),
    ),
    BorrowingSpec(
        RS.COMPLETED,
        "JKT",
        "BDG",
        "rizky.pratama",
        "Survei lokasi gudang baru di Padalarang.",
        created=-14,
        start=-12,
        due=-4,
        approved=-13,
        ready=-13,
        received=-12,
        closed=-2,
        items=(
            ItemSpec(
                "AST-JKT-0013",
                IS.LOST,
                returned_days_ago=2,
                condition=RC.LOST,
                notes="Tertinggal di kendaraan umum, laporan polisi sudah dibuat.",
            ),
        ),
    ),
    BorrowingSpec(
        RS.REJECTED,
        "JKT",
        "BDG",
        "nanda.putri",
        "Kunjungan ke tiga calon distributor di Cimahi.",
        created=-20,
        start=-17,
        due=-15,
        closed=-19,
        rejection="Mobil dipakai direksi pada tanggal yang sama. Gunakan motor kurir cabang.",
        items=(ItemSpec("AST-JKT-0007", IS.REJECTED),),
    ),
    BorrowingSpec(
        RS.CANCELLED,
        "BDG",
        "SBY",
        "agus.setiawan",
        "Antar sampel produk ke pelanggan Sidoarjo.",
        created=-16,
        start=-13,
        due=-11,
        closed=-15,
        rejection="Pengiriman sampel dialihkan ke jasa kurir.",
        items=(ItemSpec("AST-BDG-0006", IS.CANCELLED),),
    ),
    BorrowingSpec(
        RS.EXPIRED,
        "SBY",
        "JKT",
        "dewi.lestari",
        "Laptop sementara untuk staf magang.",
        created=-25,
        start=-18,
        due=-10,
        closed=-18,
        items=(ItemSpec("AST-SBY-0001", IS.EXPIRED),),
    ),
)


# --------------------------------------------------------------------------- #
# Seeding
# --------------------------------------------------------------------------- #
@dataclass(slots=True)
class Context:
    session: AsyncSession
    company: Company
    owner: User
    offices: dict[str, Office] = field(default_factory=dict)
    categories: dict[str, AssetCategory] = field(default_factory=dict)
    users: dict[str, User] = field(default_factory=dict)
    assets: dict[str, Asset] = field(default_factory=dict)
    counts: dict[str, int] = field(default_factory=dict)

    def bump(self, key: str, by: int = 1) -> None:
        self.counts[key] = self.counts.get(key, 0) + by


def _admins_of(ctx: Context, office: str) -> list[User]:
    return [
        u
        for u in ctx.users.values()
        if u.is_active and u.role == UserRole.OFFICE_ADMIN and u.office_id == ctx.offices[office].id
    ]


def _company_admins(ctx: Context) -> list[User]:
    return [
        u
        for u in ctx.users.values()
        if u.is_active and u.role in (UserRole.COMPANY_OWNER, UserRole.COMPANY_ADMIN)
    ]


def _notify(
    ctx: Context,
    recipients: list[User],
    *,
    type_: str,
    title: str,
    body: str,
    when: datetime,
    reference_type: str,
    reference_id: uuid.UUID,
) -> None:
    """Mirror the dispatcher: one row per unique active recipient.

    Anything older than two days is marked read, so inboxes have a realistic mix.
    """
    seen: set[uuid.UUID] = set()
    is_read = when < at(-2)
    for user in recipients:
        if user.id in seen or not user.is_active:
            continue
        seen.add(user.id)
        ctx.session.add(
            Notification(
                id=uuid.uuid4(),
                company_id=ctx.company.id,
                user_id=user.id,
                type=type_,
                title=title,
                body=body,
                reference_type=reference_type,
                reference_id=reference_id,
                is_read=is_read,
                read_at=when + timedelta(hours=2) if is_read else None,
                created_at=when,
            )
        )
        ctx.bump("notifications")


def _log(
    ctx: Context,
    asset: Asset,
    actor: User | None,
    action: str,
    description: str,
    when: datetime,
    old: dict | None = None,
    new: dict | None = None,
) -> None:
    ctx.session.add(
        AssetActivityLog(
            id=uuid.uuid4(),
            company_id=ctx.company.id,
            asset_id=asset.id,
            actor_user_id=actor.id if actor else None,
            action=action,
            description=description,
            old_values=old,
            new_values=new,
            created_at=when,
        )
    )
    ctx.bump("activity_logs")


async def reset_company(session: AsyncSession, company_id: uuid.UUID, owner_id: uuid.UUID) -> dict:
    """Delete every company-owned row except the owner account and the subscription row."""
    removed: dict[str, int] = {}
    for model in RESET_ORDER:
        result = await session.execute(delete(model).where(model.company_id == company_id))
        removed[model.__tablename__] = result.rowcount or 0
    result = await session.execute(
        delete(User).where(User.company_id == company_id, User.id != owner_id)
    )
    removed["users"] = result.rowcount or 0
    for model in (AssetCategory, Office):
        result = await session.execute(delete(model).where(model.company_id == company_id))
        removed[model.__tablename__] = result.rowcount or 0
    await session.flush()
    return removed


async def count_company_rows(session: AsyncSession, company_id: uuid.UUID) -> dict:
    counts: dict[str, int] = {}
    for model in (*RESET_ORDER, User, AssetCategory, Office):
        counts[model.__tablename__] = int(
            await session.scalar(
                select(func.count()).select_from(model).where(model.company_id == company_id)
            )
            or 0
        )
    return counts


async def seed_subscription(ctx: Context) -> None:
    plans = {p.code: p for p in (await ctx.session.scalars(select(SubscriptionPlan))).all()}
    pro = plans["pro"]
    sub = await ctx.session.scalar(
        select(Subscription).where(Subscription.company_id == ctx.company.id)
    )
    if sub is None:
        sub = Subscription(id=uuid.uuid4(), company_id=ctx.company.id, plan_id=pro.id)
        ctx.session.add(sub)
    sub.plan_id = pro.id
    sub.status = "active"
    sub.current_period_start = at(-18, 10)
    sub.current_period_end = at(12, 10)
    sub.trial_ends_at = None
    sub.grace_period_ends_at = None
    sub.pending_downgrade_plan_id = None
    sub.soft_locked = False
    await ctx.session.flush()

    # Upgrade to Pro (first card was declined), then two monthly renewals.
    billing_recipients = _company_admins(ctx)
    history = (("failed", -79), ("paid", -78), ("paid", -48), ("paid", -18))
    for status, offset in history:
        when = at(offset, 10, 15)
        invoice = Invoice(
            id=uuid.uuid4(),
            company_id=ctx.company.id,
            subscription_id=sub.id,
            plan_id=pro.id,
            amount=pro.price_monthly,
            currency="IDR",
            status=status,
            provider="internal_simulator",
            external_reference=f"SIM-{uuid.uuid4().hex[:16].upper()}",
            paid_at=when + timedelta(minutes=2) if status == "paid" else None,
            created_at=when,
        )
        ctx.session.add(invoice)
        ctx.bump("invoices")
        if status == "paid":
            _notify(
                ctx,
                billing_recipients,
                type_="payment_succeeded",
                title="Pembayaran berhasil",
                body="Pembayaran paket pro berhasil. Fitur dan kuota paket baru sudah aktif.",
                when=when + timedelta(minutes=2),
                reference_type="invoice",
                reference_id=invoice.id,
            )
        else:
            _notify(
                ctx,
                billing_recipients,
                type_="payment_failed",
                title="Pembayaran gagal",
                body=(
                    "Pembayaran paket pro gagal. "
                    "Paket aktif tidak berubah; silakan ulangi checkout."
                ),
                when=when + timedelta(minutes=2),
                reference_type="invoice",
                reference_id=invoice.id,
            )
    await ctx.session.flush()


async def seed_organization(ctx: Context, password_hash: str) -> None:
    ctx.company.phone = COMPANY_PROFILE["phone"]
    ctx.company.address = COMPANY_PROFILE["address"]
    ctx.company.status = "active"

    for code, name, city, address, primary, active in OFFICES:
        office = Office(
            id=uuid.uuid4(),
            company_id=ctx.company.id,
            code=code,
            name=name,
            city=city,
            address=address,
            is_primary=primary,
            is_active=active,
            created_at=at(-150 if primary else -140),
        )
        ctx.session.add(office)
        ctx.offices[code] = office
    for name, description, active in CATEGORIES:
        category = AssetCategory(
            id=uuid.uuid4(),
            company_id=ctx.company.id,
            name=name,
            description=description,
            is_active=active,
            created_at=at(-150),
        )
        ctx.session.add(category)
        ctx.categories[name] = category
    await ctx.session.flush()

    ctx.users["owner"] = ctx.owner
    for spec in MEMBERS:
        user = User(
            id=uuid.uuid4(),
            company_id=ctx.company.id,
            office_id=ctx.offices[spec.office].id if spec.office else None,
            name=spec.name,
            email=f"{spec.key}@{EMAIL_DOMAIN}",
            password_hash=password_hash,
            role=spec.role,
            is_email_verified=True,
            is_active=spec.is_active,
            email_verified_at=at(-138),
            last_login_at=(
                at(-spec.last_login_days_ago, 8, 40)
                if spec.last_login_days_ago is not None
                else None
            ),
            created_at=at(-139),
        )
        ctx.session.add(user)
        ctx.users[spec.key] = user
        ctx.bump("users")

    for local, role, office, state, offset in INVITATIONS:
        ctx.session.add(
            UserInvitation(
                id=uuid.uuid4(),
                company_id=ctx.company.id,
                office_id=ctx.offices[office].id if office else None,
                email=f"{local}@{EMAIL_DOMAIN}",
                role=role,
                invited_by_user_id=ctx.users["sari.wulandari"].id,
                # The raw token is never stored or known: these links cannot be used.
                token_hash=hashlib.sha256(secrets.token_bytes(32)).hexdigest(),
                expires_at=at(offset, 23, 59) if state != "revoked" else at(offset + 7),
                revoked_at=at(offset) if state == "revoked" else None,
                created_at=at(min(offset, 0) - 2),
            )
        )
        ctx.bump("invitations")
    await ctx.session.flush()


async def seed_assets(ctx: Context) -> None:
    onboarding = -135
    for office_code, specs in ASSETS.items():
        inventory = next(
            u
            for u in ctx.users.values()
            if u.role == UserRole.INVENTORY_MANAGER
            and u.is_active
            and u.office_id == ctx.offices[office_code].id
        )
        for index, spec in enumerate(specs):
            asset_id = uuid.uuid4()
            registered_offset = onboarding + index
            if spec.purchase and (spec.purchase - TODAY).days > registered_offset:
                registered_offset = (spec.purchase - TODAY).days
            created = at(registered_offset, 10, index % 50)
            asset = Asset(
                id=asset_id,
                company_id=ctx.company.id,
                home_office_id=ctx.offices[office_code].id,
                current_office_id=ctx.offices[office_code].id,
                category_id=ctx.categories[spec.category].id,
                asset_code=spec.code,
                qr_payload=f"assettrack://assets/{asset_id}",
                asset_name=spec.name,
                brand=spec.brand,
                model=spec.model,
                serial_number=spec.serial,
                condition=AC.GOOD,
                operational_status=AS.AVAILABLE,
                is_depreciable=spec.depreciable,
                purchase_date=spec.purchase,
                purchase_price=Decimal(spec.price) if spec.price else None,
                residual_value=Decimal(spec.residual),
                useful_life_months=spec.life_months if spec.depreciable else None,
                depreciation_start_date=spec.purchase if spec.depreciable else None,
                warranty_expiration=spec.warranty,
                description=spec.description,
                created_by_user_id=inventory.id,
                created_at=created,
            )
            ctx.session.add(asset)
            ctx.assets[spec.code] = asset
            ctx.bump("assets")
            _log(
                ctx,
                asset,
                inventory,
                "ASSET_CREATED",
                f"Aset {spec.code} dibuat.",
                created,
                new={
                    "asset_code": spec.code,
                    "asset_name": spec.name,
                    "condition": "good",
                    "operational_status": "available",
                },
            )

            for days_ago, condition, status, note in spec.history:
                when = at(-days_ago, 14)
                old = {
                    "condition": asset.condition.value,
                    "operational_status": asset.operational_status.value,
                }
                asset.condition = condition
                asset.operational_status = status
                if status in (AS.RETIRED, AS.LOST) and asset.is_depreciable:
                    asset.depreciation_stopped_at = when.date()
                admin = _admins_of(ctx, office_code)[0]
                _log(
                    ctx,
                    asset,
                    admin,
                    "ASSET_CONDITION_STATUS_CHANGED",
                    f"Kondisi/status aset diperbarui. Catatan: {note}",
                    when,
                    old=old,
                    new={"condition": condition.value, "operational_status": status.value},
                )

            if spec.archived_days_ago is not None:
                when = at(-spec.archived_days_ago, 15)
                asset.archived_at = when
                _log(
                    ctx,
                    asset,
                    ctx.users["sari.wulandari"],
                    "ASSET_ARCHIVED",
                    f"Aset {spec.code} diarsipkan.",
                    when,
                    new={"archived_at": when.isoformat()},
                )
    await ctx.session.flush()


def _request_code(created: datetime, used: dict[str, int]) -> str:
    prefix = f"BRW-{created.strftime('%Y%m')}"
    used[prefix] = used.get(prefix, 0) + 1
    return f"{prefix}-{used[prefix]:04d}"


async def seed_borrowings(ctx: Context) -> None:
    used_codes: dict[str, int] = {}
    for spec in sorted(BORROWINGS, key=lambda s: s.created):
        source, target = ctx.offices[spec.source], ctx.offices[spec.target]
        requester = ctx.users[spec.requester]
        source_admin = _admins_of(ctx, spec.source)[0]
        target_admin = _admins_of(ctx, spec.target)[0]
        created = at(spec.created, 9, 30)
        code = _request_code(created, used_codes)
        is_completed = spec.status == RS.COMPLETED

        due = day(spec.due)
        for ext in spec.extensions:
            if ext.status == BorrowingExtensionStatus.APPROVED:
                due = day(ext.new_due_offset)

        request = BorrowingRequest(
            id=uuid.uuid4(),
            company_id=ctx.company.id,
            request_code=code,
            source_office_id=source.id,
            target_office_id=target.id,
            requested_by_user_id=requester.id,
            approved_by_user_id=source_admin.id if spec.approved is not None else None,
            received_by_user_id=target_admin.id if spec.received is not None else None,
            status=spec.status,
            requested_start_date=day(spec.start),
            expected_return_date=due,
            reason=spec.reason,
            handover_notes=spec.handover_notes,
            rejection_reason=(
                spec.rejection if spec.status in (RS.REJECTED, RS.CANCELLED) else None
            ),
            approved_at=at(spec.approved, 11) if spec.approved is not None else None,
            ready_at=at(spec.ready, 13) if spec.ready is not None else None,
            received_at=at(spec.received, 10) if spec.received is not None else None,
            completed_at=at(spec.closed, 16) if is_completed and spec.closed is not None else None,
            expires_at=min(day(spec.start), day(spec.created + 7)),
            created_at=created,
        )
        ctx.session.add(request)
        await ctx.session.flush()
        ctx.bump("borrowings")
        assets = [ctx.assets[item.asset] for item in spec.items]
        ref = {"reference_type": "borrowing_request", "reference_id": request.id}

        def log_all(
            action: str,
            description: str,
            when: datetime,
            actor: User,
            targets: list[Asset] = assets,
            request: BorrowingRequest = request,
        ) -> None:
            for asset in targets:
                _log(
                    ctx,
                    asset,
                    actor,
                    action,
                    description,
                    when,
                    new={
                        "borrowing_request_id": str(request.id),
                        "request_code": request.request_code,
                    },
                )

        log_all(
            "BORROWING_REQUESTED",
            f"Pengajuan peminjaman {code} dari {source.name} ke {target.name}.",
            created,
            requester,
        )
        _notify(
            ctx,
            _admins_of(ctx, spec.source),
            type_="borrowing_request",
            title=f"Pengajuan peminjaman baru ({code})",
            body=f"{target.name} mengajukan peminjaman {len(assets)} aset dari {source.name}.",
            when=created,
            **ref,
        )

        if spec.approved is not None:
            when = at(spec.approved, 11)
            log_all("BORROWING_APPROVED", f"Peminjaman {code} disetujui.", when, source_admin)
            _notify(
                ctx,
                [requester, *_admins_of(ctx, spec.target)],
                type_="borrowing_approved",
                title=f"Peminjaman disetujui ({code})",
                body=f"Permintaan peminjaman {code} telah disetujui oleh kantor asal.",
                when=when,
                **ref,
            )
        if spec.ready is not None:
            when = at(spec.ready, 13)
            note = f" Catatan: {spec.handover_notes}" if spec.handover_notes else ""
            log_all(
                "BORROWING_READY_FOR_HANDOVER",
                f"Aset pada {code} siap diserahkan.{note}",
                when,
                source_admin,
            )
            _notify(
                ctx,
                [requester, *_admins_of(ctx, spec.target)],
                type_="borrowing_ready_for_handover",
                title=f"Aset siap diserahkan ({code})",
                body=f"Aset pada peminjaman {code} siap diambil/diterima.",
                when=when,
                **ref,
            )
        if spec.received is not None:
            when = at(spec.received, 10)
            log_all(
                "BORROWING_RECEIVED",
                f"Aset diterima oleh kantor peminjam pada {code}.",
                when,
                target_admin,
            )
            _notify(
                ctx,
                _admins_of(ctx, spec.source),
                type_="borrowing_received",
                title=f"Aset diterima peminjam ({code})",
                body=f"Kantor peminjam telah mengonfirmasi penerimaan aset pada {code}.",
                when=when,
                **ref,
            )
            for asset in assets:
                asset.operational_status = AS.BORROWED
                asset.current_office_id = target.id

        if spec.status == RS.REJECTED:
            when = at(spec.closed, 15)
            log_all(
                "BORROWING_REJECTED",
                f"Peminjaman {code} ditolak: {spec.rejection}",
                when,
                source_admin,
            )
            _notify(
                ctx,
                [requester, *_admins_of(ctx, spec.target)],
                type_="borrowing_rejected",
                title=f"Peminjaman ditolak ({code})",
                body=f"Permintaan peminjaman {code} ditolak: {spec.rejection}",
                when=when,
                **ref,
            )
        elif spec.status == RS.CANCELLED:
            when = at(spec.closed, 15)
            log_all(
                "BORROWING_CANCELLED",
                f"Peminjaman {code} dibatalkan: {spec.rejection}",
                when,
                requester,
            )
            _notify(
                ctx,
                _admins_of(ctx, spec.source),
                type_="borrowing_cancelled",
                title=f"Peminjaman dibatalkan ({code})",
                body=f"Permintaan peminjaman {code} dibatalkan oleh pemohon: {spec.rejection}",
                when=when,
                **ref,
            )
        elif spec.status == RS.EXPIRED:
            _notify(
                ctx,
                [requester, *_admins_of(ctx, spec.target), *_admins_of(ctx, spec.source)],
                type_="borrowing_expired",
                title=f"Peminjaman kedaluwarsa ({code})",
                body=(
                    f"Permintaan peminjaman {code} kedaluwarsa karena melewati "
                    "tanggal mulai atau batas tunggu persetujuan 7 hari."
                ),
                when=at(spec.closed, 0, 5),
                **ref,
            )
        elif spec.status == RS.OVERDUE:
            _notify(
                ctx,
                [requester, *_admins_of(ctx, spec.target), *_admins_of(ctx, spec.source)],
                type_="borrowing_overdue",
                title=f"Peminjaman terlambat ({code})",
                body=(
                    f"Peminjaman {code} telah melewati batas kembali "
                    f"{request.expected_return_date.isoformat()}."
                ),
                when=at(spec.due + 1, 0, 5),
                **ref,
            )

        for ext in spec.extensions:
            when = at(-ext.requested_days_ago, 9)
            previous = day(spec.due)
            ctx.session.add(
                BorrowingExtension(
                    id=uuid.uuid4(),
                    company_id=ctx.company.id,
                    borrowing_request_id=request.id,
                    requested_by_user_id=requester.id,
                    reviewed_by_user_id=(
                        source_admin.id if ext.status != BorrowingExtensionStatus.PENDING else None
                    ),
                    previous_expected_return_date=previous,
                    requested_expected_return_date=day(ext.new_due_offset),
                    reason=ext.reason,
                    status=ext.status,
                    review_notes=ext.review_notes,
                    reviewed_at=(
                        at(-ext.reviewed_days_ago, 11)
                        if ext.reviewed_days_ago is not None
                        else None
                    ),
                    created_at=when,
                )
            )
            _notify(
                ctx,
                _admins_of(ctx, spec.source),
                type_="borrowing_extension_requested",
                title=f"Pengajuan perpanjangan ({code})",
                body=(
                    f"Peminjam mengajukan perpanjangan {code} hingga "
                    f"{day(ext.new_due_offset).isoformat()}."
                ),
                when=when,
                **ref,
            )

        returned_count = 0
        lost: list[Asset] = []
        for item_spec, asset in zip(spec.items, assets, strict=True):
            item = BorrowingItem(
                id=uuid.uuid4(),
                company_id=ctx.company.id,
                borrowing_request_id=request.id,
                asset_id=asset.id,
                status=item_spec.status,
                rejection_reason=(
                    spec.rejection if item_spec.status in (IS.REJECTED, IS.CANCELLED) else None
                ),
                return_notes=item_spec.notes,
                created_at=created,
            )
            if item_spec.return_requested_days_ago is not None:
                when = at(-item_spec.return_requested_days_ago, 14)
                item.return_requested_at = when
                item.return_requested_by_user_id = target_admin.id
                log_all(
                    "BORROWING_RETURN_REQUESTED",
                    f"Pengembalian diajukan untuk {code}. Catatan: {item_spec.notes}",
                    when,
                    target_admin,
                    [asset],
                )
                _notify(
                    ctx,
                    _admins_of(ctx, spec.source),
                    type_="borrowing_return_requested",
                    title=f"Pengembalian aset diajukan ({code})",
                    body=f"Kantor peminjam mengajukan pengembalian 1 aset pada {code}.",
                    when=when,
                    **ref,
                )
            if item_spec.condition is not None and item_spec.returned_days_ago is not None:
                when = at(-item_spec.returned_days_ago, 15)
                item.returned_at = when
                item.return_condition = item_spec.condition
                item.return_confirmed_by_user_id = source_admin.id
                returned_count += 1
                if item_spec.condition == RC.GOOD:
                    asset.condition, asset.operational_status = AC.GOOD, AS.AVAILABLE
                    asset.current_office_id = source.id
                    action, desc = (
                        "BORROWING_RETURNED",
                        f"Aset dikembalikan dalam kondisi baik ({code}).",
                    )
                elif item_spec.condition == RC.DAMAGED:
                    asset.condition, asset.operational_status = AC.DAMAGED, AS.UNDER_MAINTENANCE
                    asset.current_office_id = source.id
                    action, desc = (
                        "BORROWING_RETURNED",
                        f"Aset dikembalikan dalam kondisi rusak ({code}).",
                    )
                else:
                    asset.operational_status = AS.LOST
                    asset.depreciation_stopped_at = when.date()
                    lost.append(asset)
                    action, desc = (
                        "BORROWING_ASSET_LOST",
                        f"Aset dilaporkan hilang saat peminjaman ({code}).",
                    )
                if item_spec.notes:
                    desc = f"{desc} Catatan: {item_spec.notes}"
                _log(
                    ctx,
                    asset,
                    source_admin,
                    action,
                    desc,
                    when,
                    new={
                        "borrowing_request_id": str(request.id),
                        "request_code": code,
                        "return_condition": item_spec.condition.value,
                    },
                )
            ctx.session.add(item)

        if returned_count:
            when = at(
                min(-i.returned_days_ago for i in spec.items if i.returned_days_ago is not None), 15
            )
            _notify(
                ctx,
                [requester, *_admins_of(ctx, spec.target)],
                type_="borrowing_returned",
                title=f"Pengembalian dikonfirmasi ({code})",
                body=f"Kantor asal mengonfirmasi pengembalian {returned_count} aset pada {code}.",
                when=when,
                **ref,
            )
        if lost:
            codes = ", ".join(a.asset_code for a in lost)
            _notify(
                ctx,
                [*_admins_of(ctx, spec.source), *_company_admins(ctx)],
                type_="borrowing_asset_lost",
                title=f"Aset hilang saat peminjaman ({code})",
                body=(
                    f"Aset {codes} pada peminjaman {code} dilaporkan hilang "
                    "dan penyusutannya dihentikan."
                ),
                when=at(spec.closed, 15, 5),
                **ref,
            )
        await ctx.session.flush()


# --------------------------------------------------------------------------- #
# Entry point
# --------------------------------------------------------------------------- #
def _write_credentials(path: Path, password: str) -> None:
    lines = [
        "# Demo team accounts for PT Demo AssetTrack (generated by seed_demo_company.py).",
        "# Local only; this file is git-ignored. Every member below uses DEMO_TEAM_PASSWORD.",
        f"DEMO_TEAM_PASSWORD={password}",
    ]
    for spec in MEMBERS:
        key = spec.key.replace(".", "_").upper()
        state = "" if spec.is_active else "  # nonaktif"
        lines.append(f"DEMO_{key}_EMAIL={spec.key}@{EMAIL_DOMAIN}{state}")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


async def run(owner_email: str, *, confirm: bool, credentials_out: Path) -> int:
    settings = get_settings()
    if settings.environment != "development":
        print(f"STOP Skrip ini hanya untuk development (ENVIRONMENT={settings.environment}).")
        return 2

    try:
        async with bypass_rls_session() as session:
            owner = await session.scalar(
                select(User).where(func.lower(User.email) == owner_email.lower())
            )
            if owner is None or owner.role != UserRole.COMPANY_OWNER or owner.company_id is None:
                print(f"STOP {owner_email} bukan Company Owner yang terdaftar.")
                return 2
            company = await session.get(Company, owner.company_id)
            assert company is not None

            before = await count_company_rows(session, company.id)
            print(f"Perusahaan: {company.name}")
            print("Data saat ini: " + ", ".join(f"{k}={v}" for k, v in before.items() if v))
            if not confirm:
                print("Dry run. Tambahkan --yes untuk menghapus dan mengisi ulang data.")
                await session.rollback()
                return 0

            await reset_company(session, company.id, owner.id)
            password = os.environ.get("DEMO_TEAM_PASSWORD") or secrets.token_urlsafe(12)
            ctx = Context(session=session, company=company, owner=owner)
            await seed_organization(ctx, hash_password(password))
            await seed_subscription(ctx)
            await seed_assets(ctx)
            await seed_borrowings(ctx)
            after = await count_company_rows(session, company.id)
    finally:
        await dispose_engine()

    _write_credentials(credentials_out, password)
    print("OK  Data demo dibuat ulang (satu transaksi).")
    print("    " + ", ".join(f"{k}={v}" for k, v in after.items()))
    print(f"    Akun tim dan password tersimpan di {credentials_out} (git-ignored).")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Reset dan isi ulang data perusahaan demo.")
    parser.add_argument("--owner-email", required=True, help="Email Company Owner perusahaan demo.")
    parser.add_argument("--yes", action="store_true", help="Benar-benar hapus dan isi ulang data.")
    parser.add_argument(
        "--credentials-out",
        type=Path,
        default=DEFAULT_CREDENTIALS_OUT,
        help="File .env.local tujuan untuk akun tim.",
    )
    args = parser.parse_args()
    return asyncio.run(
        run(args.owner_email, confirm=args.yes, credentials_out=args.credentials_out)
    )


if __name__ == "__main__":
    raise SystemExit(main())
