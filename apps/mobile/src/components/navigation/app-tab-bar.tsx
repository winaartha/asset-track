import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { NotificationBadge } from "@/components/notifications/notification-badge";
import { useTheme } from "@/hooks/use-theme";
import { unreadCountValue, useUnreadCount } from "@/hooks/use-unread-count";
import { useSession } from "@/store/auth";
import { fontFamilies, radii, spacing } from "@/theme/tokens";

type IconName = ComponentProps<typeof Ionicons>["name"];
type TabMeta = { label: string; icon: IconName };

/** Slot labels/icons from `docs/design/style-guide.html` section 08. */
const TAB_META: Record<string, TabMeta> = {
  home: { label: "Home", icon: "home-outline" },
  assets: { label: "Aset", icon: "cube-outline" },
  borrowings: { label: "Pinjam", icon: "swap-horizontal-outline" },
  more: { label: "Menu", icon: "menu-outline" },
};

/**
 * Five-slot tab bar: Home, Aset, elevated QR scan FAB, Pinjam, Menu.
 *
 * The QR slot is intentionally not a route inside `(tabs)`: it pushes the
 * full-screen scanner presentation so the tab bar disappears while scanning.
 */
export function AppTabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const { colors } = useTheme();
  const session = useSession();
  const unread = unreadCountValue(useUnreadCount(session?.user.id, session?.companyId));
  const activeKey = state.routes[state.index]?.key;

  const findRoute = (name: string) => state.routes.find((route) => route.name === name);

  const renderTab = (name: string) => {
    const route = findRoute(name);
    if (!route) return null;

    const meta = TAB_META[name] ?? { label: name, icon: "ellipse-outline" };
    const selected = route.key === activeKey;
    const showBadge = name === "more" && unread > 0;

    return (
      <Pressable
        key={route.key}
        onPress={() => navigateToTab(route.key)}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        accessibilityLabel={
          showBadge ? `${meta.label}, ${unread} notifikasi belum dibaca` : meta.label
        }
        style={({ pressed }) => [styles.item, { opacity: pressed ? 0.7 : 1 }]}
      >
        <View
          style={styles.iconWrap}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Ionicons
            name={meta.icon}
            size={22}
            color={selected ? colors.primary : colors.textMuted}
          />
          {showBadge ? (
            <NotificationBadge count={unread} style={styles.tabBadge} />
          ) : null}
        </View>
        <Text
          style={[
            styles.label,
            {
              color: selected ? colors.primary : colors.textMuted,
              fontFamily: selected ? fontFamilies.bodySemi : fontFamilies.bodyMedium,
            },
          ]}
        >
          {meta.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingBottom: Math.max(insets.bottom, spacing.sm),
        },
      ]}
    >
      {renderTab("home")}
      {renderTab("assets")}

      <Pressable
        onPress={() => router.push("/(app)/scan")}
        accessibilityRole="button"
        accessibilityLabel="Pindai QR aset"
        accessibilityHint="Membuka kamera pemindai QR"
        style={({ pressed }) => [styles.item, styles.scanItem, { opacity: pressed ? 0.85 : 1 }]}
      >
        <View
          style={[
            styles.fab,
            {
              backgroundColor: colors.primary,
              borderColor: colors.surface,
              shadowColor: colors.textPrimary,
            },
          ]}
        >
          <Ionicons name="barcode-outline" size={26} color={colors.onPrimary} />
        </View>
        <Text style={[styles.label, { color: colors.textSecondary }]}>Scan</Text>
      </Pressable>

      {renderTab("borrowings")}
      {renderTab("more")}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "flex-end",
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  item: {
    flex: 1,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: spacing.xs,
  },
  scanItem: {
    gap: 1,
  },
  iconWrap: {
    width: 32,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  tabBadge: {
    position: "absolute",
    top: -6,
    right: -8,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
  },
  fab: {
    width: 50,
    height: 50,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -22,
    marginBottom: 2,
    borderWidth: 3,
    elevation: 8,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
  },
});
