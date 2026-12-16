"""Unit tests for the asset condition/status state machine (module 06, task 2.1).

Pure, database-free tests covering PRD Bagian 13 and the scenarios of
``specs/asset-condition-status/spec.md``:

- invalid ``damaged``/``under_repair`` + ``available`` combinations -> 422;
- automatic ``available`` -> ``under_maintenance`` when an asset is reported
  damaged/under repair;
- manual ``borrowed`` -> ``available`` is refused with 409;
- terminal ``retired``/``lost`` changes are restricted to admin roles (403).
"""

from __future__ import annotations

import pytest

from app.core.errors import ConflictError, ForbiddenError, ValidationFailedError
from app.db.models import AssetCondition, AssetOperationalStatus, UserRole
from app.modules.assets.condition_status import ConditionStatusValidator

GOOD = AssetCondition.GOOD
DAMAGED = AssetCondition.DAMAGED
UNDER_REPAIR = AssetCondition.UNDER_REPAIR

AVAILABLE = AssetOperationalStatus.AVAILABLE
BORROWED = AssetOperationalStatus.BORROWED
UNDER_MAINTENANCE = AssetOperationalStatus.UNDER_MAINTENANCE
RETIRED = AssetOperationalStatus.RETIRED
LOST = AssetOperationalStatus.LOST

ADMIN_ROLES = [
    UserRole.OFFICE_ADMIN,
    UserRole.COMPANY_ADMIN,
    UserRole.COMPANY_OWNER,
]


def _validator(role: UserRole = UserRole.INVENTORY_MANAGER) -> ConditionStatusValidator:
    return ConditionStatusValidator(role)


# --------------------------------------------------------------------------- #
# Creation matrix (AC-02)
# --------------------------------------------------------------------------- #


def test_create_accepts_a_good_available_asset() -> None:
    decision = _validator().validate_create(condition=GOOD, operational_status=AVAILABLE)

    assert decision.condition is GOOD
    assert decision.operational_status is AVAILABLE
    assert decision.auto_maintenance is False


@pytest.mark.parametrize("condition", [DAMAGED, UNDER_REPAIR])
def test_create_rejects_an_impaired_asset_marked_available(
    condition: AssetCondition,
) -> None:
    with pytest.raises(ValidationFailedError) as exc_info:
        _validator().validate_create(condition=condition, operational_status=AVAILABLE)

    assert exc_info.value.status_code == 422
    assert exc_info.value.code == "ASSET_CONDITION_STATUS_INVALID"
    assert exc_info.value.details == {
        "condition": condition.value,
        "operational_status": "available",
        "reason": "impaired_asset_cannot_be_available",
    }


def test_create_rejects_an_asset_under_repair_marked_borrowed() -> None:
    with pytest.raises(ValidationFailedError) as exc_info:
        _validator().validate_create(condition=UNDER_REPAIR, operational_status=BORROWED)

    assert exc_info.value.status_code == 422
    assert exc_info.value.details["reason"] == "asset_under_repair_cannot_be_borrowed"


def test_create_allows_a_damaged_asset_that_is_not_available() -> None:
    decision = _validator().validate_create(condition=DAMAGED, operational_status=UNDER_MAINTENANCE)

    assert decision.condition is DAMAGED
    assert decision.operational_status is UNDER_MAINTENANCE


@pytest.mark.parametrize("status", [RETIRED, LOST])
def test_create_rejects_terminal_status_for_inventory_manager(
    status: AssetOperationalStatus,
) -> None:
    with pytest.raises(ForbiddenError) as exc_info:
        _validator(UserRole.INVENTORY_MANAGER).validate_create(
            condition=GOOD, operational_status=status
        )

    assert exc_info.value.status_code == 403
    assert exc_info.value.code == "ASSET_TERMINAL_STATUS_FORBIDDEN"
    assert exc_info.value.details["current_role"] == "inventory_manager"


@pytest.mark.parametrize("role", ADMIN_ROLES)
def test_create_allows_terminal_status_for_admin_roles(role: UserRole) -> None:
    decision = _validator(role).validate_create(condition=GOOD, operational_status=RETIRED)

    assert decision.operational_status is RETIRED


# --------------------------------------------------------------------------- #
# Automatic maintenance transition
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize("condition", [DAMAGED, UNDER_REPAIR])
def test_available_asset_reported_impaired_moves_to_under_maintenance(
    condition: AssetCondition,
) -> None:
    decision = _validator().resolve(
        current_condition=GOOD,
        current_status=AVAILABLE,
        requested_condition=condition,
    )

    assert decision.condition is condition
    assert decision.operational_status is UNDER_MAINTENANCE
    assert decision.auto_maintenance is True


def test_auto_maintenance_also_applies_when_the_client_resends_available() -> None:
    decision = _validator().resolve(
        current_condition=GOOD,
        current_status=AVAILABLE,
        requested_condition=DAMAGED,
        requested_status=AVAILABLE,
    )

    assert decision.operational_status is UNDER_MAINTENANCE
    assert decision.auto_maintenance is True


