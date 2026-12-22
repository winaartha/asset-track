"""Unit tests for MidtransSandboxAdapter, webhook verification, and sync-payment (issue #192)."""

from __future__ import annotations

import base64
import json
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest

from app.core.config import Settings
from app.modules.subscriptions import service
from app.modules.subscriptions.payments import (
    INTERNAL_SIMULATOR,
    MIDTRANS_PROVIDER,
    InternalSimulatorAdapter,
    InvalidPaymentCallbackError,
    MidtransSandboxAdapter,
    PaymentGatewayError,
    PaymentGatewayNotConfiguredError,
    PaymentOutcome,
    get_payment_adapter,
)


def _fake_invoice(
    *,
    status: str = "pending",
    provider: str = MIDTRANS_PROVIDER,
    amount: Decimal = Decimal("299000.00"),
    external_reference: str | None = None,
) -> SimpleNamespace:
    invoice_id = uuid.uuid4()
    return SimpleNamespace(
        id=invoice_id,
        company_id=uuid.uuid4(),
        subscription_id=uuid.uuid4(),
        plan_id=uuid.uuid4(),
        amount=amount,
        currency="IDR",
        status=status,
        provider=provider,
        external_reference=external_reference,
        paid_at=None,
        created_at=datetime.now(UTC),
        updated_at=datetime.now(UTC),
    )


def _mock_client(handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


async def test_midtrans_create_checkout_calls_snap_api_with_basic_auth() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["method"] = request.method
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("authorization")
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(
            201,
            json={
                "token": "snap-token-123",
                "redirect_url": "https://app.sandbox.midtrans.com/snap/v4/redirection/snap-token-123",
            },
        )

    invoice = _fake_invoice(amount=Decimal("299000.00"))
    async with _mock_client(handler) as client:
        adapter = MidtransSandboxAdapter(
            server_key="SB-Mid-server-secret",
            client_key="SB-Mid-client-key",
            is_production=False,
            http_client=client,
        )
        checkout = await adapter.create_checkout(invoice)

    expected_order_id = MidtransSandboxAdapter.reference_for(invoice.id)
    expected_auth = "Basic " + base64.b64encode(b"SB-Mid-server-secret:").decode("ascii")

    assert captured["method"] == "POST"
    assert captured["url"] == "https://app.sandbox.midtrans.com/snap/v1/transactions"
    assert captured["auth"] == expected_auth
    assert captured["body"] == {
        "transaction_details": {
            "order_id": expected_order_id,
            "gross_amount": 299000,
        },
        "custom_field1": str(invoice.id),
    }

    assert checkout.provider == MIDTRANS_PROVIDER
    assert checkout.external_reference == expected_order_id
    assert checkout.snap_token == "snap-token-123"
    assert (
        checkout.checkout_url
        == "https://app.sandbox.midtrans.com/snap/v4/redirection/snap-token-123"
    )
    assert checkout.amount == Decimal("299000.00")
    assert checkout.status == "pending"


async def test_midtrans_create_checkout_rejects_unconfigured_or_gateway_error() -> None:
    invoice = _fake_invoice()
    unconfigured = MidtransSandboxAdapter(server_key="")
    with pytest.raises(PaymentGatewayNotConfiguredError):
        await unconfigured.create_checkout(invoice)

    def error_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text="upstream error")

    async with _mock_client(error_handler) as client:
        adapter = MidtransSandboxAdapter(server_key="SB-Mid-server-key", http_client=client)
        with pytest.raises(PaymentGatewayError):
            await adapter.create_checkout(invoice)


async def test_midtrans_signature_verification_accepts_valid_and_rejects_invalid() -> None:
    adapter = MidtransSandboxAdapter(server_key="SB-Mid-server-test")
    invoice = _fake_invoice()
    order_id = adapter.reference_for(invoice.id)
    signature = adapter.compute_signature(
        order_id=order_id,
        status_code="200",
        gross_amount="299000.00",
    )

    valid_payload = {
        "order_id": order_id,
        "status_code": "200",
        "gross_amount": "299000.00",
        "transaction_status": "settlement",
        "signature_key": signature,
        "settlement_time": "2026-12-22 10:00:00",
    }
    callback = await adapter.handle_callback(valid_payload)
    assert callback.outcome is PaymentOutcome.SUCCEEDED
    assert callback.invoice_id == invoice.id
    assert callback.external_reference == order_id

    tampered = {**valid_payload, "signature_key": "0" * 128}
    with pytest.raises(InvalidPaymentCallbackError):
        await adapter.handle_callback(tampered)

    missing_sig = {k: v for k, v in valid_payload.items() if k != "signature_key"}
    with pytest.raises(InvalidPaymentCallbackError):
        await adapter.handle_callback(missing_sig)


