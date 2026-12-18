import assert from "node:assert/strict";
import { test } from "node:test";

import type { AssetDetailResponse } from "../src/lib/api";
import {
  ASSET_PHOTO_MAX_BYTES,
  assetErrorField,
  assetFormValuesFromDetail,
  assetPhotoErrorText,
  assetWriteErrorBanner,
  canAccessAssetForm,
  canChooseAssetOffice,
  canManageTerminalStatus,
  conditionChoiceOptions,
  conditionStatusMatrixError,
  decimalToMoneyInput,
  EMPTY_ASSET_FORM_VALUES,
  isBorrowedReturnBlocked,
  isConditionStatusLockedForRole,
  isOfficeScopedAssetRole,
  isTerminalAssetStatus,
  normalizeMoneyDigits,
  normalizePhotoMimeType,
  normalizeStatusForCondition,
  photoFileName,
  statusChoiceOptions,
  toCreateAssetRequest,
  toUpdateAssetRequest,
  validatePickedPhoto,
  type AssetConditionValue,
  type AssetFormValues,
  type AssetStatusValue,
} from "../src/lib/asset-form.ts";

const OFFICE_ID = "3d4f0f2a-6f4f-4a9f-9e5b-0d3a1c2b4e5f";
const CATEGORY_ID = "0f2f67d8-5d58-4a0d-9a22-1b7f9a5c3e41";

function formValues(overrides: Partial<AssetFormValues> = {}): AssetFormValues {
  return {
    ...EMPTY_ASSET_FORM_VALUES,
    home_office_id: OFFICE_ID,
    category_id: CATEGORY_ID,
    asset_name: "Laptop Operasional",
    purchase_date: "2026-01-15",
    purchase_price: "15000000",
    useful_life_months: "48",
    ...overrides,
  };
}

function detail(overrides: Partial<AssetDetailResponse> = {}): AssetDetailResponse {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    company_id: "22222222-2222-4222-8222-222222222222",
    home_office_id: OFFICE_ID,
    home_office_name: "Kantor Jakarta",
    current_office_id: OFFICE_ID,
    current_office_name: "Kantor Jakarta",
    category_id: CATEGORY_ID,
    category_name: "Elektronik & IT",
    asset_code: "AST-JKT-0001",
    qr_payload: "assettrack://assets/11111111-1111-4111-8111-111111111111",
    asset_name: "Laptop Operasional",
    brand: "Lenovo",
    model: null,
    serial_number: null,
    condition: "good",
    operational_status: "available",
    is_depreciable: true,
    purchase_price: "15000000.00",
    current_book_value: "12000000.00",
    primary_photo_url: null,
    archived_at: null,
    created_at: "2026-01-15T00:00:00Z",
    updated_at: "2026-01-15T00:00:00Z",
    description: null,
    warranty_expiration: null,
    depreciation: {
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
      accumulated_depreciation: "3000000.00",
      current_book_value: "12000000.00",
      as_of_date: "2026-12-18",
      disclaimer: "Estimasi.",
    },
    photos: [],
    ...overrides,
  };
}

test("role helpers gate form access, office selection, and terminal statuses", () => {
  for (const role of [
    "company_owner",
    "company_admin",
    "office_admin",
    "inventory_manager",
  ] as const) {
    assert.equal(canAccessAssetForm(role), true);
  }
  assert.equal(canAccessAssetForm("super_admin"), false);

  assert.equal(isOfficeScopedAssetRole("office_admin"), true);
  assert.equal(isOfficeScopedAssetRole("inventory_manager"), true);
  assert.equal(isOfficeScopedAssetRole("company_admin"), false);

  assert.equal(canChooseAssetOffice("company_owner"), true);
  assert.equal(canChooseAssetOffice("company_admin"), true);
  assert.equal(canChooseAssetOffice("office_admin"), false);
  assert.equal(canChooseAssetOffice("inventory_manager"), false);

  assert.equal(canManageTerminalStatus("company_owner"), true);
  assert.equal(canManageTerminalStatus("company_admin"), true);
  assert.equal(canManageTerminalStatus("office_admin"), true);
  assert.equal(canManageTerminalStatus("inventory_manager"), false);
  assert.equal(canManageTerminalStatus("super_admin"), false);

  assert.equal(isTerminalAssetStatus("retired"), true);
  assert.equal(isTerminalAssetStatus("lost"), true);
  assert.equal(isTerminalAssetStatus("available"), false);
});

