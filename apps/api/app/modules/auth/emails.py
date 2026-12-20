"""Transactional email bodies for verification and password reset.

Both emails link to HTTP handlers on the API that render a status/landing page
for the user and offer a deep link back into the mobile app. The raw token is
kept as a clearly labelled manual fallback so the existing app token form (and
``POST /verify-email`` / ``POST /reset-password``) stay compatible.
"""

from __future__ import annotations

from html import escape
from urllib.parse import urlencode

from app.core.config import Settings


def _action_url(settings: Settings, path: str, *, token: str | None = None) -> str:
    base = settings.app_base_url.rstrip("/")
    url = f"{base}{settings.api_v1_prefix}/auth/{path}"
    if token is not None:
        url = f"{url}?{urlencode({'token': token})}"
    return url


def build_verification_email(settings: Settings, *, name: str, token: str) -> tuple[str, str, str]:
    """Return ``(subject, body_text, body_html)`` for email verification."""
    url = _action_url(settings, "verify-email", token=token)
    safe_name = escape(name)
    safe_url = escape(url)
    expiry_hours = settings.email_verification_token_expire_hours
    text = (
        f"Halo {name},\n\n"
        "Terima kasih telah mendaftar di AssetTrack. Verifikasi email Anda dengan\n"
        "membuka tautan berikut di browser:\n\n"
        f"  {url}\n\n"
        "Tautan hanya dapat dipakai sekali dan akan kedaluwarsa dalam "
        f"{expiry_hours} jam.\n\n"
        "Jika membutuhkan token manual untuk ditempel di aplikasi:\n"
        f"Token: {token}\n\n"
        "Jika Anda tidak membuat akun ini, abaikan email ini.\n"
    )
    html = (
        f"<p>Halo {safe_name},</p>"
        "<p>Terima kasih telah mendaftar di <strong>AssetTrack</strong>. "
        "Verifikasi email Anda dengan membuka tautan berikut:</p>"
        f'<p><a href="{safe_url}" style="display:inline-block;padding:12px 20px;'
        "background:#2563EB;color:#FFFFFF;border-radius:8px;text-decoration:none;"
        'font-weight:600">Verifikasi Email</a></p>'
        f'<p>Atau buka tautan ini: <a href="{safe_url}">{safe_url}</a></p>'
        "<p>Token manual untuk ditempel di aplikasi:<br>"
        f'<code style="font-size:16px">{escape(token)}</code></p>'
        f"<p>Tautan dan token hanya dapat dipakai sekali serta berlaku {expiry_hours} jam.</p>"
        "<p>Jika Anda tidak membuat akun ini, abaikan email ini.</p>"
    )
    return "Verifikasi email AssetTrack", text, html


def build_password_reset_email(
    settings: Settings, *, name: str, token: str
) -> tuple[str, str, str]:
    """Return ``(subject, body_text, body_html)`` for a password reset."""
    url = _action_url(settings, "reset-password", token=token)
    safe_name = escape(name)
    safe_url = escape(url)
    expiry_minutes = settings.password_reset_token_expire_minutes
    text = (
        f"Halo {name},\n\n"
        "Kami menerima permintaan untuk mengatur ulang kata sandi akun AssetTrack Anda.\n"
        "Buka tautan berikut di browser untuk melanjutkan di aplikasi:\n\n"
        f"  {url}\n\n"
        "Tautan dan token hanya dapat dipakai sekali serta akan kedaluwarsa dalam "
        f"{expiry_minutes} menit. Seluruh sesi lama akan dicabut setelah kata sandi "
        "berubah.\n\n"
        "Jika membutuhkan token manual untuk ditempel di aplikasi:\n"
        f"Token: {token}\n\n"
        "Jika Anda tidak meminta reset kata sandi, abaikan email ini.\n"
    )
    html = (
        f"<p>Halo {safe_name},</p>"
        "<p>Kami menerima permintaan untuk mengatur ulang kata sandi akun "
        "<strong>AssetTrack</strong> Anda.</p>"
        f'<p><a href="{safe_url}" style="display:inline-block;padding:12px 20px;'
        "background:#2563EB;color:#FFFFFF;border-radius:8px;text-decoration:none;"
        'font-weight:600">Atur Ulang Kata Sandi</a></p>'
        f'<p>Atau buka tautan ini: <a href="{safe_url}">{safe_url}</a></p>'
        "<p>Token manual untuk ditempel di aplikasi:<br>"
        f'<code style="font-size:16px">{escape(token)}</code></p>'
        f"<p>Tautan dan token hanya dapat dipakai sekali serta berlaku {expiry_minutes} "
        "menit. Seluruh sesi lama akan dicabut setelah kata sandi berubah.</p>"
        "<p>Jika Anda tidak meminta reset kata sandi, abaikan email ini.</p>"
    )
    return "Reset kata sandi AssetTrack", text, html


__all__ = ["build_password_reset_email", "build_verification_email"]