def test_explicit_under_maintenance_is_kept_without_auto_flag() -> None:
    decision = _validator().resolve(
        current_condition=GOOD,
        current_status=AVAILABLE,
        requested_condition=DAMAGED,
        requested_status=UNDER_MAINTENANCE,
    )

    assert decision.operational_status is UNDER_MAINTENANCE
    assert decision.auto_maintenance is False


# --------------------------------------------------------------------------- #
# Invalid edits
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize("condition", [DAMAGED, UNDER_REPAIR])
def test_impaired_asset_cannot_be_switched_to_available(
    condition: AssetCondition,
) -> None:
    with pytest.raises(ValidationFailedError) as exc_info:
        _validator().resolve(
            current_condition=condition,
            current_status=UNDER_MAINTENANCE,
            requested_status=AVAILABLE,
        )

    assert exc_info.value.status_code == 422
    assert exc_info.value.code == "ASSET_CONDITION_STATUS_INVALID"


def test_borrowed_asset_cannot_be_marked_available_manually() -> None:
    with pytest.raises(ConflictError) as exc_info:
        _validator(UserRole.COMPANY_OWNER).resolve(
            current_condition=GOOD,
            current_status=BORROWED,
            requested_status=AVAILABLE,
        )

    assert exc_info.value.status_code == 409
    assert exc_info.value.code == "ASSET_BORROWED_RETURN_REQUIRED"
    assert exc_info.value.details == {
        "current_operational_status": "borrowed",
        "requested_operational_status": "available",
    }


def test_borrowed_asset_may_be_reported_damaged_before_check_in() -> None:
    decision = _validator().resolve(
        current_condition=GOOD,
        current_status=BORROWED,
        requested_condition=DAMAGED,
    )

    assert decision.condition is DAMAGED
    # Still borrowed until the return inspection closes the loan.
    assert decision.operational_status is BORROWED


def test_borrowed_asset_cannot_be_under_repair() -> None:
    with pytest.raises(ValidationFailedError) as exc_info:
        _validator().resolve(
            current_condition=GOOD,
            current_status=BORROWED,
            requested_condition=UNDER_REPAIR,
        )

    assert exc_info.value.details["reason"] == "asset_under_repair_cannot_be_borrowed"


# --------------------------------------------------------------------------- #
# Terminal status roles
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize("status", [RETIRED, LOST])
def test_inventory_manager_cannot_set_terminal_status(
    status: AssetOperationalStatus,
) -> None:
    with pytest.raises(ForbiddenError) as exc_info:
        _validator(UserRole.INVENTORY_MANAGER).resolve(
            current_condition=GOOD,
            current_status=AVAILABLE,
            requested_status=status,
        )

    assert exc_info.value.status_code == 403
    assert exc_info.value.code == "ASSET_TERMINAL_STATUS_FORBIDDEN"


@pytest.mark.parametrize("status", [RETIRED, LOST])
def test_inventory_manager_cannot_reactivate_terminal_status(
    status: AssetOperationalStatus,
) -> None:
    with pytest.raises(ForbiddenError):
        _validator(UserRole.INVENTORY_MANAGER).resolve(
            current_condition=GOOD,
            current_status=status,
            requested_status=AVAILABLE,
        )


def test_inventory_manager_cannot_change_condition_of_a_terminal_asset() -> None:
    with pytest.raises(ForbiddenError):
        _validator(UserRole.INVENTORY_MANAGER).resolve(
            current_condition=GOOD,
            current_status=RETIRED,
            requested_condition=DAMAGED,
        )


@pytest.mark.parametrize("role", ADMIN_ROLES)
def test_admin_roles_can_set_terminal_status(role: UserRole) -> None:
    decision = _validator(role).resolve(
        current_condition=GOOD,
        current_status=AVAILABLE,
        requested_status=RETIRED,
    )

    assert decision.operational_status is RETIRED


@pytest.mark.parametrize("role", ADMIN_ROLES)
def test_admin_roles_can_reactivate_terminal_status(role: UserRole) -> None:
    decision = _validator(role).resolve(
        current_condition=GOOD,
        current_status=LOST,
        requested_status=AVAILABLE,
    )

    assert decision.operational_status is AVAILABLE


def test_admin_can_reactivate_a_terminal_asset_into_maintenance() -> None:
    decision = _validator(UserRole.OFFICE_ADMIN).resolve(
        current_condition=DAMAGED,
        current_status=RETIRED,
        requested_status=UNDER_MAINTENANCE,
    )

    assert decision.condition is DAMAGED
    assert decision.operational_status is UNDER_MAINTENANCE


def test_terminal_asset_noop_is_allowed_for_inventory_manager() -> None:
    decision = _validator(UserRole.INVENTORY_MANAGER).resolve(
        current_condition=GOOD,
        current_status=RETIRED,
        requested_status=RETIRED,
        requested_condition=GOOD,
    )

    assert decision.operational_status is RETIRED


def test_borrowed_asset_can_be_marked_lost_by_an_admin() -> None:
    decision = _validator(UserRole.COMPANY_ADMIN).resolve(
        current_condition=GOOD,
        current_status=BORROWED,
        requested_status=LOST,
    )

    assert decision.operational_status is LOST
