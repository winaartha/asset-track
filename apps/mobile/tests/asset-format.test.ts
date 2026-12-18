import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ASSET_CONDITION_KEYS,
  ASSET_STATUS_KEYS,
  assetListQuery,
  assetLockFromSubscription,
  assetMetaLine,
  bookValueLabel,
  conditionBadge,
  countActiveAssetFilters,
  EMPTY_ASSET_FILTERS,
  hasActiveAssetFilters,
  operationalStatusBadge,
  ownershipParts,
  ownershipSummary,
  type AssetFilters,
  type AssetLockSourceLike,
} from "../src/lib/asset-format.ts";
import { assetConditionBadge, assetStatusBadge } from "../src/theme/tokens.ts";

function filters(overrides: Partial<AssetFilters> = {}): AssetFilters {
  return { ...EMPTY_ASSET_FILTERS, ...overrides };
}

function lockSource(
  overrides: Partial<AssetLockSourceLike> = {},
): AssetLockSourceLike {
  return {
    soft_locked: false,
    plan: { name: "Free" },
    usage: [
      {
        resource: "assets",
        used: 4,
        limit: 25,
        remaining: 21,
        unlimited: false,
        exceeded: false,
      },
    ],
    ...overrides,
  };
}

test("condition and status badges cover every documented key", () => {
  assert.deepEqual(
    [...ASSET_CONDITION_KEYS],
    Object.keys(assetConditionBadge),
  );
  assert.deepEqual([...ASSET_STATUS_KEYS], Object.keys(assetStatusBadge));

  assert.equal(conditionBadge("good").label, "Good");
  assert.equal(conditionBadge("damaged").label, "Damaged");
  assert.equal(conditionBadge("under_repair").label, "Under Repair");
  assert.equal(operationalStatusBadge("available").label, "Available");
  assert.equal(operationalStatusBadge("borrowed").label, "Borrowed");
  assert.equal(operationalStatusBadge("under_maintenance").label, "Under Maintenance");
  assert.equal(operationalStatusBadge("retired").label, "Retired");
  assert.equal(operationalStatusBadge("lost").label, "Lost");

  // Unknown values degrade to the raw key or a placeholder, never crash.
  assert.equal(conditionBadge("broken").label, "broken");
  assert.equal(conditionBadge("").label, "—");
  assert.equal(operationalStatusBadge("unknown").label, "unknown");
});

test("meta line joins code and category in JetBrains Mono copy", () => {
  assert.equal(
    assetMetaLine({ asset_code: "AST-BALI-0012", category_name: "Elektronik & IT" }),
    "AST-BALI-0012 • Elektronik & IT",
  );
  assert.equal(
    assetMetaLine({ asset_code: " AST-001 ", category_name: "  Furnitur  " }),
    "AST-001 • Furnitur",
  );
  assert.equal(assetMetaLine({ asset_code: "AST-001", category_name: " " }), "AST-001");
  assert.equal(assetMetaLine({ asset_code: "", category_name: "Furnitur" }), "Furnitur");
  assert.equal(assetMetaLine({ asset_code: "", category_name: "" }), "—");
});

test("ownership line separates home office from current location", () => {
  const asset = {
    home_office_name: "Bali Office",
    current_office_name: "Jakarta Office",
  };
  assert.deepEqual(ownershipParts(asset), {
    homeOffice: "Bali Office",
    currentOffice: "Jakarta Office",
  });
  assert.equal(
    ownershipSummary(asset),
    "Milik: Bali Office → Lokasi saat ini: Jakarta Office",
  );
  assert.equal(
    ownershipSummary({ home_office_name: " ", current_office_name: "" }),
    "Milik: — → Lokasi saat ini: —",
  );
});

test("book value uses current value, purchase fallback, and em dash", () => {
  assert.equal(
    bookValueLabel({
      current_book_value: "13619934.00",
      purchase_price: "15000000.00",
      is_depreciable: true,
    }),
    "Rp13.619.934",
  );
  assert.equal(
    bookValueLabel({
      current_book_value: null,
      purchase_price: "1500000.00",
      is_depreciable: false,
    }),
    "Rp1.500.000",
  );
  assert.equal(
    bookValueLabel({
      current_book_value: null,
      purchase_price: "1500000.00",
      is_depreciable: true,
    }),
    "—",
  );
  assert.equal(
    bookValueLabel({
      current_book_value: null,
      purchase_price: null,
      is_depreciable: false,
    }),
    "—",
  );
  assert.equal(
    bookValueLabel({
      current_book_value: "  ",
      purchase_price: "750000",
      is_depreciable: false,
    }),
    "Rp750.000",
  );
});