@pytest.mark.parametrize(
    ("tx_status", "fraud_status", "expected"),
    [
        ("settlement", None, PaymentOutcome.SUCCEEDED),
        ("capture", "accept", PaymentOutcome.SUCCEEDED),
        ("capture", None, PaymentOutcome.SUCCEEDED),
        ("capture", "challenge", PaymentOutcome.PENDING),
        ("capture", "deny", PaymentOutcome.FAILED),
        ("pending", None, PaymentOutcome.PENDING),
        ("deny", None, PaymentOutcome.FAILED),
        ("cancel", None, PaymentOutcome.FAILED),
        ("expire", None, PaymentOutcome.FAILED),
        ("failure", None, PaymentOutcome.FAILED),
    ],
)
def test_midtrans_transaction_status_mapping(
    tx_status: str,
    fraud_status: str | None,
    expected: PaymentOutcome,
) -> None:
    assert (
        MidtransSandboxAdapter.normalize_transaction_status(tx_status, fraud_status)
        is expected
    )


def test_midtrans_unknown_status_raises_invalid_callback() -> None:
    with pytest.raises(InvalidPaymentCallbackError):
        MidtransSandboxAdapter.normalize_transaction_status("refunded")


async def test_midtrans_fetch_transaction_status_handles_200_and_404() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/AT-MISSING/status"):
            return httpx.Response(404, json={"status_code": "404"})
        return httpx.Response(
            200,
            json={
                "status_code": "200",
                "order_id": "AT-FOUND",
                "transaction_status": "settlement",
                "gross_amount": "299000.00",
            },
        )

    async with _mock_client(handler) as client:
        adapter = MidtransSandboxAdapter(server_key="SB-Mid-server-key", http_client=client)
        missing = await adapter.fetch_transaction_status("AT-MISSING")
        assert missing["status_code"] == "404"

        found = await adapter.fetch_transaction_status("AT-FOUND")
        assert found["transaction_status"] == "settlement"


def test_get_payment_adapter_selects_configured_provider() -> None:
    default_adapter = get_payment_adapter(Settings(payment_provider=INTERNAL_SIMULATOR))
    assert isinstance(default_adapter, InternalSimulatorAdapter)

    midtrans_adapter = get_payment_adapter(
        Settings(
            payment_provider=MIDTRANS_PROVIDER,
            midtrans_server_key="SB-Mid-server-key",
            midtrans_client_key="SB-Mid-client-key",
        )
    )
    assert isinstance(midtrans_adapter, MidtransSandboxAdapter)
    assert midtrans_adapter.server_key == "SB-Mid-server-key"


async def test_apply_payment_callback_pending_and_idempotency(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    adapter = MidtransSandboxAdapter(server_key="SB-Mid-server-key")
    invoice = _fake_invoice()
    order_id = adapter.reference_for(invoice.id)
    invoice.external_reference = order_id

    plan = SimpleNamespace(id=invoice.plan_id, code="pro")
    subscription = SimpleNamespace(
        id=invoice.subscription_id,
        plan_id=uuid.uuid4(),
        status="active",
        current_period_start=None,
        current_period_end=None,
        grace_period_ends_at=None,
        pending_downgrade_plan_id=None,
        updated_at=datetime.now(UTC),
    )

    session = SimpleNamespace(
        get=AsyncMock(return_value=plan),
        flush=AsyncMock(),
    )
    dispatcher = SimpleNamespace(
        payment_succeeded=AsyncMock(),
        payment_failed=AsyncMock(),
    )

    monkeypatch.setattr(service, "_locked_subscription", AsyncMock(return_value=subscription))
    monkeypatch.setattr(
        service,
        "EntitlementService",
        lambda _session: SimpleNamespace(evaluate_soft_lock=AsyncMock()),
    )

    # 1. Pending callback leaves invoice untouched.
    pending_cb = await adapter.handle_callback(
        {
            "order_id": order_id,
            "transaction_status": "pending",
        },
        verify_signature=False,
        invoice_id=invoice.id,
    )
    pending_result = await service._apply_payment_callback(
        session,
        invoice=invoice,
        callback=pending_cb,
        dispatcher=dispatcher,
        timestamp=datetime.now(UTC),
    )
    assert pending_result.applied is False
    assert invoice.status == "pending"
    dispatcher.payment_succeeded.assert_not_awaited()

    # 2. Settlement callback marks invoice paid and activates the plan.
    settled_cb = await adapter.handle_callback(
        {
            "order_id": order_id,
            "transaction_status": "settlement",
        },
        verify_signature=False,
        invoice_id=invoice.id,
    )
    settled_result = await service._apply_payment_callback(
        session,
        invoice=invoice,
        callback=settled_cb,
        dispatcher=dispatcher,
        timestamp=datetime.now(UTC),
    )
    assert settled_result.applied is True
    assert invoice.status == "paid"
    assert subscription.plan_id == plan.id
    dispatcher.payment_succeeded.assert_awaited_once()

    # 3. Replaying the same settlement webhook is idempotent (applied=False).
    replay_result = await service._apply_payment_callback(
        session,
        invoice=invoice,
        callback=settled_cb,
        dispatcher=dispatcher,
        timestamp=datetime.now(UTC),
    )
    assert replay_result.applied is False
    assert invoice.status == "paid"
    dispatcher.payment_succeeded.assert_awaited_once()
