import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createAssetFormSchema,
  createEditAssetFormSchema,
  type AssetFormValues,
} from "../src/lib/validation/asset.ts";

const OFFICE_ID = "3d4f0f2a-6f4f-4a9f-9e5b-0d3a1c2b4e5f";
const CATEGORY_ID = "0f2f67d8-5d58-4a0d-9a22-1b7f9a5c3e41";

function validCreate(overrides: Record<string, unknown> = {}) {
  return {
    home_office_id: OFFICE_ID,
    category_id: CATEGORY_ID,
    asset_code: "",
    asset_name: "Laptop Operasional",
    brand: "",
    model: "",
    serial_number: "",
    condition: "good",
    operational_status: "available",
    is_depreciable: true,
    purchase_date: "2026-01-15",
    purchase_price: "15000000",
    residual_value: "0",
    useful_life_months: "48",
    depreciation_start_date: "",
    warranty_expiration: "",
    description: "",
    ...overrides,
  };
}

type ParseResult = {
  success: boolean;
  error?: { issues: Array<{ path: Array<string | number>; message: string }> };
};

function issuePaths(result: ParseResult): string[] {
  return (result.error?.issues ?? []).map((issue) => issue.path.join("."));
}

function messagesAt(result: ParseResult, path: string): string[] {
  return (result.error?.issues ?? [])
    .filter((issue) => issue.path.join(".") === path)
    .map((issue) => issue.message);
}

test("create schema accepts a valid depreciable asset and trims text", () => {
  const schema = createAssetFormSchema("company_admin");
  const result = schema.safeParse(
    validCreate({
      asset_code: "  ast-jkt-0001  ",
      asset_name: "  Laptop Operasional  ",
      brand: "  Lenovo  ",
      description: "  Dipakai tim  ",
    }),
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.asset_code, "AST-JKT-0001");
    assert.equal(result.data.asset_name, "Laptop Operasional");
    assert.equal(result.data.brand, "Lenovo");
    assert.equal(result.data.description, "Dipakai tim");
  }
});

test("create schema requires office, category, and asset name", () => {
  const schema = createAssetFormSchema();
  const result = schema.safeParse(
    validCreate({ home_office_id: "", category_id: " ", asset_name: "  " }),
  );
  assert.equal(result.success, false);
  assert.deepEqual(new Set(issuePaths(result)), new Set(["home_office_id", "category_id", "asset_name"]));

  const invalidIds = schema.safeParse(
    validCreate({ home_office_id: "office-1", category_id: "category-1" }),
  );
  assert.equal(invalidIds.success, false);
  assert.deepEqual(new Set(issuePaths(invalidIds)), new Set(["home_office_id", "category_id"]));
});

test("create schema validates optional text lengths and date formats", () => {
  const schema = createAssetFormSchema();
  const tooLong = schema.safeParse(
    validCreate({
      asset_code: "A".repeat(51),
      asset_name: "N".repeat(151),
      brand: "B".repeat(101),
      model: "M".repeat(101),
      serial_number: "S".repeat(101),
    }),
  );
  assert.equal(tooLong.success, false);
  assert.deepEqual(
    new Set(issuePaths(tooLong)),
    new Set(["asset_code", "asset_name", "brand", "model", "serial_number"]),
  );

  const badDates = schema.safeParse(
    validCreate({
      purchase_date: "2026-02-30",
      depreciation_start_date: "15-01-2026",
      warranty_expiration: "2026-13-01",
    }),
  );
  assert.equal(badDates.success, false);
  assert.deepEqual(
    new Set(issuePaths(badDates)),
    new Set(["purchase_date", "depreciation_start_date", "warranty_expiration"]),
  );
});

test("depreciation fields are required only when is_depreciable is true", () => {
  const schema = createAssetFormSchema();
  const missing = schema.safeParse(
    validCreate({
      purchase_date: "",
      purchase_price: "",
      useful_life_months: "",
    }),
  );
  assert.equal(missing.success, false);
  assert.deepEqual(
    new Set(issuePaths(missing)),
    new Set(["purchase_date", "purchase_price", "useful_life_months"]),
  );

  const nonDepreciable = schema.safeParse(
    validCreate({
      is_depreciable: false,
      purchase_date: "",
      purchase_price: "",
      useful_life_months: "",
      residual_value: "",
    }),
  );
  assert.equal(nonDepreciable.success, true);
});

test("money fields require digits and residual cannot exceed purchase price", () => {
  const schema = createAssetFormSchema();
  const nonDigits = schema.safeParse(
    validCreate({
      purchase_price: "Rp15.000.000",
      residual_value: "-1",
      useful_life_months: "4.8",
    }),
  );
  assert.equal(nonDigits.success, false);
  assert.deepEqual(
    new Set(issuePaths(nonDigits)),
    new Set(["purchase_price", "residual_value", "useful_life_months"]),
  );

  const zeroMonths = schema.safeParse(validCreate({ useful_life_months: "0" }));
  assert.equal(zeroMonths.success, false);
  assert.deepEqual(issuePaths(zeroMonths), ["useful_life_months"]);

  const huge = schema.safeParse(
    validCreate({
      purchase_price: "9".repeat(14),
      residual_value: "9".repeat(14),
    }),
  );
  assert.equal(huge.success, false);
  assert.deepEqual(
    new Set(issuePaths(huge)),
    new Set(["purchase_price", "residual_value"]),
  );

  const exceeds = schema.safeParse(
    validCreate({ purchase_price: "1000", residual_value: "1001" }),
  );
  assert.equal(exceeds.success, false);
  assert.deepEqual(issuePaths(exceeds), ["residual_value"]);
  assert.match(
    messagesAt(exceeds, "residual_value").join(" "),
    /tidak boleh melebihi/,
  );

  assert.equal(
    schema.safeParse(validCreate({ purchase_price: "1000", residual_value: "1000" }))
      .success,
    true,
  );
  assert.equal(
    schema.safeParse(
      validCreate({
        purchase_price: "0",
        residual_value: "0",
        useful_life_months: "1",
      }),
    ).success,
    true,
  );
});

