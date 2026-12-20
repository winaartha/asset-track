import assert from "node:assert/strict";
import { test } from "node:test";

import type {
  AssetActivityLogResponse,
  AssetDepreciationResponse,
  AssetDetailResponse,
} from "../src/lib/api";
import {
  activityActionMeta,
  activityActorLabel,
  activityLogView,
  archiveConfirmCopy,
  archiveEligibility,
  assetDetailErrorText,
  assetDetailHref,
  assetDetailHrefFromQrPayload,
  assetDetailTarget,
  assetQrFileName,
  buildAssetConditionStatusUpdate,
  buildAssetQrPayload,
  depreciationMethodLabel,
  depreciationSummary,
  formatActivityTime,
  generateAssetQrSvg,
  needsTerminalStatusConfirmation,
  parseAssetQrPayload,
  statusChangeConfirmCopy,
} from "../src/lib/asset-detail.ts";

const ASSET_ID = "11111111-1111-4111-8111-111111111111";
const COMPANY_ID = "22222222-2222-4222-8222-222222222222";
const OFFICE_ID = "3d4f0f2a-6f4f-4a9f-9e5b-0d3a1c2b4e5f";
const CATEGORY_ID = "0f2f67d8-5d58-4a0d-9a22-1b7f9a5c3e41";

function depreciation(
  overrides: Partial<AssetDepreciationResponse> = {},
): AssetDepreciationResponse {
  return {
    is_depreciable: true,
    method: "straight_line",
    purchase_date: "2026-01-15",
    purchase_price: "15000000.00",
    residual_value: "1000000.00",
    useful_life_months: 48,
    depreciation_start_date: "2026-02-01",
    depreciation_stopped_at: null,
    annual_depreciation: "3500000.00",
    monthly_depreciation: "291666.67",
    accumulated_depreciation: "583333.33",
    current_book_value: "14416666.67",
    as_of_date: "2026-03-01",
    disclaimer:
      "Nilai buku merupakan estimasi sistem, bukan laporan akuntansi resmi.",
    ...overrides,
  };
}

function detail(
  overrides: Partial<AssetDetailResponse> = {},
): AssetDetailResponse {
  return {
    id: ASSET_ID,
    company_id: COMPANY_ID,
    home_office_id: OFFICE_ID,
    home_office_name: "Kantor Jakarta",
    current_office_id: OFFICE_ID,
    current_office_name: "Kantor Jakarta",
    category_id: CATEGORY_ID,
    category_name: "Elektronik & IT",
    asset_code: "AST-JKT-0001",
    qr_payload: `assettrack://assets/${ASSET_ID}`,
    asset_name: "Laptop Operasional",
    brand: "Lenovo",
    model: "ThinkPad T14",
    serial_number: "SN-123456",
    condition: "good",
    operational_status: "available",
    is_depreciable: true,
    purchase_price: "15000000.00",
    current_book_value: "14416666.67",
    primary_photo_url: null,
    archived_at: null,
    created_at: "2026-01-15T00:00:00Z",
    updated_at: "2026-03-01T00:00:00Z",
    description: "Laptop tim finance",
    warranty_expiration: "2028-01-15",
    depreciation: depreciation(),
    photos: [],
    ...overrides,
  };
}

function activityLog(
  overrides: Partial<AssetActivityLogResponse> = {},
): AssetActivityLogResponse {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    asset_id: ASSET_ID,
    actor_user_id: "44444444-4444-4444-8444-444444444444",
    actor_name: "Budi Santoso",
    action: "ASSET_CREATED",
    description: "Aset tetap didaftarkan.",
    old_values: null,
    new_values: null,
    created_at: "2026-03-01T09:05:00Z",
    ...overrides,
  };
}

test("activity action metadata covers known and unknown actions", () => {
  assert.deepEqual(activityActionMeta("ASSET_CREATED"), {
    label: "Aset didaftarkan",
    tone: "success",
  });
  assert.deepEqual(activityActionMeta("ASSET_ARCHIVED"), {
    label: "Aset diarsipkan",
    tone: "danger",
  });
  assert.deepEqual(activityActionMeta("  ASSET_PHOTO_ADDED  "), {
    label: "Foto ditambahkan",
    tone: "info",
  });
  assert.deepEqual(activityActionMeta("custom_audit_event"), {
    label: "Custom Audit Event",
    tone: "neutral",
  });
  assert.deepEqual(activityActionMeta(""), {
    label: "Aktivitas Aset",
    tone: "neutral",
  });
});

