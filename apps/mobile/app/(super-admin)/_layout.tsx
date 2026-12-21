import { Ionicons } from "@expo/vector-icons";
import { Redirect, router, Stack } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmDialog } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { isSuperAdmin } from "@/lib/session";
import { authStore, useSession } from "@/store/auth";
import { fontFamilies, fontSizes, minTouchTarget } from "@/theme/tokens";

/** Platform console: only `super_admin` may enter. */
export default function SuperAdminLayout() {
  const session = useSession();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const onLogout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await authStore.getState().signOut();
    } finally {
      setSigningOut(false);
      setLogoutOpen(false);
      router.replace("/(auth)/login");
    }
  };

  if (!session) {
    return <Redirect href="/(auth)/login" />;
  }

  if (!isSuperAdmin(session)) {
    return <Redirect href="/(app)/(tabs)/home" />;
  }

  return (
    <>
      <Stack
        screenOptions={{
          headerShown: true,
          headerBackTitle: "Kembali",
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.textPrimary,
          headerTitleStyle: { fontFamily: fontFamilies.display, fontSize: fontSizes.header },
          headerShadowVisible: false,
          headerRight: () => (
            <Pressable
              onPress={() => setLogoutOpen(true)}
              disabled={signingOut}
              accessibilityRole="button"
              accessibilityLabel="Keluar dari akun"
              accessibilityState={{ disabled: signingOut, busy: signingOut }}
              hitSlop={4}
              style={({ pressed }) => [
                styles.logoutButton,
                { opacity: signingOut ? 0.45 : pressed ? 0.6 : 1 },
              ]}
            >
              <Ionicons
                name="log-out-outline"
                size={22}
                color={colors.textPrimary}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
            </Pressable>
          ),
          contentStyle: {
            backgroundColor: colors.background,
            paddingBottom: insets.bottom,
          },
          animation: "slide_from_right",
        }}
      >
        <Stack.Screen name="companies" options={{ title: "Perusahaan Tenant" }} />
        <Stack.Screen name="companies/[id]" options={{ title: "Detail Subscription" }} />
        <Stack.Screen name="plans" options={{ title: "Konfigurasi Paket" }} />
      </Stack>

      <ConfirmDialog
        visible={logoutOpen}
        title="Keluar dari akun?"
        message="Masuk lagi untuk mengakses konsol Super Admin."
        confirmLabel="Ya, Keluar"
        destructive
        loading={signingOut}
        onConfirm={() => void onLogout()}
        onCancel={() => setLogoutOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  logoutButton: {
    width: minTouchTarget,
    height: minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
});
