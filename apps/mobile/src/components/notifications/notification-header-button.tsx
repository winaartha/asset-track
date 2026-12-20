import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { unreadCountValue, useUnreadCount } from "@/hooks/use-unread-count";
import { minTouchTarget, radii } from "@/theme/tokens";
import { useSession } from "@/store/auth";
import { NotificationBadge } from "./notification-badge";

/** Header bell with the live unread badge; its query key is scoped to user and company. */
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
      <Ionicons name="notifications-outline" size={22} color={colors.textPrimary} />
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
  badgeAnchor: {
    position: "absolute",
    top: 4,
    right: 2,
    borderRadius: radii.full,
  },
});
