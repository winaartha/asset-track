import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import type { NotificationResponse } from "@/lib/api";
import {
  formatNotificationTime,
  notificationTypeMeta,
  type NotificationTone,
} from "@/lib/notification-display";
import {
  fontFamilies,
  fontSizes,
  minTouchTarget,
  radii,
  spacing,
  typography,
  type ThemeColors,
} from "@/theme/tokens";

type Props = {
  notification: NotificationResponse;
  onPress: (notification: NotificationResponse) => void;
  onMarkRead: (notification: NotificationResponse) => void;
  markingRead?: boolean;
};

const LIGHT_WARNING_ICON_INK = "#B45309";

function resolveToneColors(
  tone: NotificationTone,
  colors: ThemeColors,
  isDark: boolean,
  unread: boolean,
): { background: string; foreground: string } {
  switch (tone) {
    case "primary":
      return {
        background: unread ? colors.surface : colors.primarySoft,
        foreground: colors.primary,
      };
    case "success":
      return { background: colors.successBg, foreground: colors.success };
    case "warning":
      return {
        background: colors.warningBg,
        foreground: isDark ? colors.warning : LIGHT_WARNING_ICON_INK,
      };
    case "danger":
      return { background: colors.dangerBg, foreground: colors.danger };
    case "info":
      return { background: colors.infoBg, foreground: colors.info };
    case "neutral":
      return {
        background: unread ? colors.surface : colors.neutralBg,
        foreground: colors.neutral,
      };
  }
}

/** Inbox row. Unread rows get a tinted surface plus a dot, so state is not color alone. */
export function NotificationCard({
  notification,
  onPress,
  onMarkRead,
  markingRead = false,
}: Props) {
  const { colors, isDark } = useTheme();
  const meta = notificationTypeMeta(notification.type);
  const unread = !notification.is_read;
  const toneColors = resolveToneColors(meta.tone, colors, isDark, unread);

  return (
    <Pressable
      onPress={() => onPress(notification)}
      accessibilityRole="button"
      accessibilityLabel={`${notification.title}. ${notification.body}. ${unread ? "Belum dibaca." : "Sudah dibaca."}`}
      accessibilityHint="Membuka item terkait notifikasi"
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: unread ? colors.primarySoft : colors.surface,
          borderColor: unread ? colors.primaryBorder : colors.border,
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.icon, { backgroundColor: toneColors.background }]}
      >
        <Ionicons
          name={meta.icon}
          size={20}
          color={toneColors.foreground}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      </View>

      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text
            numberOfLines={2}
            style={[styles.title, { color: colors.textPrimary }]}
          >
            {notification.title}
          </Text>
          {unread ? (
            <View
              accessibilityLabel="Belum dibaca"
              style={[styles.unreadDot, { backgroundColor: colors.primary }]}
            />
          ) : null}
        </View>

        <Text
          numberOfLines={3}
          style={[typography.bodySm, { color: colors.textSecondary }]}
        >
          {notification.body}
        </Text>

        <View style={styles.footer}>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {meta.label} • {formatNotificationTime(notification.created_at)}
          </Text>
          {unread ? (
            <Pressable
              onPress={() => onMarkRead(notification)}
              disabled={markingRead}
              accessibilityRole="button"
              accessibilityLabel={`Tandai "${notification.title}" sebagai dibaca`}
              accessibilityState={{ disabled: markingRead, busy: markingRead }}
              hitSlop={spacing.sm}
              style={({ pressed }) => [styles.markButton, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text
                style={[
                  styles.markLabel,
                  { color: markingRead ? colors.textMuted : colors.primary },
                ]}
              >
                {markingRead ? "Menandai…" : "Tandai dibaca"}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  icon: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
  },
  copy: {
    flex: 1,
    gap: spacing.xs,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  title: {
    flex: 1,
    fontSize: typography.h3.fontSize,
    lineHeight: typography.h3.lineHeight,
    fontWeight: typography.h3.fontWeight,
    fontFamily: typography.h3.fontFamily,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
    marginTop: 6,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    minHeight: 28,
  },
  markButton: {
    minHeight: minTouchTarget - 16,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
  },
  markLabel: {
    fontFamily: fontFamilies.bodySemi,
    fontSize: fontSizes.mono,
    lineHeight: 18,
    fontWeight: "600",
  },
});
