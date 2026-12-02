"""Async SMTP email adapter (Mailpit locally).

Email is fire-and-forget infrastructure: callers should send *after* the
business transaction commits so a temporary SMTP failure cannot roll it back.
`send()` raises `EmailError` on failure so background tasks can log/retry, while
`send_safe()` swallows failures for non-critical paths.
"""

from __future__ import annotations

import logging
from email.message import EmailMessage

import aiosmtplib

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


class EmailError(Exception):
    """Raised when an email cannot be delivered."""


class EmailAdapter:
    """Sends plain-text/HTML email through an async SMTP connection."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()

    def _build_message(
        self,
        to: str,
        subject: str,
        body_text: str,
        body_html: str | None,
    ) -> EmailMessage:
        s = self._settings
        msg = EmailMessage()
        msg["From"] = f"{s.smtp_from_name} <{s.smtp_from_email}>"
        msg["To"] = to
        msg["Subject"] = subject
        msg.set_content(body_text)
        if body_html:
            msg.add_alternative(body_html, subtype="html")
        return msg

    async def send(
        self,
        to: str,
        subject: str,
        body_text: str,
        *,
        body_html: str | None = None,
    ) -> None:
        s = self._settings
        message = self._build_message(to, subject, body_text, body_html)
        use_tls = True if s.smtp_use_tls else None
        try:
            await aiosmtplib.send(
                message,
                hostname=s.smtp_host,
                port=s.smtp_port,
                username=s.smtp_user or None,
                password=s.smtp_password or None,
                start_tls=use_tls,
                timeout=s.smtp_timeout,
            )
        except Exception as exc:  # noqa: BLE001 - normalize client errors
            raise EmailError(f"send failed to '{to}': {exc}") from exc

    async def send_safe(
        self,
        to: str,
        subject: str,
        body_text: str,
        *,
        body_html: str | None = None,
    ) -> bool:
        """Send and log instead of raising; returns success as bool."""
        try:
            await self.send(to, subject, body_text, body_html=body_html)
            return True
        except EmailError as exc:
            logger.warning("email delivery failed: %s", exc)
            return False

    async def healthcheck(self) -> bool:
        """Return True if the SMTP server answers, False otherwise."""
        s = self._settings
        try:
            smtp = aiosmtplib.SMTP(
                hostname=s.smtp_host,
                port=s.smtp_port,
                timeout=s.smtp_timeout,
            )
            await smtp.connect()
            await smtp.quit()
            return True
        except Exception:  # noqa: BLE001
            return False


def get_email_adapter() -> EmailAdapter:
    """FastAPI dependency factory for the email adapter."""
    return EmailAdapter()
