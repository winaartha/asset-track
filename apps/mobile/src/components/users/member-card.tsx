import { StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import type { UserSummary } from "@/lib/api";
import {
  fontFamilies,
  fontSizes,
  radii,
  spacing,
  typography,
} from "@/theme/tokens";
import { Button } from "@/components/ui";

import { RoleBadge } from "./role-badge";

type Props = {
  member: UserSummary;
  isSelf?: boolean;
  canChangeRole?: boolean;
  canToggleStatus?: boolean;
  busy?: boolean;
  onChangeRole: (member: UserSummary) => void;
  onToggleStatus: (member: UserSummary) => void;
};

function formatLastLogin(value: string | null): string {
  if (!value) return "Belum pernah masuk";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `Terakhir masuk ${date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })}`;
}

/** One member row: identity, role badge, office, status and management actions. */
export function MemberCard({
  member,
  isSelf = false,
  canChangeRole = false,
  canToggleStatus = false,
  busy = false,
  onChangeRole,
  onToggleStatus,
}: Props) {
  const { colors } = useTheme();
  const status = member.is_active
    ? {
        label: "Aktif",
        color: colors.success,
        bg: colors.successBg,
        border: colors.successBorder,
      }
    : {
        label: "Nonaktif",
        color: colors.neutral,
        bg: colors.neutralBg,
        border: colors.neutralBorder,
      };

  const hasActions = !isSelf && (canChangeRole || canToggleStatus);

  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={styles.header}>
        <View style={styles.identity}>
          <Text style={[typography.h3, { color: colors.textPrimary }]} numberOfLines={1}>
            {member.name}
            {isSelf ? " (Anda)" : ""}
          </Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]} numberOfLines={1}>
            {member.email}
          </Text>
        </View>
        <RoleBadge role={member.role} />
      </View>

      <View style={styles.meta}>
        <View
          style={[
            styles.status,
            { backgroundColor: status.bg, borderColor: status.border },
          ]}
        >
          <Text style={[styles.statusLabel, { color: status.color }]}>{status.label}</Text>
        </View>
        <Text style={[typography.bodySm, styles.metaText, { color: colors.textMuted }]}>
          {member.office_name ?? "Level perusahaan"}
        </Text>
      </View>

      <Text style={[typography.caption, { color: colors.textMuted }]}>
        {formatLastLogin(member.last_login_at)}
      </Text>

      {hasActions ? (
        <View style={[styles.actions, { borderTopColor: colors.border }]}>
          {canChangeRole ? (
            <Button
              label="Ubah Role"
              size="sm"
              variant="outline"
              onPress={() => onChangeRole(member)}
              disabled={busy}
              accessibilityHint={`Ubah role ${member.name}`}
            />
          ) : null}
          {canToggleStatus ? (
            <Button
              label={member.is_active ? "Nonaktifkan" : "Aktifkan"}
              size="sm"
              variant="outline"
              onPress={() => onToggleStatus(member)}
              disabled={busy}
              accessibilityHint={
                member.is_active
                  ? `Nonaktifkan ${member.name}`
                  : `Aktifkan kembali ${member.name}`
              }
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.lg,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  identity: {
    flex: 1,
    gap: 2,
  },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  metaText: {
    flexShrink: 1,
  },
  status: {
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  statusLabel: {
    fontSize: fontSizes.xs,
    lineHeight: 15,
    fontWeight: "700",
    fontFamily: fontFamilies.bodyBold,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
  },
});
