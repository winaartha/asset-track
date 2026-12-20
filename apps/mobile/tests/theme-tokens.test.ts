import assert from "node:assert/strict";
import { test } from "node:test";

import {
  assetConditionBadge,
  assetStatusBadge,
  borrowingStatusBadge,
  darkColors,
  fontFamilies,
  lightColors,
  minTouchTarget,
  palette,
  radii,
  rbacRoleBadge,
  roleBadge,
  spacing,
  tabularNums,
  typography,
} from "../src/theme/tokens.ts";

/** WCAG relative luminance for a `#RRGGBB` value. */
function luminance(hex: string): number {
  const channels = [1, 3, 5]
    .map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(foreground: string, background: string): number {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test("light and dark expose the same color roles", () => {
  assert.deepEqual(Object.keys(lightColors).sort(), Object.keys(darkColors).sort());
});

test("mirrors the style guide primitives", () => {
  assert.equal(lightColors.primary, "#2563EB");
  assert.equal(lightColors.textPrimary, "#0F172A");
  assert.equal(darkColors.background, "#0B1120");
  assert.equal(darkColors.primary, "#3B82F6");
  assert.equal(spacing.md, 12);
  assert.equal(radii.full, 9999);
  assert.equal(typography.h1.fontSize, 22);
  assert.equal(typography.display.fontWeight, "800");
  assert.equal(minTouchTarget, 44);
});

test("dark mode overrides surfaces and every semantic status tone", () => {
  const roles = [
    "background",
    "surface",
    "surfaceAlt",
    "border",
    "borderStrong",
    "textPrimary",
    "successBg",
    "warningBg",
    "dangerBg",
    "infoBg",
    "neutralBg",
  ] as const;

  for (const role of roles) {
    assert.notEqual(darkColors[role], lightColors[role], role);
  }
});

test("no color role is empty", () => {
  for (const [role, value] of Object.entries({ ...lightColors, ...darkColors })) {
    assert.equal(typeof value, "string", role);
    assert.ok(value.length > 0, role);
  }
});

test("filled buttons meet WCAG AA in both themes", () => {
  for (const colors of [lightColors, darkColors]) {
    assert.ok(
      contrastRatio(colors.onPrimary, colors.primary) >= 4.5,
      `onPrimary/primary in ${colors.background}`,
    );
    assert.ok(
      contrastRatio(colors.onDanger, colors.danger) >= 4.5,
      `onDanger/danger in ${colors.background}`,
    );
    assert.ok(
      contrastRatio(colors.textPrimary, colors.background) >= 7,
      `textPrimary/background in ${colors.background}`,
    );
  }
});

test("asset condition badges cover the three condition states", () => {
  assert.deepEqual(Object.keys(assetConditionBadge).sort(), [
    "damaged",
    "good",
    "under_repair",
  ]);
  assert.equal(assetConditionBadge.good.color, palette.success);
  assert.equal(assetConditionBadge.damaged.bg, palette.dangerBg);
  assert.equal(assetConditionBadge.under_repair.label, "Under Repair");
});

test("operational status badges cover the five statuses", () => {
  assert.deepEqual(Object.keys(assetStatusBadge).sort(), [
    "available",
    "borrowed",
    "lost",
    "retired",
    "under_maintenance",
  ]);
  assert.equal(assetStatusBadge.available.color, palette.success);
  assert.equal(assetStatusBadge.borrowed.color, palette.info);
  assert.equal(assetStatusBadge.lost.bg, palette.dangerBg);
  assert.equal(assetStatusBadge.retired.color, palette.neutral);
});

test("RBAC badges and typography/font tokens are wired for the tab shell", () => {
  assert.deepEqual(Object.keys(roleBadge).sort(), [
    "company_admin",
    "company_owner",
    "inventory_manager",
    "office_admin",
    "super_admin",
  ]);
  assert.equal(rbacRoleBadge, roleBadge);
  assert.equal(roleBadge.super_admin.color, palette.purple);
  assert.equal(roleBadge.company_owner.color, palette.primary);
  assert.equal(roleBadge.company_admin.color, palette.info);
  assert.equal(roleBadge.office_admin.color, palette.success);
  assert.equal(roleBadge.inventory_manager.color, palette.neutral);

  assert.equal(typography.display.fontFamily, fontFamilies.displayExtra);
  assert.equal(typography.body.fontFamily, fontFamilies.body);
  assert.equal(typography.mono.fontFamily, fontFamilies.monoMedium);
  assert.deepEqual(tabularNums.fontVariant, ["tabular-nums"]);
});

test("borrowing status badges cover all workflow states with style guide tones", () => {
  assert.deepEqual(Object.keys(borrowingStatusBadge).sort(), [
    "approved",
    "borrowed",
    "cancelled",
    "completed",
    "expired",
    "overdue",
    "partially_returned",
    "pending_approval",
    "ready_for_handover",
    "rejected",
    "return_requested",
  ]);
  assert.equal(borrowingStatusBadge.pending_approval.color, palette.warning);
  assert.equal(borrowingStatusBadge.approved.color, palette.primary);
  assert.equal(borrowingStatusBadge.ready_for_handover.color, palette.info);
  assert.equal(borrowingStatusBadge.borrowed.color, palette.info);
  assert.equal(borrowingStatusBadge.partially_returned.color, palette.purple);
  assert.equal(borrowingStatusBadge.overdue.color, palette.danger);
  assert.equal(borrowingStatusBadge.completed.color, palette.success);
  assert.equal(borrowingStatusBadge.rejected.color, palette.neutral);
});
