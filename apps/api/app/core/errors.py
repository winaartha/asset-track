"""Standardized API error envelope.

Every error response has the shape:

    {"error": {"code": "MACHINE_CODE", "message": "Human readable", "details": ...}}

Handlers cover domain exceptions, FastAPI/Starlette `HTTPException`, and
`RequestValidationError`. They are registered in `app.core.errors.install_error_handlers`.
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


class AppError(Exception):
    """Base class for expected, domain-level application errors."""

    status_code: int = 400
    code: str = "APP_ERROR"
    message: str = "Terjadi kesalahan."

    def __init__(
        self,
        message: str | None = None,
        *,
        code: str | None = None,
        status_code: int | None = None,
        details: Any = None,
    ) -> None:
        if message is not None:
            self.message = message
        if code is not None:
            self.code = code
        if status_code is not None:
            self.status_code = status_code
        self.details = details
        super().__init__(self.message)


class NotFoundError(AppError):
    status_code = 404
    code = "NOT_FOUND"
    message = "Sumber daya tidak ditemukan."


class ValidationFailedError(AppError):
    status_code = 422
    code = "VALIDATION_ERROR"
    message = "Data yang dikirim tidak valid."


class UnauthorizedError(AppError):
    status_code = 401
    code = "UNAUTHORIZED"
    message = "Autentikasi diperlukan."


class InvalidTokenError(AppError):
    """A one-shot token (email verification / password reset) was rejected."""

    status_code = 400
    code = "INVALID_TOKEN"
    message = "Token tidak valid atau sudah kedaluwarsa."


class ForbiddenError(AppError):
    status_code = 403
    code = "FORBIDDEN"
    message = "Anda tidak memiliki akses ke sumber daya ini."


class ConflictError(AppError):
    status_code = 409
    code = "CONFLICT"
    message = "Permintaan bertentangan dengan status saat ini."


class RateLimitedError(AppError):
    status_code = 429
    code = "RATE_LIMITED"
    message = "Terlalu banyak permintaan. Coba lagi beberapa saat lagi."


def error_body(code: str, message: str, details: Any = None) -> dict[str, Any]:
    """Build the canonical error envelope."""
    return {"error": {"code": code, "message": message, "details": details}}


def json_error(
    status_code: int, code: str, message: str, details: Any = None
) -> JSONResponse:
    return JSONResponse(status_code=status_code, content=error_body(code, message, details))


# --- Handlers ---------------------------------------------------------------


async def handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
    return json_error(exc.status_code, exc.code, exc.message, exc.details)


async def handle_http_exception(
    _request: Request, exc: StarletteHTTPException
) -> JSONResponse:
    code = _http_status_code_name(exc.status_code)
    detail = exc.detail
    message = detail if isinstance(detail, str) else _http_status_message(exc.status_code)
    return json_error(exc.status_code, code, message)


async def handle_validation_error(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    # Normalize Pydantic error locations into a compact field map. The first
    # location element is the source ("body" / "query" / "path" / ...), which is
    # not part of the field name.
    _sources = {"body", "query", "path", "header", "cookie"}
    fields: list[dict[str, Any]] = []
    for err in exc.errors():
        loc = [str(part) for part in err.get("loc", [])]
        if loc and loc[0] in _sources:
            loc = loc[1:]
        fields.append(
            {
                "field": ".".join(loc) if loc else None,
                "message": err.get("msg", "Invalid value"),
                "type": err.get("type"),
            }
        )
    return json_error(
        422,
        "VALIDATION_ERROR",
        "Data yang dikirim tidak valid.",
        {"fields": fields},
    )


async def handle_unexpected_error(_request: Request, _exc: Exception) -> JSONResponse:
    return json_error(500, "INTERNAL_ERROR", "Terjadi kesalahan pada server.")


# --- Helpers ----------------------------------------------------------------


_HTTP_NAMES = {
    400: "BAD_REQUEST",
    401: "UNAUTHORIZED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    409: "CONFLICT",
    422: "VALIDATION_ERROR",
    429: "RATE_LIMITED",
    500: "INTERNAL_ERROR",
    502: "BAD_GATEWAY",
    503: "SERVICE_UNAVAILABLE",
}


def _http_status_code_name(status_code: int) -> str:
    return _HTTP_NAMES.get(status_code, f"HTTP_{status_code}")


def _http_status_message(status_code: int) -> str:
    return {
        400: "Permintaan tidak valid.",
        401: "Autentikasi diperlukan.",
        403: "Anda tidak memiliki akses ke sumber daya ini.",
        404: "Sumber daya tidak ditemukan.",
        405: "Metode tidak diizinkan.",
        409: "Permintaan bertentangan dengan status saat ini.",
        422: "Data yang dikirim tidak valid.",
        500: "Terjadi kesalahan pada server.",
    }.get(status_code, "Terjadi kesalahan.")


def install_error_handlers(app: FastAPI) -> None:
    """Attach every standardized error handler to `app`."""
    app.add_exception_handler(AppError, handle_app_error)  # type: ignore[arg-type]
    app.add_exception_handler(StarletteHTTPException, handle_http_exception)  # type: ignore[arg-type]
    app.add_exception_handler(RequestValidationError, handle_validation_error)  # type: ignore[arg-type]
    app.add_exception_handler(Exception, handle_unexpected_error)