test("condition/status matrix mirrors ConditionStatusValidator", () => {
  assert.match(
    conditionStatusMatrixError("damaged", "available") ?? "",
    /tidak boleh berstatus Available/,
  );
  assert.match(
    conditionStatusMatrixError("under_repair", "available") ?? "",
    /tidak boleh berstatus Available/,
  );
  assert.match(
    conditionStatusMatrixError("under_repair", "borrowed") ?? "",
    /tidak boleh berstatus Borrowed/,
  );
  assert.equal(conditionStatusMatrixError("damaged", "borrowed"), null);
  assert.equal(conditionStatusMatrixError("damaged", "under_maintenance"), null);
  assert.equal(conditionStatusMatrixError("good", "available"), null);
  assert.equal(conditionStatusMatrixError("under_repair", "under_maintenance"), null);

  assert.equal(isBorrowedReturnBlocked("borrowed", "available"), true);
  assert.equal(isBorrowedReturnBlocked("borrowed", "under_maintenance"), false);
  assert.equal(isBorrowedReturnBlocked("available", "available"), false);
  assert.equal(isBorrowedReturnBlocked(null, "available"), false);
});

test("impaired condition auto-moves available/borrowed statuses safely", () => {
  assert.equal(normalizeStatusForCondition("damaged", "available"), "under_maintenance");
  assert.equal(normalizeStatusForCondition("under_repair", "available"), "under_maintenance");
  assert.equal(normalizeStatusForCondition("under_repair", "borrowed"), "under_maintenance");
  assert.equal(normalizeStatusForCondition("damaged", "borrowed"), "borrowed");
  assert.equal(normalizeStatusForCondition("good", "available"), "available");
  assert.equal(
    normalizeStatusForCondition("under_repair", "under_maintenance"),
    "under_maintenance",
  );
});

test("status options disable matrix violations, borrowed return, and terminal roles", () => {
  const byValue = (
    status: AssetStatusValue,
    options: ReturnType<typeof statusChoiceOptions>,
  ) => options.find((option) => option.value === status);

  const damaged = statusChoiceOptions({
    role: "inventory_manager",
    condition: "damaged",
  });
  assert.equal(byValue("available", damaged)?.disabled, true);
  assert.equal(byValue("borrowed", damaged)?.disabled, undefined);
  assert.equal(byValue("retired", damaged)?.disabled, true);
  assert.equal(byValue("lost", damaged)?.disabled, true);

  const underRepair = statusChoiceOptions({
    role: "office_admin",
    condition: "under_repair",
  });
  assert.equal(byValue("available", underRepair)?.disabled, true);
  assert.equal(byValue("borrowed", underRepair)?.disabled, true);
  assert.equal(byValue("retired", underRepair)?.disabled, undefined);

  const borrowedAsset = statusChoiceOptions({
    role: "office_admin",
    condition: "good",
    currentStatus: "borrowed",
    editing: true,
  });
  assert.equal(byValue("available", borrowedAsset)?.disabled, true);
  assert.equal(byValue("borrowed", borrowedAsset)?.disabled, undefined);
  assert.match(
    byValue("available", borrowedAsset)?.description ?? "",
    /pengembalian/,
  );

  const good = statusChoiceOptions({
    role: "company_admin",
    condition: "good",
  });
  assert.equal(good.every((option) => !option.disabled), true);
});

