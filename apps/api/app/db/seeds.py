"""Data seeds used by the bootstrap migration (task 1.1).

Resolved: module `05-organization-and-offices` no longer owns the default
category seeder (commit fc1ccfa moved it here to avoid duplicate seeding).
"""

from __future__ import annotations

from decimal import Decimal

# PRD Bagian 18 — Subscription Feature Comparison.
SUBSCRIPTION_PLANS: list[dict] = [
    {
        "code": "free",
        "name": "Free",
        "description": "Coba AssetTrack untuk satu kantor kecil.",
        "price_monthly": Decimal("0.00"),
        "sort_order": 10,
        "max_offices": 1,
        "max_offices_unlimited": False,
        "max_assets": 25,
        "max_assets_unlimited": False,
        "max_users": 3,
        "max_users_unlimited": False,
        "inter_office_borrowing": False,
        "company_dashboard": False,
        "full_reports": False,
        "export_reports": False,
        "email_alerts": False,
        "entitlements_json": {
            "max_offices": 1,
            "max_assets": 25,
            "max_users": 3,
            "inter_office_borrowing": False,
            "company_dashboard": False,
            "full_reports": False,
            "export_reports": False,
            "email_alerts": False,
        },
    },
    {
        "code": "pro",
        "name": "Pro",
        "description": "Pengelolaan aset multi-kantor dengan peminjaman.",
        "price_monthly": Decimal("149000.00"),
        "sort_order": 20,
        "max_offices": 5,
        "max_offices_unlimited": False,
        "max_assets": 500,
        "max_assets_unlimited": False,
        "max_users": 25,
        "max_users_unlimited": False,
        "inter_office_borrowing": True,
        "company_dashboard": True,
        "full_reports": True,
        "export_reports": True,
        "email_alerts": True,
        "entitlements_json": {
            "max_offices": 5,
            "max_assets": 500,
            "max_users": 25,
            "inter_office_borrowing": True,
            "company_dashboard": True,
            "full_reports": True,
            "export_reports": True,
            "email_alerts": True,
        },
    },
    {
        "code": "enterprise",
        "name": "Enterprise",
        "description": "Kuota tanpa batas untuk organisasi besar.",
        "price_monthly": Decimal("499000.00"),
        "sort_order": 30,
        "max_offices": 0,
        "max_offices_unlimited": True,
        "max_assets": 0,
        "max_assets_unlimited": True,
        "max_users": 0,
        "max_users_unlimited": True,
        "inter_office_borrowing": True,
        "company_dashboard": True,
        "full_reports": True,
        "export_reports": True,
        "email_alerts": True,
        "entitlements_json": {
            "max_offices": None,
            "max_assets": None,
            "max_users": None,
            "inter_office_borrowing": True,
            "company_dashboard": True,
            "full_reports": True,
            "export_reports": True,
            "email_alerts": True,
        },
    },
]

# Default categories inserted for every new company at registration.
DEFAULT_ASSET_CATEGORIES: list[dict] = [
    ("Elektronik & IT", "Laptop, komputer, printer, perangkat jaringan."),
    ("Furnitur", "Meja, kursi, lemari, dan perabot kantor."),
    ("Kendaraan", "Kendaraan operasional perusahaan."),
    ("Peralatan Kantor", "Peralatan dan perlengkapan pendukung kantor."),
]
