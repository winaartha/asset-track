/**
 * Standard API error type and envelope parsing.
 *
 * The backend (task 2.3) always answers errors as:
 *   `{"error": {"code": "...", "message": "...", "details": null}}`
 * so the mobile client turns that into a single `ApiError` shape, including
 * for responses that do not follow the envelope (proxies, gateways, HTML).
 */

export type ApiErrorPayload = {
  code: string;
  message: string;
  details?: unknown;
};

const STATUS_MESSAGES: Record<number, string> = {
  400: "Permintaan tidak valid.",
  401: "Sesi kamu sudah berakhir. Silakan masuk kembali.",
  403: "Kamu tidak memiliki akses ke sumber daya ini.",
  404: "Sumber daya tidak ditemukan.",
  409: "Permintaan bertentangan dengan status saat ini.",
  422: "Data yang dikirim tidak valid.",
  429: "Terlalu banyak permintaan. Coba lagi sebentar.",
  500: "Terjadi kesalahan pada server.",
  502: "Server tidak dapat dijangkau.",
  503: "Layanan sedang tidak tersedia.",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Extract the canonical envelope, or return `null` when the body does not have
 * the expected shape.
 */
export function parseErrorEnvelope(body: unknown): ApiErrorPayload | null {
  if (!isRecord(body)) return null;
  const envelope = body.error;
  if (!isRecord(envelope)) return null;

  const { code, message, details } = envelope;
  if (typeof code !== "string" || code.length === 0) return null;
  if (typeof message !== "string" || message.length === 0) return null;

  return { code, message, details };
}

export function statusFallbackCode(status: number): string {
  return status === 0 ? "NETWORK_ERROR" : `HTTP_${status}`;
}

export function statusFallbackMessage(status: number): string {
  return STATUS_MESSAGES[status] ?? "Terjadi kesalahan tak terduga.";
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static fromResponse(status: number, body: unknown): ApiError {
    const envelope = parseErrorEnvelope(body);
    if (envelope) {
      return new ApiError(status, envelope.code, envelope.message, envelope.details);
    }
    return new ApiError(
      status,
      statusFallbackCode(status),
      statusFallbackMessage(status),
      body ?? undefined,
    );
  }

  static network(cause: unknown): ApiError {
    return new ApiError(0, "NETWORK_ERROR", "Tidak dapat terhubung ke server.", {
      cause: cause instanceof Error ? cause.message : String(cause),
    });
  }
}
