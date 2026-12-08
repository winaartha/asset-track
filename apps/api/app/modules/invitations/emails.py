"""Transactional email body for member invitations (task 2.3)."""

from __future__ import annotations

from html import escape

from app.core.config import Settings


def build_invitation_email(
    settings: Settings,
    *,
    company_name: str,
    role: str,
    token: str,
) -> tuple[str, str, str]:
    """Return ``(subject, body_text, body_html)`` for an invitation."""
    url = f"{settings.app_base_url.rstrip('/')}{settings.api_v1_prefix}/invitations/accept"
    safe_company = escape(company_name)
    safe_role = escape(role)
    text = (
        "Halo,\n\n"
        f"Anda diundang untuk bergabung dengan {company_name} di AssetTrack "
        f"sebagai {role}.\n\n"
        "Aktifkan akun Anda dengan mengirim token berikut beserta nama dan kata\n"
        "sandi baru ke API:\n\n"
        f"  POST {url}\n"
        f'  Body: {{"token": "{token}", "name": "<nama-anda>", '
        '"password": "<kata-sandi-baru>"}\n\n'
        f"Token: {token}\n\n"
        "Token hanya dapat dipakai sekali dan akan kedaluwarsa dalam "
        f"{settings.invitation_token_expire_days} hari.\n\n"
        "Jika Anda tidak mengenal pengirim email ini, abaikan email ini.\n"
    )
    html = (
        f"<p>Halo,</p>"
        f"<p>Anda diundang untuk bergabung dengan <strong>{safe_company}</strong> "
        f"di <strong>AssetTrack</strong> sebagai <strong>{safe_role}</strong>.</p>"
        f'<p><code style="font-size:16px">{escape(token)}</code></p>'
        f'<p><code>POST {escape(url)}</code><br>'
        f'<code>{{"token": "{escape(token)}", "name": "&lt;nama-anda&gt;", '
        '"password": "&lt;kata-sandi-baru&gt;"}</code></p>'
        f"<p>Token hanya dapat dipakai sekali dan berlaku "
        f"{settings.invitation_token_expire_days} hari.</p>"
        "<p>Jika Anda tidak mengenal pengirim email ini, abaikan email ini.</p>"
    )
    return "Undangan bergabung dengan AssetTrack", text, html


__all__ = ["build_invitation_email"]
