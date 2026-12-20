import assert from "node:assert/strict";
import { test } from "node:test";

import { sessionFromProfile } from "../src/lib/session.ts";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "../src/lib/validation/auth.ts";

const validRegistration = {
  name: "Budi Santoso",
  email: "owner@example.com",
  password: "Rahasia123",
  confirm_password: "Rahasia123",
  company_name: "PT Acme Indonesia",
  office_name: "Kantor Pusat",
  office_code: "MAIN",
};

test("login trims the email and rejects an invalid address", () => {
  const parsed = loginSchema.parse({ email: "  owner@example.com ", password: "secret" });
  assert.equal(parsed.email, "owner@example.com");

  const invalid = loginSchema.safeParse({ email: "not-an-email", password: "secret" });
  assert.equal(invalid.success, false);
  if (!invalid.success) {
    assert.equal(invalid.error.issues[0]?.message, "Format email tidak valid.");
  }
});

test("register accepts the documented payload", () => {
  const parsed = registerSchema.parse(validRegistration);
  assert.deepEqual(parsed, validRegistration);
});

test("register enforces the backend password policy", () => {
  const tooShort = registerSchema.safeParse({ ...validRegistration, password: "a1" });
  assert.equal(tooShort.success, false);

  const lettersOnly = registerSchema.safeParse({
    ...validRegistration,
    password: "onlyletters",
  });
  assert.equal(lettersOnly.success, false);
  if (!lettersOnly.success) {
    assert.ok(
      lettersOnly.error.issues.some((issue) => issue.message.includes("angka")),
      JSON.stringify(lettersOnly.error.issues),
    );
  }
});

test("register validates office code characters and length", () => {
  const invalidChars = registerSchema.safeParse({
    ...validRegistration,
    office_code: "JKT 01",
  });
  assert.equal(invalidChars.success, false);

  const tooShort = registerSchema.safeParse({ ...validRegistration, office_code: "J" });
  assert.equal(tooShort.success, false);
});

test("register requires a matching password confirmation", () => {
  const missing = registerSchema.safeParse({
    ...validRegistration,
    confirm_password: "",
  });
  assert.equal(missing.success, false);
  if (!missing.success) {
    assert.equal(missing.error.issues[0]?.path.join("."), "confirm_password");
    assert.match(missing.error.issues[0]?.message ?? "", /wajib diisi/i);
  }

  const mismatch = registerSchema.safeParse({
    ...validRegistration,
    confirm_password: "Rahasia124",
  });
  assert.equal(mismatch.success, false);
  if (!mismatch.success) {
    assert.equal(mismatch.error.issues[0]?.path.join("."), "confirm_password");
    assert.match(mismatch.error.issues[0]?.message ?? "", /tidak sama/i);
  }
});

test("reset password requires matching confirmation", () => {
  const mismatch = resetPasswordSchema.safeParse({
    token: "token",
    password: "Rahasia123",
    confirm_password: "Rahasia124",
  });
  assert.equal(mismatch.success, false);
  if (!mismatch.success) {
    assert.equal(
      mismatch.error.issues[0]?.path.join("."),
      "confirm_password",
    );
  }

  const valid = resetPasswordSchema.safeParse({
    token: "token",
    password: "Rahasia123",
    confirm_password: "Rahasia123",
  });
  assert.equal(valid.success, true);
});

test("forgot password and verify email require input", () => {
  assert.equal(forgotPasswordSchema.safeParse({ email: "" }).success, false);
  assert.equal(verifyEmailSchema.safeParse({ token: "   " }).success, false);
});

test("sessionFromProfile maps the API user to the app session", () => {
  const session = sessionFromProfile({
    id: "user-1",
    name: "Budi",
    email: "owner@example.com",
    role: "company_owner",
    company_id: "company-1",
    office_id: null,
  });

  assert.deepEqual(session, {
    user: { id: "user-1", name: "Budi", email: "owner@example.com" },
    role: "company_owner",
    companyId: "company-1",
    officeId: null,
  });
});
