import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { unreadCountValue, useUnreadCount } from "@/hooks/use-unread-count";
import { minTouchTarget, radii } from "@/theme/tokens";
import { useSession } from "@/store/auth";
import { NotificationBadge } from "./notification-badge";

/**
 * Header bell with the live unread badge.
 *
 * Mounted in the tab header so every primary screen links to the inbox. The
 * badge polls through `useUnreadCount`, whose query key is scoped to the active
 * user and company.
 */
export function NotificationHeaderButton() {
  const session = useSession();
  const { colors } = useTheme();
  const unread = unreadCountValue(useUnreadCount(session?.user.id, session?.companyId));

  return (
    <Pressable
      onPress={() => router.push("/(app)/notifications")}
      accessibilityRole="button"
      accessibilityLabel={
        unread > 0 ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"
      }
      accessibilityHint="Membuka pusat notifikasi"
      hitSlop={4}
      style={({ pressed }) => [styles.button, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={styles.icon}>🔔</Text>
      <View style={styles.badgeAnchor} pointerEvents="none">
        <NotificationBadge count={unread} style={{ borderColor: colors.surface }} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: minTouchTarget,
    height: minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  icon: {
    fontSize: 20,
    lineHeight: 24,
  },
  badgeAnchor: {
    position: "absolute",
    top: 4,
    right: 2,
    borderRadius: radii.full,
  },
});
