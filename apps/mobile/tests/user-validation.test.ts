import assert from "node:assert/strict";
import { test } from "node:test";

import {
  acceptInvitationSchema,
  createInviteMemberSchema,
} from "../src/lib/validation/users.ts";

const OFFICE_ID = "3d4f0f2a-6f4f-4a9f-9e5b-0d3a1c2b4e5f";

function issuePaths(result: {
  success: boolean;
  error?: { issues: Array<{ path: Array<string | number>; message: string }> };
}): string[] {
  return (result.error?.issues ?? []).map((issue) => issue.path.join("."));
}

test("company owner can invite a company admin without an office", () => {
  const schema = createInviteMemberSchema("company_owner");
  const result = schema.safeParse({
    email: "admin@example.com",
    role: "company_admin",
    office_id: null,
  });

  assert.equal(result.success, true);
});

test("office admin can only invite inventory managers", () => {
  const schema = createInviteMemberSchema("office_admin");

  assert.equal(
    schema.safeParse({
      email: "manager@example.com",
      role: "inventory_manager",
      office_id: OFFICE_ID,
    }).success,
    true,
  );

  const denied = schema.safeParse({
    email: "manager@example.com",
    role: "company_admin",
    office_id: OFFICE_ID,
  });
  assert.equal(denied.success, false);
  assert.deepEqual(issuePaths(denied), ["role"]);
});

test("office-scoped roles require an office and reject missing ids", () => {
  const schema = createInviteMemberSchema("company_owner");

  const missing = schema.safeParse({
    email: "manager@example.com",
    role: "inventory_manager",
    office_id: null,
  });
  assert.equal(missing.success, false);
  assert.deepEqual(issuePaths(missing), ["office_id"]);

  const invalid = schema.safeParse({
    email: "manager@example.com",
    role: "inventory_manager",
    office_id: "not-a-uuid",
  });
  assert.equal(invalid.success, false);
  assert.deepEqual(issuePaths(invalid), ["office_id"]);
});

test("company-level roles must not carry an office", () => {
  const schema = createInviteMemberSchema("company_owner");
  const result = schema.safeParse({
    email: "admin@example.com",
    role: "office_admin",
    office_id: OFFICE_ID,
  });

  // office_admin is office-scoped, so a valid office is accepted.
  assert.equal(result.success, true);

  const companyRoleWithOffice = schema.safeParse({
    email: "admin@example.com",
    role: "company_admin",
    office_id: OFFICE_ID,
  });
  assert.equal(companyRoleWithOffice.success, false);
  assert.deepEqual(issuePaths(companyRoleWithOffice), ["office_id"]);
});

test("invitation acceptance validates the password confirmation", () => {
  const base = {
    token: "invite-token",
    name: "Anggota Baru",
    password: "Rahasia123",
  };

  assert.equal(
    acceptInvitationSchema.safeParse({ ...base, confirm_password: "Rahasia123" }).success,
    true,
  );

  const mismatch = acceptInvitationSchema.safeParse({
    ...base,
    confirm_password: "Rahasia124",
  });
  assert.equal(mismatch.success, false);
  assert.deepEqual(issuePaths(mismatch), ["confirm_password"]);

  const weak = acceptInvitationSchema.safeParse({
    ...base,
    password: "hanya-huruf",
    confirm_password: "hanya-huruf",
  });
  assert.equal(weak.success, false);
  assert.deepEqual(issuePaths(weak), ["password"]);
});

test("acceptance rejects blank tokens and names", () => {
  const result = acceptInvitationSchema.safeParse({
    token: "   ",
    name: "  ",
    password: "Rahasia123",
    confirm_password: "Rahasia123",
  });

  assert.equal(result.success, false);
  assert.deepEqual(issuePaths(result), ["token", "name"]);
});
