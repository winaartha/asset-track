/**
 * Pure helpers for the QR Code Scanner (module 06, task 3.4).
 *
 * Labels encode `assettrack://assets/<uuid>` (module 06 design decision 1).
 * The scanner validates that shape on the device first, so arbitrary QR codes
 * (promo links, Wi-Fi, other apps) are never sent to the API. The backend
 * still re-validates and enforces tenant isolation on every lookup.
 */

import { ApiError } from "./api-error.ts";

/**
 * Same bound the API applies before parsing a payload.
 */
export const ASSET_QR_MAX_LENGTH = 200;

const ASSET_QR_PATTERN =
  /^assettrack:\/\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;

/**
 * Canonical `assettrack://assets/<uuid>` token of an AssetTrack label, or
 * `null` for any other QR code. Scheme/host case and a trailing slash are
 * tolerated; extra segments, query strings, and bare UUIDs are not.
 */
export function parseAssetQrPayload(raw: string): string | null {
  if (raw.length > ASSET_QR_MAX_LENGTH) return null;
  const match = ASSET_QR_PATTERN.exec(raw.trim());
  if (!match) return null;
  return `assettrack://assets/${match[1].toLowerCase()}`;
}

export type ScanFeedback = {
  title: string;
  message: string;
};

/**
 * Shown when the camera reads a QR that is not an AssetTrack asset label.
 */
export const NOT_ASSET_QR_FEEDBACK: ScanFeedback = {
  title: "Bukan QR Aset AssetTrack",
  message:
    "Kode ini bukan label aset AssetTrack. Arahkan kamera ke label QR yang tertempel pada aset.",
};

/**
 * User-facing explanation for a failed `GET /assets/by-qr/{payload}` lookup.
 */
export function scanErrorFeedback(error: unknown): ScanFeedback {
  if (error instanceof ApiError) {
    if (error.status === 404) {
      return {
        title: "Aset Tidak Ditemukan",
        message:
          "QR ini tidak terdaftar sebagai aset aktif di perusahaan Anda. Pastikan label milik perusahaan Anda dan aset belum diarsipkan.",
      };
    }
    if (error.status === 403) {
      return {
        title: "Aset Kantor Lain",
        message:
          "Aset ini tercatat di kantor lain. Hubungi admin kantor pemilik untuk melihat detailnya.",
      };
    }
    if (error.status === 0) {
      return {
        title: "Tidak Dapat Terhubung",
        message: "Periksa koneksi internet Anda, lalu pindai ulang label aset.",
      };
    }
  }

  return {
    title: "Gagal Mencocokkan Aset",
    message:
      error instanceof Error && error.message.length > 0
        ? error.message
        : "Aset gagal dicocokkan. Silakan pindai ulang.",
  };
}
