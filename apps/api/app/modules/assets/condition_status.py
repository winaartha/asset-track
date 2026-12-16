"""Central condition vs operational-status state machine (module 06, task 2.1).

PRD Bagian 13 separates the *physical* condition of an asset from its
*operational* availability. Domain code (the asset CRUD endpoints, the borrowing
workflow, and future importers) must never write an inconsistent pair, so every
transition goes through :class:`ConditionStatusValidator` instead of ad-hoc
``if`` checks.

Rules enforced here:

1. ``damaged``/``under_repair`` assets can never be ``available`` (HTTP 422).
   ``under_repair`` assets can never be ``borrowed`` either.
2. An ``available`` asset whose condition becomes ``damaged``/``under_repair``
   is moved automatically to ``under_maintenance``.
3. A ``borrowed`` asset cannot be flipped back to ``available`` through the
   normal edit form; the borrowing return workflow owns that transition
   (HTTP 409).
4. Terminal statuses ``retired``/``lost`` may only be set or left by
   ``office_admin``, ``company_admin`` or ``company_owner``; an
   ``inventory_manager`` gets HTTP 403.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final

from app.core.errors import ConflictError, ForbiddenError, ValidationFailedError
from app.db.models import AssetCondition, AssetOperationalStatus, UserRole

IMPAIRED_CONDITIONS: Final[frozenset[AssetCondition]] = frozenset(
    {AssetCondition.DAMAGED, AssetCondition.UNDER_REPAIR}
)
TERMINAL_STATUSES: Final[frozenset[AssetOperationalStatus]] = frozenset(
    {AssetOperationalStatus.RETIRED, AssetOperationalStatus.LOST}
)
TERMINAL_STATUS_ROLES: Final[frozenset[UserRole]] = frozenset(
    {
        UserRole.COMPANY_OWNER,
        UserRole.COMPANY_ADMIN,
        UserRole.OFFICE_ADMIN,
    }
)


@dataclass(frozen=True, slots=True)
class AssetStatusDecision:
    """Validated condition/status pair to persist on the asset."""

    condition: AssetCondition
    operational_status: AssetOperationalStatus
    auto_maintenance: bool = False


class ConditionStatusValidator:
    """Validate and normalise condition/status transitions for one actor."""

    def __init__(self, actor_role: UserRole) -> None:
        self._actor_role = UserRole(actor_role)

    @property
    def can_manage_terminal_status(self) -> bool:
        """Whether the actor may set or reactivate ``retired``/``lost``."""
        return self._actor_role in TERMINAL_STATUS_ROLES

    def resolve(
        self,
        *,
        current_condition: AssetCondition,
        current_status: AssetOperationalStatus,
        requested_condition: AssetCondition | None = None,
        requested_status: AssetOperationalStatus | None = None,
    ) -> AssetStatusDecision:
        """Validate an edit and return the pair that should be persisted.

        ``requested_*`` are ``None`` when the field is absent from the PATCH
        payload. The returned status may differ from the request because an
        impaired condition on an ``available`` asset is normalised to
        ``under_maintenance``.
        """
        current_condition = AssetCondition(current_condition)
        current_status = AssetOperationalStatus(current_status)
        requested_condition = (
            AssetCondition(requested_condition) if requested_condition is not None else None
        )
        requested_status = (
            AssetOperationalStatus(requested_status) if requested_status is not None else None
        )
        condition = requested_condition if requested_condition is not None else current_condition
        status = requested_status if requested_status is not None else current_status

        if (
            current_status is AssetOperationalStatus.BORROWED
            and requested_status is AssetOperationalStatus.AVAILABLE
        ):
            raise ConflictError(
                "Status aset yang sedang dipinjam tidak dapat diubah manual menjadi "
                "tersedia. Selesaikan melalui alur pengembalian peminjaman.",
                code="ASSET_BORROWED_RETURN_REQUIRED",
                details={
                    "current_operational_status": current_status.value,
                    "requested_operational_status": requested_status.value,
                },
            )

        self._assert_terminal_role(
            current_status=current_status,
            requested_status=requested_status,
            current_condition=current_condition,
            requested_condition=requested_condition,
        )

        auto_maintenance = (
            current_status is AssetOperationalStatus.AVAILABLE
            and condition in IMPAIRED_CONDITIONS
            and (requested_status is None or requested_status is AssetOperationalStatus.AVAILABLE)
        )
        if auto_maintenance:
            status = AssetOperationalStatus.UNDER_MAINTENANCE

        self._assert_matrix(condition=condition, status=status)
        return AssetStatusDecision(
            condition=condition,
            operational_status=status,
            auto_maintenance=auto_maintenance,
        )

    def validate_create(
        self,
        *,
        condition: AssetCondition,
        operational_status: AssetOperationalStatus,
    ) -> AssetStatusDecision:
        """Validate the pair submitted for a brand-new asset."""
        condition = AssetCondition(condition)
        operational_status = AssetOperationalStatus(operational_status)
        self._assert_terminal_role(
            current_status=None,
            requested_status=operational_status,
            current_condition=None,
            requested_condition=condition,
        )
        self._assert_matrix(condition=condition, status=operational_status)
        return AssetStatusDecision(
            condition=condition,
            operational_status=operational_status,
        )

    def _assert_terminal_role(
        self,
        *,
        current_status: AssetOperationalStatus | None,
        requested_status: AssetOperationalStatus | None,
        current_condition: AssetCondition | None,
        requested_condition: AssetCondition | None,
    ) -> None:
        """Reject terminal-status changes/reactivations for non-admin roles."""
        status_changed = requested_status is not None and requested_status is not current_status
        condition_changed = (
            requested_condition is not None and requested_condition is not current_condition
        )
        terminal_involved = (
            current_status in TERMINAL_STATUSES or requested_status in TERMINAL_STATUSES
        )
        if (
            terminal_involved
            and (status_changed or condition_changed)
            and not self.can_manage_terminal_status
        ):
            raise ForbiddenError(
                "Hanya Office Admin, Company Admin, atau Company Owner yang dapat "
                "mengubah atau mereaktivasi status retired/lost.",
                code="ASSET_TERMINAL_STATUS_FORBIDDEN",
                details={
                    "required_roles": sorted(role.value for role in TERMINAL_STATUS_ROLES),
                    "current_role": self._actor_role.value,
                    "current_operational_status": (
                        current_status.value if current_status is not None else None
                    ),
                    "requested_operational_status": (
                        requested_status.value if requested_status is not None else None
                    ),
                },
            )

    @staticmethod
    def _assert_matrix(
        *,
        condition: AssetCondition,
        status: AssetOperationalStatus,
    ) -> None:
        """Enforce the PRD Bagian 13 condition/status matrix."""
        if condition is not AssetCondition.GOOD and status is AssetOperationalStatus.AVAILABLE:
            raise ValidationFailedError(
                "Aset dengan kondisi damaged/under_repair tidak boleh berstatus available.",
                code="ASSET_CONDITION_STATUS_INVALID",
                details={
                    "condition": condition.value,
                    "operational_status": status.value,
                    "reason": "impaired_asset_cannot_be_available",
                },
            )
        if condition is AssetCondition.UNDER_REPAIR and status is AssetOperationalStatus.BORROWED:
            raise ValidationFailedError(
                "Aset yang sedang diperbaiki tidak boleh berstatus borrowed.",
                code="ASSET_CONDITION_STATUS_INVALID",
                details={
                    "condition": condition.value,
                    "operational_status": status.value,
                    "reason": "asset_under_repair_cannot_be_borrowed",
                },
            )


__all__ = [
    "AssetStatusDecision",
    "ConditionStatusValidator",
    "IMPAIRED_CONDITIONS",
    "TERMINAL_STATUSES",
    "TERMINAL_STATUS_ROLES",
]