test("terminal assets lock condition/status for inventory managers only", () => {
  assert.equal(
    isConditionStatusLockedForRole({
      role: "inventory_manager",
      currentStatus: "retired",
      editing: true,
    }),
    true,
  );
  assert.equal(
    isConditionStatusLockedForRole({
      role: "inventory_manager",
      currentStatus: "lost",
      editing: true,
    }),
    true,
  );
  assert.equal(
    isConditionStatusLockedForRole({
      role: "inventory_manager",
      currentStatus: "available",
      editing: true,
    }),
    false,
  );
  assert.equal(
    isConditionStatusLockedForRole({
      role: "inventory_manager",
      currentStatus: "retired",
      editing: false,
    }),
    false,
  );
  assert.equal(
    isConditionStatusLockedForRole({
      role: "office_admin",
      currentStatus: "retired",
      editing: true,
    }),
    false,
  );
});

test("condition choices use the canonical badge labels", () => {
  assert.deepEqual(conditionChoiceOptions(), [
    { value: "good", label: "Good" },
    { value: "damaged", label: "Damaged" },
    { value: "under_repair", label: "Under Repair" },
  ]);
});

test("money helpers normalise whole-rupiah inputs and API decimals", () => {
  assert.equal(decimalToMoneyInput("15000000.00"), "15000000");
  assert.equal(decimalToMoneyInput("15000000.25"), "15000000");
  assert.equal(decimalToMoneyInput("15000000.50"), "15000001");
  assert.equal(decimalToMoneyInput(1234), "1234");
  assert.equal(decimalToMoneyInput("0.00"), "0");
  assert.equal(decimalToMoneyInput(null), "");
  assert.equal(decimalToMoneyInput(undefined), "");
  assert.equal(decimalToMoneyInput("abc"), "");

  assert.equal(normalizeMoneyDigits(""), "0");
  assert.equal(normalizeMoneyDigits("  "), "0");
  assert.equal(normalizeMoneyDigits("0001500"), "1500");
  assert.equal(normalizeMoneyDigits("0"), "0");
});

test("detail maps into form values including nullable fields", () => {
  const values = assetFormValuesFromDetail(detail());
  assert.deepEqual(values, {
    home_office_id: OFFICE_ID,
    category_id: CATEGORY_ID,
    asset_code: "AST-JKT-0001",
    asset_name: "Laptop Operasional",
    brand: "Lenovo",
    model: "",
    serial_number: "",
    condition: "good",
    operational_status: "available",
    is_depreciable: true,
    purchase_date: "2026-01-15",
    purchase_price: "15000000",
    residual_value: "1000000",
    useful_life_months: "48",
    depreciation_start_date: "2026-02-01",
    warranty_expiration: "",
    description: "",
  });

  const sparse = assetFormValuesFromDetail(
    detail({
      is_depreciable: false,
      purchase_price: null,
      description: "Catatan",
      warranty_expiration: "2027-01-15T00:00:00Z",
      depreciation: {
        ...detail().depreciation,
        purchase_date: null,
        purchase_price: null,
        residual_value: "0",
        useful_life_months: null,
        depreciation_start_date: null,
      },
    }),
  );
  assert.equal(sparse.is_depreciable, false);
  assert.equal(sparse.purchase_date, "");
  assert.equal(sparse.purchase_price, "");
  assert.equal(sparse.residual_value, "0");
  assert.equal(sparse.useful_life_months, "");
  assert.equal(sparse.depreciation_start_date, "");
  assert.equal(sparse.warranty_expiration, "2027-01-15");
  assert.equal(sparse.description, "Catatan");
});

