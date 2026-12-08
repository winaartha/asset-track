import assert from "node:assert/strict";
import { test } from "node:test";

import { changePasswordSchema } from "../src/lib/validation/auth.ts";

function issuePaths(result: {
  success: boolean;
  error?: { issues: Array<{ path: Array<string | number>; message: string }> };
}): string[] {
  return (result.error?.issues ?? []).map((issue) => issue.path.join("."));
}

test("change password requires a current password and a strong new password", () => {
  const result = changePasswordSchema.safeParse({
    current_password: "Rahasia123",
    password: "KataSandiBaru456",
    confirm_password: "KataSandiBaru456",
  });

  assert.equal(result.success, true);
});

test("change password rejects a confirmation mismatch", () => {
  const result = changePasswordSchema.safeParse({
    current_password: "Rahasia123",
    password: "KataSandiBaru456",
    confirm_password: "KataSandiBaru457",
  });

  assert.equal(result.success, false);
  assert.deepEqual(issuePaths(result), ["confirm_password"]);
});

test("change password rejects reusing the current password", () => {
  const result = changePasswordSchema.safeParse({
    current_password: "Rahasia123",
    password: "Rahasia123",
    confirm_password: "Rahasia123",
  });

  assert.equal(result.success, false);
  assert.deepEqual(issuePaths(result), ["password"]);
});

test("change password applies the global password policy", () => {
  const result = changePasswordSchema.safeParse({
    current_password: "Rahasia123",
    password: "hurufsaja",
    confirm_password: "hurufsaja",
  });

  assert.equal(result.success, false);
  assert.deepEqual(issuePaths(result), ["password"]);
});