test("activity actor fallback distinguishes deleted users and system logs", () => {
  assert.equal(
    activityActorLabel({ actor_name: "  Siti  ", actor_user_id: "u1" }),
    "Siti",
  );
  assert.equal(
    activityActorLabel({ actor_name: null, actor_user_id: "u1" }),
    "Pengguna",
  );
  assert.equal(
    activityActorLabel({ actor_name: "   ", actor_user_id: null }),
    "Sistem",
  );
});

test("activity timestamps are formatted in UTC", () => {
  assert.equal(formatActivityTime("2026-03-01T09:05:00Z"), "1 Mar 2026, 09.05 UTC");
  assert.equal(formatActivityTime("2026-12-16T23:59:00Z"), "16 Des 2026, 23.59 UTC");
  assert.equal(formatActivityTime(null), "—");
  assert.equal(formatActivityTime("not-a-date"), "—");
});

test("activity log view normalizes description and actor", () => {
  const view = activityLogView(activityLog({ description: "  " }));
  assert.deepEqual(view, {
    label: "Aset didaftarkan",
    tone: "success",
    actor: "Budi Santoso",
    timestamp: "1 Mar 2026, 09.05 UTC",
    description: "Aset didaftarkan",
  });

  const custom = activityLogView(
    activityLog({
      action: "ASSET_PHOTO_DELETED",
      description: "Foto aset dihapus.",
      actor_name: null,
      actor_user_id: null,
    }),
  );
  assert.equal(custom.label, "Foto dihapus");
  assert.equal(custom.tone, "neutral");
  assert.equal(custom.actor, "Sistem");
  assert.equal(custom.description, "Foto aset dihapus.");
});

test("archive eligibility mirrors archived and borrowed backend guards", () => {
  assert.deepEqual(
    archiveEligibility({ archived_at: null, operational_status: "available" }),
    { allowed: true },
  );
  assert.deepEqual(
    archiveEligibility({ archived_at: null, operational_status: "retired" }),
    { allowed: true },
  );

  const archived = archiveEligibility({
    archived_at: "2026-03-02T00:00:00Z",
    operational_status: "available",
  });
  assert.equal(archived.allowed, false);
  if (!archived.allowed) assert.match(archived.message, /sudah diarsipkan/i);

  const borrowed = archiveEligibility({
    archived_at: null,
    operational_status: "borrowed",
  });
  assert.equal(borrowed.allowed, false);
  if (!borrowed.allowed) assert.match(borrowed.message, /dipinjam/i);
});

test("archive confirmation copy names the asset and uses destructive tone", () => {
  const copy = archiveConfirmCopy({ asset_name: "  Proyektor Ruang Rapat " });
  assert.equal(copy.title, "Arsipkan Aset?");
  assert.equal(copy.confirmLabel, "Ya, Arsipkan");
  assert.equal(copy.destructive, true);
  assert.match(copy.message, /Proyektor Ruang Rapat/);
  assert.match(copy.message, /soft delete/i);

  const fallback = archiveConfirmCopy({ asset_name: null });
  assert.match(fallback.message, /^Aset ini/);
});

test("terminal status confirmation covers entering, leaving, and no-op pairs", () => {
  assert.equal(needsTerminalStatusConfirmation("available", "lost"), true);
  assert.equal(needsTerminalStatusConfirmation("available", "retired"), true);
  assert.equal(needsTerminalStatusConfirmation("borrowed", "lost"), true);
  assert.equal(needsTerminalStatusConfirmation("retired", "available"), true);
  assert.equal(needsTerminalStatusConfirmation("lost", "under_maintenance"), true);
  assert.equal(needsTerminalStatusConfirmation(null, "lost"), true);
  assert.equal(needsTerminalStatusConfirmation(undefined, "retired"), true);

  assert.equal(needsTerminalStatusConfirmation("available", "borrowed"), false);
  assert.equal(needsTerminalStatusConfirmation("available", "available"), false);
  assert.equal(needsTerminalStatusConfirmation("lost", "lost"), false);
  assert.equal(needsTerminalStatusConfirmation(null, "available"), false);
  assert.equal(needsTerminalStatusConfirmation("retired", null), false);
});