test("create/update payloads match AssetCreateRequest and AssetUpdateRequest", () => {
  const create = toCreateAssetRequest(formValues());
  assert.equal(create.home_office_id, OFFICE_ID);
  assert.equal(create.category_id, CATEGORY_ID);
  assert.equal(create.asset_code, null);
  assert.equal(create.asset_name, "Laptop Operasional");
  assert.equal(create.purchase_date, "2026-01-15");
  assert.equal(create.purchase_price, "15000000");
  assert.equal(create.residual_value, "0");
  assert.equal(create.useful_life_months, 48);
  assert.equal(create.depreciation_start_date, null);
  assert.equal(create.warranty_expiration, null);
  assert.equal(create.description, null);
  assert.equal(create.condition, "good");
  assert.equal(create.operational_status, "available");

  const coded = toCreateAssetRequest(
    formValues({
      asset_code: " ast-jkt-0099 ",
      brand: "  Lenovo ",
      model: "   ",
      serial_number: "SN-1",
      description: "  Dipakai tim  ",
      depreciation_start_date: "2026-02-01",
      warranty_expiration: "2027-01-15",
    }),
  );
  assert.equal(coded.asset_code, "AST-JKT-0099");
  assert.equal(coded.brand, "Lenovo");
  assert.equal(coded.model, null);
  assert.equal(coded.serial_number, "SN-1");
  assert.equal(coded.description, "Dipakai tim");
  assert.equal(coded.depreciation_start_date, "2026-02-01");
  assert.equal(coded.warranty_expiration, "2027-01-15");

  const nonDepreciable = toCreateAssetRequest(
    formValues({ is_depreciable: false, purchase_price: "15000000" }),
  );
  assert.equal(nonDepreciable.is_depreciable, false);
  assert.equal(nonDepreciable.purchase_date, null);
  assert.equal(nonDepreciable.purchase_price, null);
  assert.equal(nonDepreciable.residual_value, "0");
  assert.equal(nonDepreciable.useful_life_months, null);
  assert.equal(nonDepreciable.depreciation_start_date, null);

  const update = toUpdateAssetRequest(formValues({ asset_code: "ast-jkt-0001" }));
  assert.equal("home_office_id" in update, false);
  assert.equal(update.category_id, CATEGORY_ID);
  assert.equal(update.asset_code, "AST-JKT-0001");
  assert.equal(update.residual_value, "0");
  assert.equal(update.useful_life_months, 48);

  // A deactivated category is preserved by omitting it from the PATCH body.
  const keepInactiveCategory = toUpdateAssetRequest(
    formValues({ asset_code: "AST-JKT-0001" }),
    { includeCategory: false },
  );
  assert.equal("category_id" in keepInactiveCategory, false);
  assert.equal(keepInactiveCategory.asset_code, "AST-JKT-0001");
});

test("photo limits and MIME validation mirror upload API constraints", () => {
  assert.equal(validatePickedPhoto({ fileSize: 0, mimeType: "image/jpeg" }, 0).ok, false);
  assert.equal(
    validatePickedPhoto({ fileSize: 1024, mimeType: "image/jpg" }, 0).ok,
    true,
  );
  assert.equal(
    validatePickedPhoto({ fileSize: ASSET_PHOTO_MAX_BYTES, mimeType: "image/png" }, 0).ok,
    true,
  );
  const tooLarge = validatePickedPhoto(
    { fileSize: ASSET_PHOTO_MAX_BYTES + 1, mimeType: "image/jpeg" },
    0,
  );
  assert.equal(tooLarge.ok, false);
  if (!tooLarge.ok) assert.equal(tooLarge.code, "ASSET_PHOTO_TOO_LARGE");

  const invalidType = validatePickedPhoto(
    { fileSize: 100, mimeType: "image/gif" },
    0,
  );
  assert.equal(invalidType.ok, false);
  if (!invalidType.ok) assert.equal(invalidType.code, "ASSET_PHOTO_INVALID_TYPE");

  const unknownSize = validatePickedPhoto({ mimeType: "image/jpeg" }, 0);
  assert.equal(unknownSize.ok, false);
  if (!unknownSize.ok) assert.equal(unknownSize.code, "ASSET_PHOTO_SIZE_UNKNOWN");

  const limit = validatePickedPhoto({ fileSize: 100, mimeType: "image/jpeg" }, 5);
  assert.equal(limit.ok, false);
  if (!limit.ok) assert.equal(limit.code, "ASSET_PHOTO_LIMIT_REACHED");

  const byFilename = validatePickedPhoto(
    { fileSize: 100, fileName: "foto.webp", uri: "file:///tmp/photo.bin" },
    4,
  );
  assert.deepEqual(byFilename, {
    ok: true,
    mimeType: "image/webp",
    fileSize: 100,
  });
});