test("filter detection trims search and counts every active dimension", () => {
  assert.equal(hasActiveAssetFilters(EMPTY_ASSET_FILTERS), false);
  assert.equal(hasActiveAssetFilters(filters({ search: "   " })), false);
  assert.equal(countActiveAssetFilters(filters({ search: " laptop " })), 1);
  assert.equal(
    countActiveAssetFilters(
      filters({
        search: "laptop",
        homeOfficeId: "office-1",
        categoryId: "category-1",
        condition: "good",
        status: "available",
      }),
    ),
    5,
  );
});

test("asset list query maps only active filters and trims search", () => {
  assert.deepEqual(assetListQuery(EMPTY_ASSET_FILTERS, 20, 20), {
    limit: 20,
    offset: 20,
  });
  assert.deepEqual(assetListQuery(filters({ search: "  " }), 0, 20), {
    limit: 20,
    offset: 0,
  });
  assert.deepEqual(
    assetListQuery(
      filters({
        search: "  macbook ",
        homeOfficeId: "office-bali",
        categoryId: "category-it",
        condition: "damaged",
        status: "under_maintenance",
      }),
      40,
      20,
    ),
    {
      limit: 20,
      offset: 40,
      search: "macbook",
      home_office_id: "office-bali",
      category_id: "category-it",
      condition: "damaged",
      operational_status: "under_maintenance",
    },
  );
});

test("asset lock stays open while quota remains and unlocks on unlimited", () => {
  const open = assetLockFromSubscription(lockSource());
  assert.equal(open.locked, false);
  assert.equal(open.reason, null);
  assert.equal(open.used, 4);
  assert.equal(open.limit, 25);

  assert.equal(assetLockFromSubscription(null).locked, false);
  assert.equal(assetLockFromSubscription(undefined).locked, false);
  assert.equal(
    assetLockFromSubscription(
      lockSource({
        usage: [
          {
            resource: "assets",
            used: 900,
            limit: null,
            remaining: null,
            unlimited: true,
            exceeded: false,
          },
        ],
      }),
    ).locked,
    false,
  );
  assert.equal(
    assetLockFromSubscription(
      lockSource({
        usage: [
          {
            resource: "assets",
            used: 900,
            limit: null,
            remaining: null,
            unlimited: true,
            exceeded: true,
          },
        ],
      }),
    ).locked,
    false,
  );
});

test("asset lock activates at max_assets and surfaces plan usage", () => {
  for (const usage of [
    { used: 25, limit: 25, remaining: 0, exceeded: false },
    { used: 26, limit: 25, remaining: null, exceeded: true },
    { used: 25, limit: 25, remaining: null, exceeded: false },
  ]) {
    const lock = assetLockFromSubscription(
      lockSource({
        plan: { name: "Free" },
        usage: [
          {
            resource: "assets",
            unlimited: false,
            ...usage,
          },
        ],
      }),
    );
    assert.equal(lock.locked, true);
    assert.equal(lock.reason, "quota");
    assert.equal(lock.title, "Kuota Aset Penuh");
    assert.match(lock.message, /Free/);
    assert.match(lock.message, new RegExp(`${usage.used}/${usage.limit}`));
  }
});

test("soft lock takes precedence over quota and missing usage rows", () => {
  const lock = assetLockFromSubscription(
    lockSource({
      soft_locked: true,
      usage: [
        {
          resource: "offices",
          used: 1,
          limit: 1,
          remaining: 0,
          unlimited: false,
          exceeded: false,
        },
      ],
    }),
  );
  assert.equal(lock.locked, true);
  assert.equal(lock.reason, "soft_locked");
  assert.equal(lock.title, "Soft Lock Aktif");
  assert.match(lock.message, /data lama tetap dapat dibaca/);
  assert.equal(lock.used, null);
});