test("status change confirmation copy distinguishes lost, retired, and reactivation", () => {
  const lost = statusChangeConfirmCopy("available", "lost", "Kamera Sony");
  assert.equal(lost.title, "Tandai Aset Hilang?");
  assert.equal(lost.confirmLabel, "Ya, Tandai Lost");
  assert.equal(lost.destructive, true);
  assert.match(lost.message, /Kamera Sony akan ditandai Lost/);

  const retired = statusChangeConfirmCopy("available", "retired", null);
  assert.equal(retired.title, "Tandai Aset Retired?");
  assert.equal(retired.confirmLabel, "Ya, Tandai Retired");
  assert.match(retired.message, /^Aset ini akan ditandai Retired/);

  const reactivated = statusChangeConfirmCopy("retired", "available", "Kamera Sony");
  assert.equal(reactivated.title, "Ubah Status Terminal?");
  assert.equal(reactivated.confirmLabel, "Ya, Ubah Status");
  assert.equal(reactivated.destructive, true);
  assert.match(reactivated.message, /dari status Retired menjadi available/);
});

test("quick condition/status update blocks archived assets", () => {
  const result = buildAssetConditionStatusUpdate(
    { ...detail({ archived_at: "2026-03-02T00:00:00Z" }) },
    { condition: "damaged", operational_status: "under_maintenance" },
    "company_admin",
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.message, /sudah diarsipkan/i);
});

test("quick condition/status update returns a null body when unchanged", () => {
  const result = buildAssetConditionStatusUpdate(
    { condition: "good", operational_status: "available", archived_at: null },
    { condition: "good", operational_status: "available" },
    "inventory_manager",
  );
  assert.deepEqual(result, {
    ok: true,
    body: null,
    condition: "good",
    operational_status: "available",
  });
});

test("quick condition/status update sends only changed fields after matrix validation", () => {
  const result = buildAssetConditionStatusUpdate(
    { condition: "good", operational_status: "available", archived_at: null },
    { condition: "damaged", operational_status: "under_maintenance" },
    "office_admin",
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.body, {
      condition: "damaged",
      operational_status: "under_maintenance",
    });
  }

  const statusOnly = buildAssetConditionStatusUpdate(
    { condition: "good", operational_status: "available", archived_at: null },
    { condition: "good", operational_status: "retired" },
    "company_admin",
  );
  assert.equal(statusOnly.ok, true);
  if (statusOnly.ok) {
    assert.deepEqual(statusOnly.body, { operational_status: "retired" });
  }
});

test("quick condition/status update rejects invalid condition-status pairs", () => {
  const damagedAvailable = buildAssetConditionStatusUpdate(
    { condition: "good", operational_status: "available", archived_at: null },
    { condition: "damaged", operational_status: "available" },
    "company_admin",
  );
  assert.equal(damagedAvailable.ok, false);
  if (!damagedAvailable.ok) {
    assert.match(damagedAvailable.message, /Damaged\/Under Repair/);
  }

  const underRepairBorrowed = buildAssetConditionStatusUpdate(
    { condition: "good", operational_status: "available", archived_at: null },
    { condition: "under_repair", operational_status: "borrowed" },
    "company_admin",
  );
  assert.equal(underRepairBorrowed.ok, false);
  if (!underRepairBorrowed.ok) {
    assert.match(underRepairBorrowed.message, /diperbaiki/);
    assert.match(underRepairBorrowed.message, /Borrowed/);
  }
});

test("quick condition/status update blocks manual return from borrowed to available", () => {
  const result = buildAssetConditionStatusUpdate(
    { condition: "good", operational_status: "borrowed", archived_at: null },
    { condition: "good", operational_status: "available" },
    "company_admin",
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.message, /pengembalian peminjaman/i);
});

