"""Payment Adapter Pattern for the internal billing simulator (task 2.2).

PRD Bagian 17 requires the billing flow to depend on an abstract
``PaymentProviderAdapter`` so a real gateway (Midtrans/Xendit) can replace the
simulator in Fase 2 without touching the subscription state machine.

- :class:`PaymentProviderAdapter` is the contract: start a checkout for a
  ``pending`` invoice and normalize a provider callback into a
  :class:`PaymentCallback`.
- :class:`InternalSimulatorAdapter` implements it deterministically. It never
  talks to a network: the "checkout" is a stable reference derived from the
  invoice id, and the two test buttons (*Simulasikan Bayar Sukses/Gagal*) are
  expressed as ordinary callbacks — the same payload shape a real webhook would
  deliver. The billing service applies both through one code path, so the
  simulated success cannot bypass the state machine.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any
from uuid import UUID

from app.core.errors import ValidationFailedError
from app.db.models import Invoice

INTERNAL_SIMULATOR = "internal_simulator"
INVALID_PAYMENT_CALLBACK = "INVALID_PAYMENT_CALLBACK"


class PaymentOutcome(StrEnum):
    """Normalized result of a provider callback."""

    SUCCEEDED = "succeeded"
    FAILED = "failed"


@dataclass(frozen=True, slots=True)
class CheckoutSession:
    """Provider-side checkout handle for one invoice."""

    invoice_id: UUID
    provider: str
    external_reference: str
    checkout_url: str
    amount: Decimal
    currency: str
    status: str = "pending"


@dataclass(frozen=True, slots=True)
class PaymentCallback:
    """Normalized provider event consumed by the billing state machine."""

    invoice_id: UUID
    provider: str
    external_reference: str
    outcome: PaymentOutcome
    occurred_at: datetime
    raw: Mapping[str, Any] = field(default_factory=dict)

    @property
    def succeeded(self) -> bool:
        return self.outcome is PaymentOutcome.SUCCEEDED


class InvalidPaymentCallbackError(ValidationFailedError):
    """A provider callback payload is missing or contradicts the invoice."""

    code = INVALID_PAYMENT_CALLBACK
    message = "Payload callback pembayaran tidak valid."


class PaymentProviderAdapter(ABC):
    """Contract every payment provider adapter must implement.

    Implementations must be side-effect free with respect to the database: the
    billing service persists the returned checkout reference and applies the
    callback inside its own transaction.
    """

    name: str

    @abstractmethod
    async def create_checkout(self, invoice: Invoice) -> CheckoutSession:
        """Create (or reuse) the provider checkout for a pending invoice."""

    @abstractmethod
    async def handle_callback(self, payload: Mapping[str, Any]) -> PaymentCallback:
        """Normalize a raw provider callback payload.

        Raises:
            InvalidPaymentCallbackError: when the payload is incomplete, uses
                an unknown outcome, or belongs to another provider.
        """


#: Callback ``outcome`` vocabulary accepted from simulator payloads/webhooks.
_OUTCOMES: dict[str, PaymentOutcome] = {
    "success": PaymentOutcome.SUCCEEDED,
    "succeeded": PaymentOutcome.SUCCEEDED,
    "paid": PaymentOutcome.SUCCEEDED,
    "failed": PaymentOutcome.FAILED,
    "failure": PaymentOutcome.FAILED,
    "denied": PaymentOutcome.FAILED,
}


class InternalSimulatorAdapter(PaymentProviderAdapter):
    """Deterministic, offline adapter used for V1 testing and demos."""

    name = INTERNAL_SIMULATOR

    async def create_checkout(self, invoice: Invoice) -> CheckoutSession:
        if invoice.status != "pending":
            raise InvalidPaymentCallbackError(
                "Invoice tidak berada pada status pending.",
                details={"invoice_id": str(invoice.id), "status": invoice.status},
            )
        reference = self.reference_for(invoice.id)
        return CheckoutSession(
            invoice_id=invoice.id,
            provider=self.name,
            external_reference=reference,
            checkout_url=f"/api/v1/subscriptions/checkout/{invoice.id}",
            amount=invoice.amount,
            currency=invoice.currency,
            status=invoice.status,
        )

    async def handle_callback(self, payload: Mapping[str, Any]) -> PaymentCallback:
        raw_invoice_id = payload.get("invoice_id")
        try:
            invoice_id = UUID(str(raw_invoice_id))
        except (TypeError, ValueError) as exc:
            raise InvalidPaymentCallbackError(
                "Callback tidak memuat invoice_id yang valid.",
                details={"invoice_id": raw_invoice_id},
            ) from exc

        outcome_key = str(payload.get("outcome", "")).lower()
        outcome = _OUTCOMES.get(outcome_key)
        if outcome is None:
            raise InvalidPaymentCallbackError(
                "Outcome callback tidak dikenal.",
                details={"outcome": payload.get("outcome")},
            )

        provider = str(payload.get("provider") or self.name)
        if provider != self.name:
            raise InvalidPaymentCallbackError(
                "Callback berasal dari provider lain.",
                details={"provider": provider, "expected": self.name},
            )

        reference = payload.get("external_reference")
        if not reference:
            raise InvalidPaymentCallbackError(
                "Callback tidak memuat external_reference."
            )

        occurred_at = self._parse_occurred_at(payload.get("occurred_at"))
        return PaymentCallback(
            invoice_id=invoice_id,
            provider=provider,
            external_reference=str(reference),
            outcome=outcome,
            occurred_at=occurred_at,
            raw=dict(payload),
        )

    async def simulate(self, invoice: Invoice, *, success: bool) -> PaymentCallback:
        """Build the callback a real gateway would send for a test payment."""
        reference = invoice.external_reference or self.reference_for(invoice.id)
        payload = {
            "invoice_id": str(invoice.id),
            "provider": self.name,
            "external_reference": reference,
            "outcome": "success" if success else "failed",
            "occurred_at": datetime.now(UTC).isoformat(),
        }
        return await self.handle_callback(payload)

    @staticmethod
    def reference_for(invoice_id: UUID) -> str:
        """Stable provider reference: replaying checkout reuses the same id."""
        return f"SIM-{invoice_id.hex.upper()}"

    @staticmethod
    def _parse_occurred_at(value: Any) -> datetime:
        if value is None:
            return datetime.now(UTC)
        if isinstance(value, datetime):
            return value if value.tzinfo else value.replace(tzinfo=UTC)
        try:
            parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        except ValueError as exc:
            raise InvalidPaymentCallbackError(
                "Format occurred_at tidak valid.",
                details={"occurred_at": value},
            ) from exc
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


__all__ = [
    "INTERNAL_SIMULATOR",
    "INVALID_PAYMENT_CALLBACK",
    "CheckoutSession",
    "InternalSimulatorAdapter",
    "InvalidPaymentCallbackError",
    "PaymentCallback",
    "PaymentOutcome",
    "PaymentProviderAdapter",
]
