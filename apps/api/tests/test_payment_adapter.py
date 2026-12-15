"""Payment adapter contracts and simulator determinism (module 04, task 2.2).

These tests are pure unit tests (no database): they pin the interface the
billing service depends on, the stable checkout reference, and the callback
normalization used by both the simulator buttons and a future real gateway
webhook.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from decimal import Decimal

import pytest

from app.db.models import Invoice
from app.modules.subscriptions.payments import (
    INTERNAL_SIMULATOR,
    CheckoutSession,
    InternalSimulatorAdapter,
    InvalidPaymentCallbackError,
    PaymentOutcome,
    PaymentProviderAdapter,
)


def _invoice(**overrides: object) -> Invoice:
    values: dict[str, object] = {
        "id": uuid.uuid4(),
        "company_id": uuid.uuid4(),
        "subscription_id": uuid.uuid4(),
        "plan_id": uuid.uuid4(),
        "amount": Decimal("149000.00"),
        "currency": "IDR",
        "status": "pending",
        "provider": INTERNAL_SIMULATOR,
        "external_reference": None,
    }
    values.update(overrides)
    return Invoice(**values)


def test_simulator_implements_the_adapter_contract() -> None:
    adapter = InternalSimulatorAdapter()
    assert isinstance(adapter, PaymentProviderAdapter)
    assert adapter.name == INTERNAL_SIMULATOR


async def test_checkout_is_deterministic_and_never_duplicates_reference() -> None:
    adapter = InternalSimulatorAdapter()
    invoice = _invoice()

    first = await adapter.create_checkout(invoice)
    second = await adapter.create_checkout(invoice)

    assert isinstance(first, CheckoutSession)
    assert first == second
    assert first.invoice_id == invoice.id
    assert first.provider == INTERNAL_SIMULATOR
    assert first.external_reference == f"SIM-{invoice.id.hex.upper()}"
    assert first.checkout_url == f"/api/v1/subscriptions/checkout/{invoice.id}"
    assert first.amount == Decimal("149000.00")
    assert first.currency == "IDR"
    assert first.status == "pending"


async def test_checkout_rejects_non_pending_invoice() -> None:
    adapter = InternalSimulatorAdapter()
    with pytest.raises(InvalidPaymentCallbackError):
        await adapter.create_checkout(_invoice(status="paid"))


@pytest.mark.parametrize(
    ("payload_outcome", "expected"),
    [
        ("success", PaymentOutcome.SUCCEEDED),
        ("paid", PaymentOutcome.SUCCEEDED),
        ("failed", PaymentOutcome.FAILED),
        ("denied", PaymentOutcome.FAILED),
    ],
)
async def test_callback_normalizes_outcomes(
    payload_outcome: str, expected: PaymentOutcome
) -> None:
    adapter = InternalSimulatorAdapter()
    invoice = _invoice(external_reference="SIM-ABC")
    occurred_at = datetime(2026, 12, 15, 9, 30, tzinfo=UTC)

    callback = await adapter.handle_callback(
        {
            "invoice_id": str(invoice.id),
            "provider": INTERNAL_SIMULATOR,
            "external_reference": "SIM-ABC",
            "outcome": payload_outcome,
            "occurred_at": occurred_at.isoformat(),
            "paid_amount": "149000",
        }
    )

    assert callback.invoice_id == invoice.id
    assert callback.provider == INTERNAL_SIMULATOR
    assert callback.external_reference == "SIM-ABC"
    assert callback.outcome is expected
    assert callback.succeeded is (expected is PaymentOutcome.SUCCEEDED)
    assert callback.occurred_at == occurred_at
    assert callback.raw["paid_amount"] == "149000"


async def test_simulate_builds_the_same_payload_as_a_webhook() -> None:
    adapter = InternalSimulatorAdapter()
    invoice = _invoice()

    success = await adapter.simulate(invoice, success=True)
    failure = await adapter.simulate(invoice, success=False)

    assert success.outcome is PaymentOutcome.SUCCEEDED
    assert failure.outcome is PaymentOutcome.FAILED
    assert success.external_reference == adapter.reference_for(invoice.id)
    assert failure.external_reference == success.external_reference
    assert success.raw["provider"] == INTERNAL_SIMULATOR


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"invoice_id": "not-a-uuid", "outcome": "success"},
        {"invoice_id": str(uuid.uuid4()), "outcome": "unknown"},
        {
            "invoice_id": str(uuid.uuid4()),
            "outcome": "success",
            "external_reference": "SIM-X",
            "provider": "midtrans",
        },
        {
            "invoice_id": str(uuid.uuid4()),
            "outcome": "success",
            "external_reference": "SIM-X",
            "occurred_at": "not-a-date",
        },
    ],
)
async def test_callback_rejects_invalid_payloads(payload: dict[str, str]) -> None:
    adapter = InternalSimulatorAdapter()
    with pytest.raises(InvalidPaymentCallbackError):
        await adapter.handle_callback(payload)
