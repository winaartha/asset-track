import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { palette } from "@/constants/theme";

/**
 * Root navigator. Groups are mounted lazily by Expo Router; each group owns its
 * own guard/layout so `(auth)`, `(app)` and `(super-admin)` stay isolated.
 */
export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.surface },
          headerTintColor: palette.text,
          contentStyle: { backgroundColor: palette.background },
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
