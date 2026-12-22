"""Payment Adapter Pattern for billing providers (module 04, task 2.2 / issue #192).

PRD Bagian 17 requires the billing flow to depend on an abstract
``PaymentProviderAdapter`` so a real gateway (Midtrans Sandbox) can work side by
side with the offline simulator without touching the subscription state machine.

- :class:`PaymentProviderAdapter` is the contract: start a checkout for a
  ``pending`` invoice and normalize a provider callback into a
  :class:`PaymentCallback`.
- :class:`InternalSimulatorAdapter` implements it deterministically offline.
- :class:`MidtransSandboxAdapter` integrates with Midtrans Snap API
  (``POST /snap/v1/transactions``), Midtrans Webhook SHA-512 signature
  verification, and Midtrans Core API status checks
  (``GET /v2/{order_id}/status``).
"""

from __future__ import annotations

import hashlib
import hmac
from abc import ABC, abstractmethod
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any
from urllib.parse import quote
from uuid import UUID

import httpx

from app.core.config import Settings, get_settings
from app.core.errors import AppError, ValidationFailedError
from app.db.models import Invoice

INTERNAL_SIMULATOR = "internal_simulator"
MIDTRANS_PROVIDER = "midtrans"
INVALID_PAYMENT_CALLBACK = "INVALID_PAYMENT_CALLBACK"
PAYMENT_GATEWAY_ERROR = "PAYMENT_GATEWAY_ERROR"
PAYMENT_GATEWAY_NOT_CONFIGURED = "PAYMENT_GATEWAY_NOT_CONFIGURED"

MIDTRANS_SANDBOX_SNAP_BASE_URL = "https://app.sandbox.midtrans.com"
MIDTRANS_PRODUCTION_SNAP_BASE_URL = "https://app.midtrans.com"
MIDTRANS_SANDBOX_CORE_BASE_URL = "https://api.sandbox.midtrans.com"
MIDTRANS_PRODUCTION_CORE_BASE_URL = "https://api.midtrans.com"


class PaymentOutcome(StrEnum):
    """Normalized result of a provider callback."""

    SUCCEEDED = "succeeded"
    FAILED = "failed"
    PENDING = "pending"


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
    snap_token: str | None = None


@dataclass(frozen=True, slots=True)
class PaymentCallback:
    """Normalized provider event consumed by the billing state machine."""

    invoice_id: UUID | None
    provider: str
    external_reference: str
    outcome: PaymentOutcome
    occurred_at: datetime
    raw: Mapping[str, Any] = field(default_factory=dict)

    @property
    def succeeded(self) -> bool:
        return self.outcome is PaymentOutcome.SUCCEEDED


class InvalidPaymentCallbackError(ValidationFailedError):
    """A provider callback payload is missing, invalid, or contradicts the invoice."""

    code = INVALID_PAYMENT_CALLBACK
    message = "Payload callback pembayaran tidak valid."


class PaymentGatewayError(AppError):
    """Upstream payment gateway request failed or returned an unexpected response."""

    status_code = 502
    code = PAYMENT_GATEWAY_ERROR
    message = "Gagal terhubung ke penyedia pembayaran."


