import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { AppProviders } from "@/providers/app-providers";
import { useAuthStatus } from "@/store/auth";
import { appFonts } from "@/theme/fonts";

// Keep the native splash visible until the branded font families are ready so
// the first render never flashes the system fallback font.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/**
 * Root navigator. Groups are mounted lazily by Expo Router; each group owns its
 * own guard/layout so `(auth)`, `(app)` and `(super-admin)` stay isolated.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProviders>
        <ToastProvider>
          <RootNavigator />
        </ToastProvider>
      </AppProviders>
    </SafeAreaProvider>
  );
}

function RootNavigator() {
  const { colors, isDark } = useTheme();
  const status = useAuthStatus();
  const [fontsLoaded, fontError] = useFonts(appFonts);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [fontsLoaded, fontError]);

  // Session/font hydration still in progress: render nothing so neither the
  // auth screens nor the fallback font flash before the app is ready.
  if (status === "loading" || (!fontsLoaded && !fontError)) {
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
          animation: "fade",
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
