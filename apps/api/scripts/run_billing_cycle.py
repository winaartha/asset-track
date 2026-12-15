#!/usr/bin/env python
"""Run one billing-cycle evaluation pass (module 04, task 2.4).

Applies every due transition across all tenants:

- ``past_due`` subscriptions whose 7-day Grace Period expired are moved to
  ``Free`` and their Soft Lock flag is recomputed;
- ``active`` subscriptions whose ``current_period_end`` passed apply the
  scheduled downgrade (or cancellation) stored in
  ``pending_downgrade_plan_id``.

The job is idempotent and safe to run repeatedly, so it can be scheduled as a
daily cron/worker task. It uses the audited bypass-RLS session because a worker
has no single tenant context.

Usage (from ``apps/api``):

    python scripts/run_billing_cycle.py

The database URL comes from ``DATABASE_URL`` (runtime role). Run
``alembic upgrade head`` first.
"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

# Make `app` importable when the script is executed from anywhere.
API_ROOT = Path(__file__).resolve().parents[1]
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from app.core.database import bypass_rls_session, dispose_engine  # noqa: E402
from app.modules.subscriptions.billing_cycle import (  # noqa: E402
    run_billing_cycle,
)


async def _run() -> int:
    try:
        async with bypass_rls_session() as session:
            report = await run_billing_cycle(session)
    finally:
        await dispose_engine()

    print(f"OK  Evaluasi billing selesai pada {report.evaluated_at.isoformat()}")
    print(f"    Perubahan paket : {report.downgraded_count}")
    for change in report.changes:
        print(
            f"    - {change.company_id} : {change.from_plan_code} -> "
            f"{change.to_plan_code} ({change.reason})"
        )
    print(f"    Soft Lock aktif : {len(report.soft_locked_subscription_ids)}")
    return 0


def main() -> int:
    return asyncio.run(_run())


if __name__ == "__main__":
    raise SystemExit(main())