class PaymentGatewayNotConfiguredError(AppError):
    """Required payment provider credentials are missing from environment config."""

    status_code = 503
    code = PAYMENT_GATEWAY_NOT_CONFIGURED
    message = "Konfigurasi penyedia pembayaran belum lengkap."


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
            InvalidPaymentCallbackError: when the payload is incomplete, has an
                invalid signature, uses an unknown outcome, or belongs to
                another provider.
        """


#: Callback ``outcome`` vocabulary accepted from simulator payloads/webhooks.
_OUTCOMES: dict[str, PaymentOutcome] = {
    "success": PaymentOutcome.SUCCEEDED,
    "succeeded": PaymentOutcome.SUCCEEDED,
    "paid": PaymentOutcome.SUCCEEDED,
    "failed": PaymentOutcome.FAILED,
    "failure": PaymentOutcome.FAILED,
    "denied": PaymentOutcome.FAILED,
    "pending": PaymentOutcome.PENDING,
}


def _parse_occurred_at(value: Any) -> datetime:
    if value is None or value == "":
        return datetime.now(UTC)
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=UTC)
    raw = str(value).strip()
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError as exc:
        raise InvalidPaymentCallbackError(
            "Format waktu transaksi tidak valid.",
            details={"occurred_at": value},
        ) from exc
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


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
            snap_token=None,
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

        occurred_at = _parse_occurred_at(payload.get("occurred_at"))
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


class MidtransSandboxAdapter(PaymentProviderAdapter):
    """Midtrans Snap & Core API adapter (Sandbox by default)."""

    name = MIDTRANS_PROVIDER

    def __init__(
        self,
        *,
        server_key: str,
        client_key: str | None = None,
        is_production: bool = False,
        core_api_base_url: str | None = None,
        snap_base_url: str | None = None,
        timeout: float = 15.0,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self.server_key = server_key.strip()
        self.client_key = client_key.strip() if client_key else None
        self.is_production = is_production
        self.timeout = timeout
        self._http_client = http_client

        default_core = (
            MIDTRANS_PRODUCTION_CORE_BASE_URL
            if is_production
            else MIDTRANS_SANDBOX_CORE_BASE_URL
        )
        default_snap = (
            MIDTRANS_PRODUCTION_SNAP_BASE_URL
            if is_production
            else MIDTRANS_SANDBOX_SNAP_BASE_URL
        )
        self.core_api_base_url = (core_api_base_url or default_core).rstrip("/")
        if snap_base_url:
            self.snap_base_url = snap_base_url.rstrip("/")
        elif core_api_base_url and "midtrans.com" not in core_api_base_url:
            self.snap_base_url = core_api_base_url.rstrip("/")
        else:
            self.snap_base_url = default_snap

    def _ensure_configured(self) -> None:
        if not self.server_key:
            raise PaymentGatewayNotConfiguredError(
                "MIDTRANS_SERVER_KEY belum dikonfigurasi."
            )

    @staticmethod
    def reference_for(invoice_id: UUID) -> str:
        """Stable, <=50-char Midtrans `order_id` derived from invoice UUID."""
        return f"AT-{invoice_id.hex.upper()}"

    @staticmethod
    def invoice_id_from_reference(order_id: str) -> UUID | None:
        if not order_id.startswith("AT-"):
            return None
        try:
            return UUID(order_id[3:])
        except ValueError:
            return None

    def build_snap_payload(self, invoice: Invoice) -> dict[str, Any]:
        """Build the Midtrans Snap `POST /snap/v1/transactions` request body."""
        order_id = invoice.external_reference or self.reference_for(invoice.id)
        gross_amount = int(invoice.amount.quantize(Decimal("1")))
        return {
            "transaction_details": {
                "order_id": order_id,
                "gross_amount": gross_amount,
            },
            "custom_field1": str(invoice.id),
        }

    def compute_signature(
        self,
        *,
        order_id: str,
        status_code: str,
        gross_amount: str,
    ) -> str:
        raw = f"{order_id}{status_code}{gross_amount}{self.server_key}"
        return hashlib.sha512(raw.encode("utf-8")).hexdigest()

    def verify_signature(
        self,
        *,
        order_id: str,
        status_code: str,
        gross_amount: str,
        signature_key: str,
    ) -> bool:
        if not self.server_key or not signature_key:
            return False
        expected = self.compute_signature(
            order_id=order_id,
            status_code=status_code,
            gross_amount=gross_amount,
        )
        return hmac.compare_digest(expected.lower(), signature_key.strip().lower())

    @staticmethod
    def normalize_transaction_status(
        transaction_status: str | None,
        fraud_status: str | None = None,
    ) -> PaymentOutcome:
        status = (transaction_status or "").strip().lower()
        fraud = (fraud_status or "").strip().lower()

        if status == "settlement":
            return PaymentOutcome.SUCCEEDED
        if status == "capture":
            if fraud in ("", "accept"):
                return PaymentOutcome.SUCCEEDED
            if fraud == "challenge":
                return PaymentOutcome.PENDING
            return PaymentOutcome.FAILED
        if status == "pending":
            return PaymentOutcome.PENDING
        if status in {"deny", "cancel", "expire", "failure"}:
            return PaymentOutcome.FAILED

        raise InvalidPaymentCallbackError(
            "Status transaksi Midtrans tidak dikenal.",
            details={"transaction_status": transaction_status},
        )

    async def _request(
        self,
        method: str,
        url: str,
        *,
        json_body: dict[str, Any] | None = None,
    ) -> httpx.Response:
        self._ensure_configured()
        headers = {
            "Accept": "application/json",
            "Content-Type": "application/json",
        }
        auth = httpx.BasicAuth(self.server_key, "")
        try:
            if self._http_client is not None:
                return await self._http_client.request(
                    method,
                    url,
                    json=json_body,
                    headers=headers,
                    auth=auth,
                    timeout=self.timeout,
                )
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                return await client.request(
                    method,
                    url,
                    json=json_body,
                    headers=headers,
                    auth=auth,
                )
        except httpx.HTTPError as exc:
            raise PaymentGatewayError(
                "Gagal menghubungi server Midtrans.",
                details={"reason": str(exc)},
            ) from exc

    async def create_checkout(self, invoice: Invoice) -> CheckoutSession:
        if invoice.status != "pending":
            raise InvalidPaymentCallbackError(
                "Invoice tidak berada pada status pending.",
                details={"invoice_id": str(invoice.id), "status": invoice.status},
            )

        payload = self.build_snap_payload(invoice)
        order_id = str(payload["transaction_details"]["order_id"])
        url = f"{self.snap_base_url}/snap/v1/transactions"
        response = await self._request("POST", url, json_body=payload)

        if response.status_code >= 400:
            raise PaymentGatewayError(
                "Midtrans menolak pembuatan transaksi checkout.",
                details={
                    "status_code": response.status_code,
                    "body": response.text[:500],
                },
            )

        try:
            data = response.json()
        except ValueError as exc:
            raise PaymentGatewayError(
                "Respons Midtrans Snap bukan JSON yang valid."
            ) from exc

        token = data.get("token")
        redirect_url = data.get("redirect_url")
        if not token or not redirect_url:
            raise PaymentGatewayError(
                "Respons Midtrans Snap tidak memuat token atau redirect_url.",
                details={"response_keys": sorted(data.keys())},
            )

        return CheckoutSession(
            invoice_id=invoice.id,
            provider=self.name,
            external_reference=order_id,
            checkout_url=str(redirect_url),
            amount=invoice.amount,
            currency=invoice.currency,
            status=invoice.status,
            snap_token=str(token),
        )

    async def fetch_transaction_status(self, order_id: str) -> dict[str, Any]:
        """Query Midtrans Core API `GET /v2/{order_id}/status` for local sync."""
        url = f"{self.core_api_base_url}/v2/{quote(order_id, safe='')}/status"
        response = await self._request("GET", url)
        if response.status_code == 404:
            return {"status_code": "404", "order_id": order_id}
        if response.status_code >= 400:
            raise PaymentGatewayError(
                "Gagal memeriksa status transaksi di Midtrans.",
                details={
                    "status_code": response.status_code,
                    "body": response.text[:500],
                },
            )
        try:
            data = response.json()
        except ValueError as exc:
            raise PaymentGatewayError(
                "Respons status Midtrans bukan JSON yang valid."
            ) from exc
        if not isinstance(data, dict):
            raise PaymentGatewayError("Format respons status Midtrans tidak valid.")
        return data

    async def handle_callback(
        self,
        payload: Mapping[str, Any],
        *,
        verify_signature: bool = True,
        invoice_id: UUID | None = None,
    ) -> PaymentCallback:
        order_id = str(payload.get("order_id") or "").strip()
        if not order_id:
            raise InvalidPaymentCallbackError(
                "Callback Midtrans tidak memuat order_id."
            )

        if verify_signature:
            self._ensure_configured()
            status_code = str(payload.get("status_code") or "").strip()
            gross_amount = str(payload.get("gross_amount") or "").strip()
            signature_key = str(payload.get("signature_key") or "").strip()
            if not status_code or not gross_amount or not signature_key:
                raise InvalidPaymentCallbackError(
                    "Callback Midtrans tidak memuat signature_key yang lengkap."
                )
            if not self.verify_signature(
                order_id=order_id,
                status_code=status_code,
                gross_amount=gross_amount,
                signature_key=signature_key,
            ):
                raise InvalidPaymentCallbackError(
                    "Signature webhook Midtrans tidak valid.",
                    details={"order_id": order_id},
                )

        outcome = self.normalize_transaction_status(
            payload.get("transaction_status"),
            payload.get("fraud_status"),
        )

        resolved_invoice_id = invoice_id
        if resolved_invoice_id is None and payload.get("custom_field1"):
            try:
                resolved_invoice_id = UUID(str(payload["custom_field1"]))
            except ValueError:
                resolved_invoice_id = None
        if resolved_invoice_id is None:
            resolved_invoice_id = self.invoice_id_from_reference(order_id)

        occurred_at = _parse_occurred_at(
            payload.get("settlement_time") or payload.get("transaction_time")
        )
        return PaymentCallback(
            invoice_id=resolved_invoice_id,
            provider=self.name,
            external_reference=order_id,
            outcome=outcome,
            occurred_at=occurred_at,
            raw=dict(payload),
        )


def get_midtrans_adapter(
    settings: Settings | None = None,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> MidtransSandboxAdapter:
    cfg = settings or get_settings()
    return MidtransSandboxAdapter(
        server_key=cfg.midtrans_server_key or "",
        client_key=cfg.midtrans_client_key,
        is_production=cfg.midtrans_is_production,
        core_api_base_url=cfg.midtrans_api_base_url,
        http_client=http_client,
    )


def get_payment_adapter(
    settings: Settings | None = None,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> PaymentProviderAdapter:
    cfg = settings or get_settings()
    if cfg.payment_provider == MIDTRANS_PROVIDER:
        return get_midtrans_adapter(cfg, http_client=http_client)
    return InternalSimulatorAdapter()


__all__ = [
    "INTERNAL_SIMULATOR",
    "INVALID_PAYMENT_CALLBACK",
    "MIDTRANS_PRODUCTION_CORE_BASE_URL",
    "MIDTRANS_PRODUCTION_SNAP_BASE_URL",
    "MIDTRANS_PROVIDER",
    "MIDTRANS_SANDBOX_CORE_BASE_URL",
    "MIDTRANS_SANDBOX_SNAP_BASE_URL",
    "PAYMENT_GATEWAY_ERROR",
    "PAYMENT_GATEWAY_NOT_CONFIGURED",
    "CheckoutSession",
    "InternalSimulatorAdapter",
    "InvalidPaymentCallbackError",
    "MidtransSandboxAdapter",
    "PaymentCallback",
    "PaymentGatewayError",
    "PaymentGatewayNotConfiguredError",
    "PaymentOutcome",
    "PaymentProviderAdapter",
    "get_midtrans_adapter",
    "get_payment_adapter",
]
