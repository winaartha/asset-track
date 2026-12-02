import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { useTheme } from "@/hooks/use-theme";
import { AppProviders } from "@/providers/app-providers";
import { useAuthStatus } from "@/store/auth";

/**
 * Root navigator. Groups are mounted lazily by Expo Router; each group owns its
 * own guard/layout so `(auth)`, `(app)` and `(super-admin)` stay isolated.
 */
export default function RootLayout() {
  return (
    <AppProviders>
      <RootNavigator />
    </AppProviders>
  );
}

function RootNavigator() {
  const { colors, isDark } = useTheme();
  const status = useAuthStatus();

  // Session is still being restored from encrypted storage. Rendering nothing
  // keeps the splash screen up instead of flashing the auth screens.
  if (status === "loading") {
    return null;
  }

  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.textPrimary,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(app)" options={{ headerShown: false }} />
        <Stack.Screen name="(super-admin)" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}