test("quick condition/status update enforces terminal-status role rules", () => {
  const managerSetTerminal = buildAssetConditionStatusUpdate(
    { condition: "good", operational_status: "available", archived_at: null },
    { condition: "good", operational_status: "lost" },
    "inventory_manager",
  );
  assert.equal(managerSetTerminal.ok, false);
  if (!managerSetTerminal.ok) {
    assert.match(managerSetTerminal.message, /Retired\/Lost/);
  }

  const managerEditTerminal = buildAssetConditionStatusUpdate(
    { condition: "good", operational_status: "lost", archived_at: null },
    { condition: "good", operational_status: "available" },
    "inventory_manager",
  );
  assert.equal(managerEditTerminal.ok, false);
  if (!managerEditTerminal.ok) {
    assert.match(managerEditTerminal.message, /berstatus terminal/);
  }

  const adminReactivates = buildAssetConditionStatusUpdate(
    { condition: "good", operational_status: "lost", archived_at: null },
    { condition: "good", operational_status: "available" },
    "company_owner",
  );
  assert.equal(adminReactivates.ok, true);
  if (adminReactivates.ok) {
    assert.deepEqual(adminReactivates.body, {
      operational_status: "available",
    });
  }

  const officeAdminSetsLost = buildAssetConditionStatusUpdate(
    { condition: "good", operational_status: "available", archived_at: null },
    { condition: "good", operational_status: "lost" },
    "office_admin",
  );
  assert.equal(officeAdminSetsLost.ok, true);
  if (officeAdminSetsLost.ok) {
    assert.deepEqual(officeAdminSetsLost.body, { operational_status: "lost" });
  }
});

test("detail error copy maps known API codes and ignores unknown ones", () => {
  assert.match(
    assetDetailErrorText({ code: "ASSET_BORROWED_CANNOT_ARCHIVE" }) ?? "",
    /pengembalian peminjaman/i,
  );
  assert.match(
    assetDetailErrorText({ code: "ASSET_ARCHIVED" }) ?? "",
    /sudah diarsipkan/i,
  );
  assert.match(
    assetDetailErrorText({ code: "ASSET_NOT_FOUND" }) ?? "",
    /tidak ditemukan/i,
  );
  assert.match(
    assetDetailErrorText({ code: "ASSET_PHOTO_NOT_FOUND" }) ?? "",
    /Foto aset tidak ditemukan/,
  );
  assert.equal(assetDetailErrorText({ code: "SOMETHING_ELSE" }), null);
  assert.equal(assetDetailErrorText({}), null);
  assert.equal(assetDetailErrorText(null), null);
  assert.equal(assetDetailErrorText(undefined), null);
});

test("QR payload parsing accepts deep links and raw UUIDs, rejecting other input", () => {
  assert.equal(parseAssetQrPayload(`assettrack://assets/${ASSET_ID}`), ASSET_ID);
  assert.equal(
    parseAssetQrPayload(`  ASSETTRACK://ASSETS/${ASSET_ID.toUpperCase()}/?x=1  `),
    ASSET_ID,
  );
  assert.equal(parseAssetQrPayload(ASSET_ID), ASSET_ID);
  assert.equal(parseAssetQrPayload(` ${ASSET_ID} `), ASSET_ID);

  assert.equal(parseAssetQrPayload(""), null);
  assert.equal(parseAssetQrPayload(null), null);
  assert.equal(parseAssetQrPayload(undefined), null);
  assert.equal(parseAssetQrPayload("assettrack://assets/not-a-uuid"), null);
  assert.equal(
    parseAssetQrPayload(`assettrack://assets/${ASSET_ID}/nested`),
    null,
  );
  assert.equal(
    parseAssetQrPayload(`https://example.com/assets/${ASSET_ID}`),
    null,
  );
  assert.equal(parseAssetQrPayload("assettrack://assets/%E0%A4%A"), null);
});