test("condition/status matrix and terminal role rules run in validation", () => {
  const schema = createAssetFormSchema("office_admin");
  const damagedAvailable = schema.safeParse(
    validCreate({ condition: "damaged", operational_status: "available" }),
  );
  assert.equal(damagedAvailable.success, false);
  assert.deepEqual(issuePaths(damagedAvailable), ["operational_status"]);

  const repairBorrowed = schema.safeParse(
    validCreate({ condition: "under_repair", operational_status: "borrowed" }),
  );
  assert.equal(repairBorrowed.success, false);
  assert.deepEqual(issuePaths(repairBorrowed), ["operational_status"]);

  assert.equal(
    schema.safeParse(
      validCreate({ condition: "damaged", operational_status: "under_maintenance" }),
    ).success,
    true,
  );
  assert.equal(
    schema.safeParse(
      validCreate({ condition: "under_repair", operational_status: "under_maintenance" }),
    ).success,
    true,
  );

  const inventory = createAssetFormSchema("inventory_manager");
  assert.equal(
    inventory.safeParse(validCreate({ operational_status: "retired" })).success,
    false,
  );
  assert.equal(
    inventory.safeParse(validCreate({ operational_status: "lost" })).success,
    false,
  );
  assert.equal(
    schema.safeParse(validCreate({ operational_status: "retired" })).success,
    true,
  );
});

function editContext(overrides: {
  role?: "inventory_manager" | "office_admin" | "company_admin";
  condition?: "good" | "damaged" | "under_repair";
  status?: "available" | "borrowed" | "under_maintenance" | "retired" | "lost";
} = {}) {
  return {
    actorRole: overrides.role ?? "office_admin" as const,
    currentCondition: overrides.condition ?? "good" as const,
    currentOperationalStatus: overrides.status ?? "available" as const,
  };
}

test("edit schema requires code and name and keeps create field rules", () => {
  const schema = createEditAssetFormSchema(editContext());
  const result = schema.safeParse(validCreate({ asset_code: "", asset_name: " " }));
  assert.equal(result.success, false);
  assert.deepEqual(
    new Set(issuePaths(result)),
    new Set(["asset_code", "asset_name"]),
  );

  assert.equal(
    schema.safeParse(validCreate({ asset_code: "AST-JKT-0001" })).success,
    true,
  );
});

test("edit schema locks borrowed assets out of manual available return", () => {
  const context = editContext({ status: "borrowed", role: "company_admin" });
  const schema = createEditAssetFormSchema(context);

  const blocked = schema.safeParse(
    validCreate({
      asset_code: "AST-JKT-0001",
      operational_status: "available",
    }),
  );
  assert.equal(blocked.success, false);
  assert.deepEqual(issuePaths(blocked), ["operational_status"]);
  assert.match(messagesAt(blocked, "operational_status").join(" "), /pengembalian/);

  assert.equal(
    schema.safeParse(
      validCreate({
        asset_code: "AST-JKT-0001",
        operational_status: "borrowed",
        condition: "damaged",
      }),
    ).success,
    true,
  );
});

test("inventory_manager cannot change condition/status of terminal assets", () => {
  const context = editContext({ role: "inventory_manager", status: "retired" });
  const schema = createEditAssetFormSchema(context);

  const unchanged = schema.safeParse(
    validCreate({
      asset_code: "AST-JKT-0001",
      asset_name: "Laptop Lama",
      condition: "good",
      operational_status: "retired",
    }),
  );
  assert.equal(unchanged.success, true);

  const statusChange = schema.safeParse(
    validCreate({
      asset_code: "AST-JKT-0001",
      operational_status: "lost",
    }),
  );
  assert.equal(statusChange.success, false);
  assert.ok(issuePaths(statusChange).includes("operational_status"));

  const conditionChange = schema.safeParse(
    validCreate({
      asset_code: "AST-JKT-0001",
      condition: "damaged",
      operational_status: "retired",
    }),
  );
  assert.equal(conditionChange.success, false);
  assert.ok(issuePaths(conditionChange).includes("condition"));

  const settingTerminal = schema.safeParse(
    validCreate({
      asset_code: "AST-JKT-0001",
      operational_status: "lost",
    }),
  );
  assert.equal(settingTerminal.success, false);

  const adminContext = editContext({ role: "office_admin", status: "retired" });
  const adminSchema = createEditAssetFormSchema(adminContext);
  assert.equal(
    adminSchema.safeParse(
      validCreate({
        asset_code: "AST-JKT-0001",
        condition: "good",
        operational_status: "available",
      }),
    ).success,
    true,
  );
});

test("inventory_manager cannot set a terminal status from an active asset", () => {
  const schema = createEditAssetFormSchema(editContext({ role: "inventory_manager" }));
  const result = schema.safeParse(
    validCreate({
      asset_code: "AST-JKT-0001",
      operational_status: "retired",
    }),
  );
  assert.equal(result.success, false);
  assert.ok(issuePaths(result).includes("operational_status"));
});

test("schema output type matches AssetFormValues", () => {
  const schema = createAssetFormSchema();
  const parsed = schema.safeParse(validCreate());
  assert.equal(parsed.success, true);
  if (parsed.success) {
    const values: AssetFormValues = parsed.data;
    assert.equal(values.asset_name, "Laptop Operasional");
  }
});
