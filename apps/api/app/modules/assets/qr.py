"""QR payload format for fixed assets (module 06, tasks 2.2 & 2.5).

Every asset carries ``qr_payload = assettrack://assets/<asset_id>`` (design
decision 1): the asset UUID is stable even when ``asset_code`` is edited, and
the URI doubles as an Expo Router deep link.

``parse_qr_payload`` is the single gate for untrusted scanner input. It is
pure and strict: it returns the asset UUID only for the canonical token and
``None`` for anything else, so callers can answer every miss the same way.
"""

from __future__ import annotations

import re
from urllib.parse import unquote
from uuid import UUID

QR_SCHEME = "assettrack"
QR_RESOURCE = "assets"

#: Upper bound checked before any decoding; the canonical token is 56 chars and
#: one extra URL-encoding layer roughly doubles it.
MAX_QR_PAYLOAD_LENGTH = 200

#: Decoding passes tried for percent-encoded input (raw, encoded, double-encoded).
_MAX_DECODE_PASSES = 2

# Scheme and host are case-insensitive (RFC 3986 §3.1, §3.2.2). One slash is
# also accepted because reverse proxies (e.g. nginx ``merge_slashes``) collapse
# ``//`` inside request paths before they reach the API.
_PAYLOAD_PATTERN = re.compile(
    rf"^{QR_SCHEME}:/{{1,2}}{QR_RESOURCE}/"
    r"(?P<asset_id>[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/?$",
    re.IGNORECASE,
)


def build_qr_payload(asset_id: UUID) -> str:
    """Canonical QR token stored in ``assets.qr_payload``."""
    return f"{QR_SCHEME}://{QR_RESOURCE}/{asset_id}"


def parse_qr_payload(raw: str) -> UUID | None:
    """Asset UUID encoded in a scanned payload, or ``None`` if it is not ours.

    Accepts the canonical token raw, URL-encoded, or double-encoded, with
    surrounding whitespace or a trailing slash. Rejects bare UUIDs, other
    schemes/resources, extra path segments, query strings, broken percent
    encoding, and oversized input.
    """
    if len(raw) > MAX_QR_PAYLOAD_LENGTH:
        return None

    candidate = raw.strip()
    for _ in range(_MAX_DECODE_PASSES):
        if "%" not in candidate:
            break
        try:
            candidate = unquote(candidate, errors="strict").strip()
        except UnicodeDecodeError:
            # e.g. `%FF`: not valid UTF-8, so it cannot be one of our tokens.
            return None

    match = _PAYLOAD_PATTERN.fullmatch(candidate)
    if match is None:
        return None
    return UUID(match.group("asset_id"))


__all__ = [
    "MAX_QR_PAYLOAD_LENGTH",
    "QR_RESOURCE",
    "QR_SCHEME",
    "build_qr_payload",
    "parse_qr_payload",
]
