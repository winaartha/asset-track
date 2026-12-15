import { Pressable, StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import type { NotificationResponse } from "@/lib/api";
import {
  formatNotificationTime,
  notificationTypeMeta,
} from "@/lib/notification-display";
import { fontFamilies, minTouchTarget, radii, spacing, typography } from "@/theme/tokens";

type Props = {
  notification: NotificationResponse;
  onPress: (notification: NotificationResponse) => void;
  onMarkRead: (notification: NotificationResponse) => void;
  markingRead?: boolean;
};

/**
 * One inbox row: type icon, title, body preview, relative time and a per-item
 * "Tandai dibaca" action. Unread rows get a tinted surface plus a dot so the
 * state is not conveyed by colour alone.
 */
export function NotificationCard({
  notification,
  onPress,
  onMarkRead,
  markingRead = false,
}: Props) {
  const { colors } = useTheme();
  const meta = notificationTypeMeta(notification.type);
  const unread = !notification.is_read;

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
        style={[
          styles.icon,
          { backgroundColor: unread ? colors.surface : colors.surfaceAlt },
        ]}
      >
        <Text style={styles.iconGlyph}>{meta.icon}</Text>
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
  iconGlyph: {
    fontSize: 18,
    lineHeight: 22,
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
    fontFamily: fontFamilies.bodySemi,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: "600",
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
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: "600",
  },
});