test("photo metadata helpers normalise MIME and file names", () => {
  assert.equal(normalizePhotoMimeType("image/pjpeg"), "image/jpeg");
  assert.equal(normalizePhotoMimeType("IMAGE/PNG; charset=binary"), "image/png");
  assert.equal(normalizePhotoMimeType(null, "foto.JPG"), "image/jpeg");
  assert.equal(normalizePhotoMimeType(null, "foto.webp"), "image/webp");
  assert.equal(normalizePhotoMimeType(null, "foto.gif"), null);

  assert.equal(photoFileName("image/jpeg", "foto.jpg", "file:///tmp/a"), "foto.jpg");
  assert.equal(photoFileName("image/png", "foto", "file:///tmp/a"), "foto.png");
  assert.equal(photoFileName("image/webp", null, "file:///tmp/abc.webp?x=1"), "abc.webp");
  assert.equal(photoFileName("image/jpeg", null, "blob:abc"), "asset-photo.jpg");
});

test("quota and Soft Lock errors map to banner content and field mapping", () => {
  const quota = assetWriteErrorBanner({
    code: "ASSET_QUOTA_EXCEEDED",
    message: "Kuota aset penuh.",
    details: { limit: 25, used: 25, upgrade_required: true },
  });
  assert.equal(quota?.title, "Kuota Aset Penuh");
  assert.match(quota?.message ?? "", /25\/25/);

  const softLock = assetWriteErrorBanner({
    code: "SUBSCRIPTION_SOFT_LOCKED",
    message: "Soft lock.",
  });
  assert.equal(softLock?.title, "Soft Lock Aktif");

  assert.equal(
    assetWriteErrorBanner({ code: "ASSET_NAME_REQUIRED", message: "Nama wajib." }),
    null,
  );

  assert.equal(assetErrorField("ASSET_CODE_TAKEN"), "asset_code");
  assert.equal(assetErrorField("ASSET_RESIDUAL_EXCEEDS_PURCHASE"), "residual_value");
  assert.equal(assetErrorField("OFFICE_INACTIVE"), "home_office_id");
  assert.equal(assetErrorField("STORAGE_UNAVAILABLE"), null);
});

test("photo rejection codes map to actionable copy", () => {
  assert.match(
    assetPhotoErrorText({
      code: "ASSET_PHOTO_LIMIT_REACHED",
      message: "Batas foto tercapai.",
    }) ?? "",
    /5 foto/,
  );
  assert.match(
    assetPhotoErrorText({
      code: "ASSET_PHOTO_TOO_LARGE",
      message: "Terlalu besar.",
    }) ?? "",
    /5 MB/,
  );
  assert.match(
    assetPhotoErrorText({
      code: "ASSET_PHOTO_INVALID_TYPE",
      message: "Tipe tidak didukung.",
    }) ?? "",
    /JPEG, PNG, atau WebP/,
  );
  assert.equal(
    assetPhotoErrorText({ code: "ASSET_PHOTO_EMPTY", message: "Kosong." }),
    "File foto kosong. Pilih foto lain.",
  );
  assert.equal(
    assetPhotoErrorText({ code: "STORAGE_UNAVAILABLE", message: "Gagal." }),
    null,
  );
});
