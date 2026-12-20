import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError } from "../src/lib/api-error.ts";
import {
  ASSET_QR_MAX_LENGTH,
  NOT_ASSET_QR_FEEDBACK,
  parseAssetQrPayload,
  scanErrorFeedback,
} from "../src/lib/qr-scan.ts";

const ASSET_ID = "6f1c2d3e-4a5b-4c6d-8e7f-901234567890";
const CANONICAL = `assettrack://assets/${ASSET_ID}`;

test("parseAssetQrPayload returns the canonical token for AssetTrack labels", () => {
  assert.equal(parseAssetQrPayload(CANONICAL), CANONICAL);
  assert.equal(parseAssetQrPayload(`  ${CANONICAL}\n`), CANONICAL);
  assert.equal(parseAssetQrPayload(`${CANONICAL}/`), CANONICAL);

  assert.equal(
    parseAssetQrPayload(`AssetTrack://Assets/${ASSET_ID.toUpperCase()}`),
    CANONICAL,
  );
});

test("parseAssetQrPayload rejects every other QR before any network call", () => {
  for (const raw of [
    "",
    ASSET_ID,
    "https://example.com/promo",
    `https://evil.example/assets/${ASSET_ID}`,
    `assettrack://offices/${ASSET_ID}`,
    "assettrack://assets/not-a-uuid",
    `${CANONICAL}/photos`,
    `${CANONICAL}?ref=label`,
    `assettrack:/assets/${ASSET_ID}`,
    `${CANONICAL}${" ".repeat(ASSET_QR_MAX_LENGTH)}x`,
  ]) {
    assert.equal(parseAssetQrPayload(raw), null, JSON.stringify(raw));
  }
});

test("scanErrorFeedback explains a 404 as not found in the user's company", () => {
  const feedback = scanErrorFeedback(
    new ApiError(
      404,
      "ASSET_NOT_FOUND",
      "Aset tidak ditemukan di perusahaan Anda.",
    ),
  );

  assert.equal(feedback.title, "Aset Tidak Ditemukan");
  assert.match(feedback.message, /perusahaan Anda/);
});

test("scanErrorFeedback explains office scope, offline, and unknown failures", () => {
  assert.equal(
    scanErrorFeedback(new ApiError(403, "OFFICE_ACCESS_DENIED", "x")).title,
    "Aset Kantor Lain",
  );

  assert.equal(
    scanErrorFeedback(ApiError.network(new Error("offline"))).title,
    "Tidak Dapat Terhubung",
  );

  const unknown = scanErrorFeedback(new Error("Boom"));
  assert.equal(unknown.title, "Gagal Mencocokkan Aset");
  assert.equal(unknown.message, "Boom");
});

test("NOT_ASSET_QR_FEEDBACK tells the user the code is not an AssetTrack label", () => {
  assert.equal(NOT_ASSET_QR_FEEDBACK.title, "Bukan QR Aset AssetTrack");
});
