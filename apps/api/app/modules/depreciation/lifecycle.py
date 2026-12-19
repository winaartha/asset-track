"""Depreciation lifecycle hook for operational-status changes (module 07, task 1.3).

BR-08 / PRD Bagian 14: depreciation stops when an asset becomes ``retired`` or
``lost`` and the book value freezes on that date. This module is the single
place that writes ``Asset.depreciation_stopped_at``; every flow that changes
``operational_status`` (asset edit form, asset creation, and later the
borrowing return inspection that marks an item ``lost``) must call
:func:`sync_depreciation_stop` right after setting the new status.
"""

from __future__ import annotations

from datetime import date
from typing import Final, Protocol

from app.db.models import AssetOperationalStatus

DEPRECIATION_STOP_STATUSES: Final[frozenset[AssetOperationalStatus]] = frozenset(
    {AssetOperationalStatus.RETIRED, AssetOperationalStatus.LOST}
)


class StatusTrackedAsset(Protocol):
    """Asset attributes touched by the hook (the ORM model satisfies this)."""

    operational_status: AssetOperationalStatus
    depreciation_stopped_at: date | None


def sync_depreciation_stop(
    asset: StatusTrackedAsset,
    *,
    previous_status: AssetOperationalStatus | None,
    on_date: date,
) -> bool:
    """Align ``depreciation_stopped_at`` with the asset's new status.

    - entering ``retired``/``lost`` (from any other status, or on creation with
      ``previous_status=None``) sets the stop date to ``on_date``;
    - leaving ``retired``/``lost`` (reactivation) clears it so depreciation
      resumes;
    - moving between ``retired`` and ``lost`` keeps the original stop date,
      because the value was already frozen when the asset first left service
      (a terminal asset that has no stop date yet gets ``on_date``).

    Returns ``True`` when ``depreciation_stopped_at`` was changed.
    """
    was_stopped = (
        previous_status is not None
        and AssetOperationalStatus(previous_status) in DEPRECIATION_STOP_STATUSES
    )
    is_stopped = AssetOperationalStatus(asset.operational_status) in DEPRECIATION_STOP_STATUSES

    new_value: date | None
    if is_stopped:
        if was_stopped and asset.depreciation_stopped_at is not None:
            return False
        new_value = on_date
    elif was_stopped:
        new_value = None
    else:
        return False

    if asset.depreciation_stopped_at == new_value:
        return False
    asset.depreciation_stopped_at = new_value
    return True


__all__ = ["DEPRECIATION_STOP_STATUSES", "sync_depreciation_stop"]
