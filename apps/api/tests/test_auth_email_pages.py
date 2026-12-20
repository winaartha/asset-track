"""Unit tests for clickable auth emails and the HTML link-handler pages."""

from __future__ import annotations

from app.core.config import Settings
from app.modules.auth.emails import (
    build_password_reset_email,
    build_verification_email,
)
from app.modules.auth.pages import (
    APP_LOGIN_DEEP_LINK,
    render_password_reset_page,
    render_verification_page,
)


def _settings() -> Settings:
    return Settings(
        _env_file=None,
        app_base_url="https://api.assettrack.test/",
        api_v1_prefix="/api/v1",
    )


def test_verification_email_uses_clickable_http_link_and_manual_fallback() -> None:
    settings = _settings()
    token = "verify-token_123"

    subject, text, html = build_verification_email(settings, name="Budi <Admin>", token=token)

    expected_url = f"https://api.assettrack.test/api/v1/auth/verify-email?token={token}"
    assert subject == "Verifikasi email AssetTrack"
    assert expected_url in text
    assert "POST " not in text
    assert f"Token: {token}" in text
    assert f'href="{expected_url}"' in html
    assert "Budi &lt;Admin&gt;" in html
    assert "Budi <Admin>" not in html
    assert token in html


def test_password_reset_email_uses_clickable_http_link_and_manual_fallback() -> None:
    settings = _settings()
    token = "reset-token_456"

    subject, text, html = build_password_reset_email(settings, name="Siti", token=token)

    expected_url = f"https://api.assettrack.test/api/v1/auth/reset-password?token={token}"
    assert subject == "Reset kata sandi AssetTrack"
    assert expected_url in text
    assert "POST " not in text
    assert f"Token: {token}" in text
    assert f'href="{expected_url}"' in html
    assert token in html


def test_auth_email_links_urlencode_tokens_with_special_characters() -> None:
    settings = _settings()
    token = "a+b/c=d"

    _, verify_text, verify_html = build_verification_email(settings, name="Budi", token=token)
    _, reset_text, reset_html = build_password_reset_email(settings, name="Budi", token=token)

    assert "verify-email?token=a%2Bb%2Fc%3Dd" in verify_text
    assert "reset-password?token=a%2Bb%2Fc%3Dd" in reset_text
    assert "verify-email?token=a%2Bb%2Fc%3Dd" in verify_html
    assert "reset-password?token=a%2Bb%2Fc%3Dd" in reset_html


def test_verification_status_pages_expose_deep_links() -> None:
    success = render_verification_page(verified=True)
    assert "Email berhasil diverifikasi" in success
    assert f'href="{APP_LOGIN_DEEP_LINK}"' in success

    failure = render_verification_page(verified=False, token="bad/token")
    assert "Tautan verifikasi tidak valid" in failure
    assert "assettrack://verify-email?token=bad%2Ftoken" in failure
    assert f'href="{APP_LOGIN_DEEP_LINK}"' in failure

    missing = render_verification_page(verified=False)
    assert 'href="assettrack://verify-email"' in missing


def test_password_reset_page_links_to_app_with_encoded_token() -> None:
    page = render_password_reset_page(token="reset/token+1=")
    assert 'href="assettrack://reset-password?token=reset%2Ftoken%2B1%3D"' in page
    assert "Token manual: <code>reset/token+1=</code>" in page

    missing = render_password_reset_page(token="   ")
    assert "Token reset tidak ditemukan" in missing
    assert f'href="{APP_LOGIN_DEEP_LINK}"' in missing
