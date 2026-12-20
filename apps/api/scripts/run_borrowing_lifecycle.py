#!/usr/bin/env python
"""Run one borrowing lifecycle evaluation pass across all tenants (module 08, task 2.6).

Evaluates:
- ``pending_approval`` requests past start date or 7-day wait -> ``expired``;
- active loans past ``expected_return_date`` -> ``overdue``;
- H-1 and H-0 due-date reminders via ``NotificationDispatcher`` (idempotent).

Usage (from ``apps/api``):

    python scripts/run_borrowing_lifecycle.py [--as-of YYYY-MM-DD]
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from datetime import date
from pathlib import Path

API_ROOT = Path(__file__).resolve().parents[1]
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from app.core.database import bypass_rls_session, dispose_engine  # noqa: E402
from app.modules.borrowings.lifecycle import run_borrowing_lifecycle  # noqa: E402


async def _run(as_of: date | None) -> int:
    try:
        async with bypass_rls_session() as session:
            result = await run_borrowing_lifecycle(session, as_of_date=as_of)
    finally:
        await dispose_engine()

    print(f"OK  Evaluasi borrowing lifecycle pada {result.as_of_date.isoformat()}")
    print(f"    Expired  : {result.expired_count}")
    print(f"    Overdue  : {result.overdue_count}")
    print(f"    Reminded : {result.reminded_count}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluasi lifecycle peminjaman antarkantor")
    parser.add_argument(
        "--as-of",
        dest="as_of",
        type=date.fromisoformat,
        default=None,
        help="Tanggal evaluasi opsional (YYYY-MM-DD, default hari ini UTC).",
    )
    args = parser.parse_args()
    return asyncio.run(_run(args.as_of))


if __name__ == "__main__":
    raise SystemExit(main())
