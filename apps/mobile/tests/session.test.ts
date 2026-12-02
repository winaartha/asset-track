import assert from "node:assert/strict";
import { test } from "node:test";

import {
  isRole,
  isSuperAdmin,
  isTenantUser,
  parseSession,
  type Session,
} from "../src/lib/session.ts";

const session: Session = {
  user: { id: "user-1", email: "owner@example.com", name: "Owner" },
  role: "company_owner",
  companyId: "company-1",
  officeId: null,
};

test("parseSession round-trips a valid session", () => {
  assert.deepEqual(parseSession(JSON.stringify(session)), session);
});

test("parseSession returns null for unusable values", () => {
  assert.equal(parseSession(null), null);
  assert.equal(parseSession(""), null);
  assert.equal(parseSession("not-json"), null);
  assert.equal(parseSession(JSON.stringify({ ...session, role: "hacker" })), null);
  assert.equal(parseSession(JSON.stringify({ ...session, user: {} })), null);
  assert.equal(parseSession(JSON.stringify({ ...session, companyId: 7 })), null);
});

test("parseSession normalises missing optional ids", () => {
  const parsed = parseSession(
    JSON.stringify({ user: { id: "u" }, role: "super_admin", companyId: null }),
  );
  assert.deepEqual(parsed, {
    user: { id: "u", email: undefined, name: undefined },
    role: "super_admin",
    companyId: null,
    officeId: null,
  });
});

test("role helpers", () => {
  assert.equal(isRole("office_admin"), true);
  assert.equal(isRole("admin"), false);
  assert.equal(isSuperAdmin({ ...session, role: "super_admin" }), true);
  assert.equal(isSuperAdmin(session), false);
  assert.equal(isSuperAdmin(null), false);
  assert.equal(isTenantUser(session), true);
  assert.equal(isTenantUser({ ...session, role: "super_admin" }), false);
  assert.equal(isTenantUser(null), false);
});
