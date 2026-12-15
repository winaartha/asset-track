import assert from "node:assert/strict";
import { test } from "node:test";

import { officeSchema } from "../src/lib/validation/office.ts";

test("office form validates fields and normalizes office codes", () => {
  const valid = {
    name: "Kantor Jakarta",
    code: "jkt-1",
    address: "Jl. Merdeka",
    city: "Jakarta",
  };
  const result = officeSchema.safeParse(valid);
  assert.equal(result.success, true);
  if (result.success) assert.equal(result.data.code, "JKT-1");

  assert.equal(officeSchema.safeParse({ ...valid, name: " " }).success, false);
  assert.equal(officeSchema.safeParse({ ...valid, code: "J" }).success, false);
  assert.equal(officeSchema.safeParse({ ...valid, code: "JKT 1" }).success, false);
  assert.equal(officeSchema.safeParse({ ...valid, address: "A".repeat(501) }).success, false);
  assert.equal(officeSchema.safeParse({ ...valid, city: "A".repeat(81) }).success, false);
});
