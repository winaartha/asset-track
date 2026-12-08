"""Transactional email bodies for verification and password reset.

The backend has no web frontend yet, so the emails contain the raw one-shot
token together with the exact API call to make. That keeps the Mailpit-based
end-to-end flow (task 4.2) unambiguous and still works when a future mobile
client builds its own deep link from the token.
"""

from __future__ import annotations

from html import escape

from app.core.config import Settings


def _action_url(settings: Settings, path: str) -> str:
    base = settings.app_base_url.rstrip("/")
    return f"{base}{settings.api_v1_prefix}/auth/{path}"


def build_verification_email(
    settings: Settings, *, name: str, token: str
) -> tuple[str, str, str]:
    """Return ``(subject, body_text, body_html)`` for email verification."""
    url = _action_url(settings, "verify-email")
    safe_name = escape(name)
    text = (
        f"Halo {name},\n\n"
        "Terima kasih telah mendaftar di AssetTrack. Verifikasi email Anda dengan\n"
        "mengirim token berikut ke API:\n\n"
        f"  POST {url}\n"
        f'  Body: {{"token": "{token}"}}\n\n'
        f"Token: {token}\n\n"
        "Token hanya dapat dipakai sekali dan akan kedaluwarsa dalam "
        f"{settings.email_verification_token_expire_hours} jam.\n\n"
        "Jika Anda tidak membuat akun ini, abaikan email ini.\n"
    )
    html = (
        f"<p>Halo {safe_name},</p>"
        "<p>Terima kasih telah mendaftar di <strong>AssetTrack</strong>. "
        "Verifikasi email Anda dengan mengirim token berikut:</p>"
        f'<p><code style="font-size:16px">{escape(token)}</code></p>'
        f'<p><code>POST {escape(url)}</code><br>'
        f'<code>{{"token": "{escape(token)}"}}</code></p>'
        f"<p>Token hanya dapat dipakai sekali dan berlaku "
        f"{settings.email_verification_token_expire_hours} jam.</p>"
        "<p>Jika Anda tidak membuat akun ini, abaikan email ini.</p>"
    )
    return "Verifikasi email AssetTrack", text, html


def build_password_reset_email(
    settings: Settings, *, name: str, token: str
) -> tuple[str, str, str]:
    """Return ``(subject, body_text, body_html)`` for a password reset."""
    url = _action_url(settings, "reset-password")
    safe_name = escape(name)
    text = (
        f"Halo {name},\n\n"
        "Kami menerima permintaan untuk mengatur ulang kata sandi akun AssetTrack Anda.\n"
        "Kirim token berikut beserta kata sandi baru ke API:\n\n"
        f"  POST {url}\n"
        f'  Body: {{"token": "{token}", "new_password": "<password-baru>"}}\n\n'
        f"Token: {token}\n\n"
        "Token hanya dapat dipakai sekali dan akan kedaluwarsa dalam "
        f"{settings.password_reset_token_expire_minutes} menit. Seluruh sesi lama "
        "akan dicabut setelah kata sandi berubah.\n\n"
        "Jika Anda tidak meminta reset kata sandi, abaikan email ini.\n"
    )
    html = (
        f"<p>Halo {safe_name},</p>"
        "<p>Kami menerima permintaan untuk mengatur ulang kata sandi akun "
        "<strong>AssetTrack</strong> Anda.</p>"
        f'<p><code style="font-size:16px">{escape(token)}</code></p>'
        f'<p><code>POST {escape(url)}</code><br>'
        f'<code>{{"token": "{escape(token)}", "new_password": "&lt;password-baru&gt;"}}'
        "</code></p>"
        f"<p>Token hanya dapat dipakai sekali dan berlaku "
        f"{settings.password_reset_token_expire_minutes} menit. Seluruh sesi lama "
        "akan dicabut setelah kata sandi berubah.</p>"
        "<p>Jika Anda tidak meminta reset kata sandi, abaikan email ini.</p>"
    )
    return "Reset kata sandi AssetTrack", text, html


__all__ = ["build_password_reset_email", "build_verification_email"]
