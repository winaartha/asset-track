import assert from "node:assert/strict";
import { test } from "node:test";

import { assetCategorySchema, companyProfileSchema } from "../src/lib/validation/company.ts";

test("company profile requires a non-empty name and enforces API field lengths", () => {
  const valid = {
    name: "PT AssetTrack",
    phone: "021-555-0101",
    address: "Jakarta",
  };
  assert.equal(companyProfileSchema.safeParse(valid).success, true);
  assert.equal(
    companyProfileSchema.safeParse({ ...valid, name: "  " }).success,
    false,
  );
  assert.equal(
    companyProfileSchema.safeParse({ ...valid, name: "A".repeat(161) }).success,
    false,
  );
  assert.equal(
    companyProfileSchema.safeParse({ ...valid, phone: "1".repeat(33) }).success,
    false,
  );
});

test("asset category requires a name and limits name and description lengths", () => {
  const valid = { name: "Furnitur", description: "Meja dan kursi" };
  assert.equal(assetCategorySchema.safeParse(valid).success, true);
  assert.equal(assetCategorySchema.safeParse({ ...valid, name: " " }).success, false);
  assert.equal(
    assetCategorySchema.safeParse({ ...valid, name: "A".repeat(121) }).success,
    false,
  );
  assert.equal(
    assetCategorySchema.safeParse({ ...valid, description: "A".repeat(1001) }).success,
    false,
  );
});
