import assert from "node:assert/strict";
import { test } from "node:test";

import { ROLES } from "../src/lib/session.ts";
import {
  canManageMember,
  canManageUsers,
  defaultInviteRole,
  describeQuota,
  isOfficeScopedRole,
  MANAGEABLE_ROLES,
  manageableRoles,
  readQuotaDetails,
  roleLabel,
  ROLE_ORDER,
} from "../src/lib/user-management.ts";
import { palette, roleBadge } from "../src/theme/tokens.ts";

test("role badges cover every RBAC role once", () => {
  assert.deepEqual(Object.keys(roleBadge).sort(), [...ROLES].sort());

  for (const role of ROLES) {
    assert.equal(roleBadge[role].label.length > 0, true, role);
    assert.equal(roleLabel(role), roleBadge[role].label);
  }
});

test("role badge colors follow the style guide mapping", () => {
  assert.equal(roleBadge.super_admin.color, palette.purple);
  assert.equal(roleBadge.company_owner.color, palette.primary);
  assert.equal(roleBadge.company_admin.color, palette.info);
  assert.equal(roleBadge.office_admin.color, palette.success);
  assert.equal(roleBadge.inventory_manager.color, palette.neutral);

  // Distinguishable background tints, not just distinct labels.
  const backgrounds = new Set(ROLES.map((role) => roleBadge[role].bg));
  assert.equal(backgrounds.size, ROLES.length);
});

test("the management matrix matches the backend anti-escalation rules", () => {
  assert.deepEqual(MANAGEABLE_ROLES.company_owner, [
    "company_admin",
    "office_admin",
    "inventory_manager",
  ]);
  assert.deepEqual(MANAGEABLE_ROLES.company_admin, [
    "office_admin",
    "inventory_manager",
  ]);
  assert.deepEqual(MANAGEABLE_ROLES.office_admin, ["inventory_manager"]);
  assert.deepEqual(MANAGEABLE_ROLES.inventory_manager, []);
  assert.deepEqual(MANAGEABLE_ROLES.super_admin, []);

  assert.equal(canManageUsers("company_owner"), true);
  assert.equal(canManageUsers("company_admin"), true);
  assert.equal(canManageUsers("office_admin"), true);
  assert.equal(canManageUsers("inventory_manager"), false);
  assert.equal(canManageUsers("super_admin"), false);
});

test("an actor cannot grant its own level or above", () => {
  for (const actor of ROLES) {
    for (const target of ROLES) {
      const allowed = manageableRoles(actor).includes(target);
      assert.equal(canManageMember(actor, target), allowed, `${actor} -> ${target}`);
    }
    assert.equal(manageableRoles(actor).includes(actor), false, actor);
  }
});

test("office-scoped roles require an office", () => {
  assert.equal(isOfficeScopedRole("office_admin"), true);
  assert.equal(isOfficeScopedRole("inventory_manager"), true);
  assert.equal(isOfficeScopedRole("company_owner"), false);
  assert.equal(isOfficeScopedRole("company_admin"), false);
  assert.equal(isOfficeScopedRole("super_admin"), false);
});

test("the invite form defaults to the least-privileged role", () => {
  assert.equal(defaultInviteRole("company_owner"), "inventory_manager");
  assert.equal(defaultInviteRole("company_admin"), "inventory_manager");
  assert.equal(defaultInviteRole("office_admin"), "inventory_manager");
  assert.equal(defaultInviteRole("inventory_manager"), null);
  assert.equal(defaultInviteRole("super_admin"), null);
});

test("role ordering puts highest authority first", () => {
  assert.deepEqual(ROLE_ORDER, [
    "super_admin",
    "company_owner",
    "company_admin",
    "office_admin",
    "inventory_manager",
  ]);
});

test("quota details parse the USER_QUOTA_EXCEEDED payload", () => {
  const details = readQuotaDetails({
    limit: 5,
    used: 5,
    active_users: 3,
    pending_invitations: 2,
  });

  assert.deepEqual(details, {
    limit: 5,
    used: 5,
    activeUsers: 3,
    pendingInvitations: 2,
  });
  assert.equal(
    describeQuota(details!),
    "5 dari 5 kursi terpakai (3 aktif, 2 undangan tertunda).",
  );
});

test("quota parsing rejects malformed or incomplete details", () => {
  assert.equal(readQuotaDetails(null), null);
  assert.equal(readQuotaDetails("5/5"), null);
  assert.equal(readQuotaDetails({ limit: 5 }), null);
  assert.equal(readQuotaDetails({ limit: "5", used: 5 }), null);
  assert.equal(readQuotaDetails({ limit: 5, used: -1 }), null);
  assert.equal(readQuotaDetails({ limit: 5, used: 1.5 }), null);

  assert.deepEqual(readQuotaDetails({ limit: 3, used: 1 }), {
    limit: 3,
    used: 1,
    activeUsers: 0,
    pendingInvitations: 0,
  });
});
