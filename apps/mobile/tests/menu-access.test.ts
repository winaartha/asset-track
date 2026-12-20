import assert from "node:assert/strict";
import { test } from "node:test";

import {
  canManageCompany,
  canManageOffices,
  canManageSubscription,
  canViewDepreciation,
  canViewNotifications,
  canViewReports,
} from "../src/lib/menu-access.ts";
import { ROLES } from "../src/lib/session.ts";

test("company management is limited to owner and company admin", () => {
  for (const role of ROLES) {
    assert.equal(
      canManageCompany(role),
      role === "company_owner" || role === "company_admin",
      role,
    );
  }
});

test("office management includes office admins", () => {
  assert.equal(canManageOffices("company_owner"), true);
  assert.equal(canManageOffices("company_admin"), true);
  assert.equal(canManageOffices("office_admin"), true);
  assert.equal(canManageOffices("inventory_manager"), false);
  assert.equal(canManageOffices("super_admin"), false);
});

test("reports stay with management roles", () => {
  assert.equal(canViewReports("company_owner"), true);
  assert.equal(canViewReports("company_admin"), true);
  assert.equal(canViewReports("office_admin"), true);
  assert.equal(canViewReports("inventory_manager"), false);
});

test("only company owners manage the subscription", () => {
  for (const role of ROLES) {
    assert.equal(canManageSubscription(role), role === "company_owner", role);
  }
});

test("notifications are available to every tenant role", () => {
  assert.equal(canViewNotifications("company_owner"), true);
  assert.equal(canViewNotifications("company_admin"), true);
  assert.equal(canViewNotifications("office_admin"), true);
  assert.equal(canViewNotifications("inventory_manager"), true);
  assert.equal(canViewNotifications("super_admin"), false);
});

test("depreciation overview matches the API viewer roles", () => {
  assert.equal(canViewDepreciation("company_owner"), true);
  assert.equal(canViewDepreciation("company_admin"), true);
  assert.equal(canViewDepreciation("office_admin"), true);
  assert.equal(canViewDepreciation("inventory_manager"), true);
  assert.equal(canViewDepreciation("super_admin"), false);
});