test("QR helpers build payloads, route hrefs, and safe SVG filenames", () => {
  assert.equal(buildAssetQrPayload(` ${ASSET_ID} `), `assettrack://assets/${ASSET_ID}`);
  assert.equal(assetDetailHref(ASSET_ID), `/(app)/assets/${ASSET_ID}`);
  assert.deepEqual(assetDetailTarget(` ${ASSET_ID} `), {
    pathname: "/(app)/assets/[id]/index",
    params: { id: ASSET_ID },
  });
  assert.equal(
    assetDetailHrefFromQrPayload(`assettrack://assets/${ASSET_ID}`),
    `/(app)/assets/${ASSET_ID}`,
  );
  assert.equal(assetDetailHrefFromQrPayload("bukan-qr"), null);

  assert.equal(
    assetQrFileName({ id: ASSET_ID, asset_code: "AST/JKT 0001" }),
    "asset-qr-ast-jkt-0001.svg",
  );
  assert.equal(
    assetQrFileName({ id: ASSET_ID, asset_code: null }),
    `asset-qr-${ASSET_ID}.svg`,
  );
  assert.equal(
    assetQrFileName({ id: ASSET_ID, asset_code: "   " }),
    `asset-qr-${ASSET_ID}.svg`,
  );
});

test("QR SVG generation returns standalone SVG markup", async () => {
  const payload = buildAssetQrPayload(ASSET_ID);
  const svg = await generateAssetQrSvg(payload);
  assert.match(svg, /^<svg[\s>]/);
  assert.match(svg, /<\/svg>\s*$/);
  assert.match(svg, /viewBox=/);

  await assert.rejects(() => generateAssetQrSvg("   "), /kosong/i);
});

test("depreciation summary formats straight-line estimation rows", () => {
  assert.equal(depreciationMethodLabel("straight_line"), "Garis Lurus");
  assert.equal(depreciationMethodLabel("Straight-Line"), "Garis Lurus");
  assert.equal(
    depreciationMethodLabel("declining_balance"),
    "declining_balance",
  );
  assert.equal(depreciationMethodLabel(null), "—");

  const summary = depreciationSummary(depreciation());
  assert.equal(summary.isDepreciable, true);
  assert.equal(summary.methodLabel, "Garis Lurus");
  assert.deepEqual(summary.rows, [
    { label: "Harga Perolehan", value: "Rp15.000.000", tabular: true },
    { label: "Nilai Residu", value: "Rp1.000.000", tabular: true },
    { label: "Umur Ekonomis", value: "48 bulan", tabular: true },
    { label: "Penyusutan per Tahun", value: "Rp3.500.000", tabular: true },
    { label: "Penyusutan per Bulan", value: "Rp291.667", tabular: true },
    { label: "Akumulasi Penyusutan", value: "Rp583.333", tabular: true },
  ]);
  assert.equal(summary.bookValue, "Rp14.416.667");
  assert.equal(summary.stopNote, null);
  assert.equal(summary.asOfLabel, "Per 1 Mar 2026");
  assert.equal(
    summary.disclaimer,
    "Nilai buku merupakan estimasi sistem, bukan laporan akuntansi resmi.",
  );
});

test("depreciation summary handles stopped, missing, and non-depreciable assets", () => {
  const stopped = depreciationSummary(
    depreciation({
      depreciation_stopped_at: "2026-03-01T00:00:00Z",
      useful_life_months: null,
      purchase_price: null,
      residual_value: "",
    }),
  );
  assert.equal(stopped.stopNote, "Penyusutan dihentikan per 1 Mar 2026.");
  assert.equal(stopped.rows[0]?.value, "—");
  assert.equal(stopped.rows[2]?.value, "—");

  const notDepreciable = depreciationSummary(
    depreciation({
      is_depreciable: false,
      method: "none",
      purchase_price: "5000000.00",
      current_book_value: "",
      residual_value: "0",
      useful_life_months: null,
      annual_depreciation: "0",
      monthly_depreciation: "0",
      accumulated_depreciation: "0",
      as_of_date: "",
      disclaimer: "",
    }),
  );
  assert.equal(notDepreciable.isDepreciable, false);
  assert.equal(notDepreciable.methodLabel, "Tidak disusutkan");
  assert.equal(notDepreciable.rows.length, 1);
  assert.equal(notDepreciable.bookValue, "Rp5.000.000");
  assert.equal(notDepreciable.asOfLabel, "");
  assert.equal(notDepreciable.disclaimer, "");
});
