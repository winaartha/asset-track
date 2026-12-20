"""HTML pages for clickable email verification and password reset links."""

from __future__ import annotations

from html import escape
from urllib.parse import quote

APP_LOGIN_DEEP_LINK = "assettrack://login"
APP_VERIFY_EMAIL_DEEP_LINK = "assettrack://verify-email"
APP_RESET_PASSWORD_DEEP_LINK = "assettrack://reset-password"

_BASE_STYLE = """
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: 24px;
    background: #F8FAFC;
    color: #0F172A;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  main {
    width: min(100%, 440px);
    padding: 32px 24px;
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 16px;
    box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
    text-align: center;
  }
  .status {
    width: 56px;
    height: 56px;
    margin: 0 auto 16px;
    border-radius: 9999px;
    display: grid;
    place-items: center;
    font-size: 28px;
    font-weight: 700;
  }
  .status-success { background: #DCFCE7; color: #15803D; }
  .status-error { background: #FEE2E2; color: #B91C1C; }
  .status-info { background: #DBEAFE; color: #1D4ED8; }
  h1 { margin: 0 0 12px; font-size: 22px; line-height: 1.3; }
  p { margin: 0 0 12px; color: #475569; font-size: 15px; line-height: 1.6; }
  .button {
    display: inline-block;
    margin: 8px 0 4px;
    padding: 12px 20px;
    border-radius: 8px;
    background: #2563EB;
    color: #FFFFFF;
    font-weight: 700;
    text-decoration: none;
  }
  .secondary a { color: #2563EB; font-weight: 600; text-decoration: none; }
  .token {
    margin-top: 16px;
    padding: 12px;
    border-radius: 8px;
    background: #F1F5F9;
    color: #334155;
    font-size: 13px;
    word-break: break-all;
  }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
"""


def _shell(*, title: str, body: str) -> str:
    return (
        "<!doctype html>\n"
        '<html lang="id">\n'
        "<head>\n"
        '  <meta charset="utf-8" />\n'
        '  <meta name="viewport" content="width=device-width, initial-scale=1" />\n'
        '  <meta name="robots" content="noindex, nofollow" />\n'
        f"  <title>{escape(title)}</title>\n"
        f"  <style>{_BASE_STYLE}</style>\n"
        "</head>\n"
        "<body>\n"
        "<main>\n"
        f"{body}\n"
        "</main>\n"
        "</body>\n"
        "</html>\n"
    )


def render_verification_page(*, verified: bool, token: str = "") -> str:
    """Render the HTML result page for a verification link click."""
    if verified:
        body = (
            '<div class="status status-success">&#10003;</div>\n'
            "<h1>Email berhasil diverifikasi</h1>\n"
            "<p>Akun AssetTrack Anda sudah aktif. Buka aplikasi untuk masuk.</p>\n"
            f'<p><a class="button" href="{escape(APP_LOGIN_DEEP_LINK)}">'
            "Buka Aplikasi &amp; Masuk</a></p>\n"
        )
        return _shell(title="Email berhasil diverifikasi", body=body)

    token_value = token.strip()
    verify_deep_link = APP_VERIFY_EMAIL_DEEP_LINK
    if token_value:
        verify_deep_link = f"{APP_VERIFY_EMAIL_DEEP_LINK}?token={quote(token_value, safe='')}"
    body = (
        '<div class="status status-error">!</div>\n'
        "<h1>Tautan verifikasi tidak valid</h1>\n"
        "<p>Tautan ini sudah kedaluwarsa atau pernah dipakai. Tautan verifikasi "
        "hanya dapat digunakan sekali.</p>\n"
        f'<p><a class="button" href="{escape(verify_deep_link)}">'
        "Buka Verifikasi di Aplikasi</a></p>\n"
        f'<p class="secondary"><a href="{escape(APP_LOGIN_DEEP_LINK)}">'
        "Kembali ke halaman masuk</a></p>\n"
    )
    return _shell(title="Tautan verifikasi tidak valid", body=body)


def render_password_reset_page(*, token: str) -> str:
    """Render the HTML landing page that opens the mobile reset-password flow."""
    token_value = token.strip()
    if not token_value:
        body = (
            '<div class="status status-error">!</div>\n'
            "<h1>Token reset tidak ditemukan</h1>\n"
            "<p>Tautan reset kata sandi tidak lengkap. Buka email reset terbaru "
            "dan klik tautan di dalamnya.</p>\n"
            f'<p class="secondary"><a href="{escape(APP_LOGIN_DEEP_LINK)}">'
            "Kembali ke halaman masuk</a></p>\n"
        )
        return _shell(title="Tautan reset tidak lengkap", body=body)

    reset_deep_link = f"{APP_RESET_PASSWORD_DEEP_LINK}?token={quote(token_value, safe='')}"
    body = (
        '<div class="status status-info">i</div>\n'
        "<h1>Buka Aplikasi untuk Reset Kata Sandi</h1>\n"
        "<p>Klik tombol di bawah untuk melanjutkan membuat kata sandi baru di aplikasi "
        "AssetTrack. Tautan ini hanya dapat dipakai sekali.</p>\n"
        f'<p><a class="button" href="{escape(reset_deep_link)}">'
        "Buka Aplikasi AssetTrack</a></p>\n"
        f'<p class="token">Token manual: <code>{escape(token_value)}</code></p>\n'
        f'<p class="secondary"><a href="{escape(APP_LOGIN_DEEP_LINK)}">'
        "Kembali ke halaman masuk</a></p>\n"
    )
    return _shell(title="Reset Kata Sandi AssetTrack", body=body)


__all__ = [
    "APP_LOGIN_DEEP_LINK",
    "APP_RESET_PASSWORD_DEEP_LINK",
    "APP_VERIFY_EMAIL_DEEP_LINK",
    "render_password_reset_page",
    "render_verification_page",
]
