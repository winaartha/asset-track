"""Small in-process rate limiter for abuse-prone authentication endpoints.

This is the "basic" defence required by task 2.1 (login, forgot-password and
verify-email throttling). State lives in the API process, which is enough for
the single-container deployment and local Mailpit flows; a multi-replica
deployment should replace the backing store with Redis without changing the
``enforce_rate_limit`` contract.

The limiter is a sliding window per ``(scope, client_ip)``. Requests rejected by
the window raise :class:`~app.core.errors.RateLimitedError` (HTTP 429) with a
``retry_after_seconds`` hint, matching the standard error envelope.
"""

from __future__ import annotations

import time
from collections import defaultdict, deque

from fastapi import Request

from app.core.errors import RateLimitedError

# scope+client -> monotonic timestamps of accepted requests inside the window.
_hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)


def client_ip(request: Request) -> str:
    """Best-effort client identifier for rate-limit keys."""
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def reset_rate_limits() -> None:
    """Clear all counters (used by tests; harmless in production)."""
    _hits.clear()


def _prune(hits: deque[float], cutoff: float) -> None:
    while hits and hits[0] <= cutoff:
        hits.popleft()


async def enforce_rate_limit(
    request: Request,
    *,
    scope: str,
    limit: int,
    window_seconds: int,
) -> None:
    """Record a hit for `scope` or raise when `limit` is exceeded.

    Call this from a FastAPI dependency; it only performs bookkeeping and never
    touches the database or SMTP.
    """
    key = (scope, client_ip(request))
    now = time.monotonic()
    cutoff = now - window_seconds

    hits = _hits[key]
    _prune(hits, cutoff)

    if len(hits) >= limit:
        retry_after = max(1, int(hits[0] + window_seconds - now) + 1)
        raise RateLimitedError(
            "Terlalu banyak permintaan. Coba lagi beberapa saat lagi.",
            details={"retry_after_seconds": retry_after},
        )

    hits.append(now)


__all__ = ["client_ip", "enforce_rate_limit", "reset_rate_limits"]
