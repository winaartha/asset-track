import { Tabs } from "expo-router/js-tabs";

import { AppTabBar } from "@/components/navigation/app-tab-bar";
import { NotificationHeaderButton } from "@/components/notifications/notification-header-button";
import { useTheme } from "@/hooks/use-theme";
import { fontFamilies } from "@/theme/tokens";

/**
 * Tenant tab shell (task 3.4): Home, Aset, QR FAB, Pinjam, Menu.
 *
 * Detail flows (Users, Invite, Profile, Scanner, future modules) live in the
 * parent `(app)` stack so they push over the tab bar with a back button.
 * The header bell (module 03) keeps the unread badge visible on every tab.
 */
export default function TabsLayout() {
  const { colors } = useTheme();

  return (
    <Tabs
      tabBar={(props) => <AppTabBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontFamily: fontFamilies.display, fontSize: 17 },
        headerShadowVisible: false,
        headerRight: () => <NotificationHeaderButton />,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="home" options={{ title: "Home", headerTitle: "AssetTrack" }} />
      <Tabs.Screen name="assets" options={{ title: "Aset" }} />
      <Tabs.Screen name="borrowings" options={{ title: "Peminjaman" }} />
      <Tabs.Screen name="more" options={{ title: "Menu" }} />
    </Tabs>
  );
}
