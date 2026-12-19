"""Unit tests for the ``depreciation_stopped_at`` lifecycle hook (module 07, task 1.3)."""

from __future__ import annotations

from datetime import date
from types import SimpleNamespace

import pytest

from app.db.models import AssetOperationalStatus as Status
from app.modules.depreciation.lifecycle import sync_depreciation_stop

TODAY = date(2026, 12, 20)
EARLIER = date(2026, 6, 1)


def _asset(status: Status, stopped_at: date | None = None) -> SimpleNamespace:
    return SimpleNamespace(operational_status=status, depreciation_stopped_at=stopped_at)


@pytest.mark.parametrize("terminal", [Status.RETIRED, Status.LOST])
@pytest.mark.parametrize(
    "previous",
    [Status.AVAILABLE, Status.BORROWED, Status.UNDER_MAINTENANCE, None],
)
def test_entering_retired_or_lost_sets_stop_date(terminal: Status, previous: Status | None) -> None:
    asset = _asset(terminal)

    changed = sync_depreciation_stop(asset, previous_status=previous, on_date=TODAY)

    assert changed is True
    assert asset.depreciation_stopped_at == TODAY


@pytest.mark.parametrize("terminal", [Status.RETIRED, Status.LOST])
@pytest.mark.parametrize("reactivated", [Status.AVAILABLE, Status.UNDER_MAINTENANCE])
def test_reactivation_clears_stop_date(terminal: Status, reactivated: Status) -> None:
    asset = _asset(reactivated, stopped_at=EARLIER)

    changed = sync_depreciation_stop(asset, previous_status=terminal, on_date=TODAY)

    assert changed is True
    assert asset.depreciation_stopped_at is None


@pytest.mark.parametrize(
    ("previous", "current"),
    [(Status.RETIRED, Status.LOST), (Status.LOST, Status.RETIRED), (Status.LOST, Status.LOST)],
)
def test_moving_between_terminal_statuses_keeps_original_stop_date(
    previous: Status, current: Status
) -> None:
    asset = _asset(current, stopped_at=EARLIER)

    changed = sync_depreciation_stop(asset, previous_status=previous, on_date=TODAY)

    assert changed is False
    assert asset.depreciation_stopped_at == EARLIER


def test_terminal_asset_missing_stop_date_is_repaired() -> None:
    asset = _asset(Status.LOST, stopped_at=None)

    changed = sync_depreciation_stop(asset, previous_status=Status.RETIRED, on_date=TODAY)

    assert changed is True
    assert asset.depreciation_stopped_at == TODAY


@pytest.mark.parametrize(
    ("previous", "current"),
    [
        (Status.AVAILABLE, Status.UNDER_MAINTENANCE),
        (Status.UNDER_MAINTENANCE, Status.AVAILABLE),
        (None, Status.AVAILABLE),
    ],
)
def test_non_terminal_changes_do_not_touch_stop_date(
    previous: Status | None, current: Status
) -> None:
    asset = _asset(current)

    changed = sync_depreciation_stop(asset, previous_status=previous, on_date=TODAY)

    assert changed is False
    assert asset.depreciation_stopped_at is None
