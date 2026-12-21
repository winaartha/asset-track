import { Redirect, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "@/hooks/use-theme";
import { isSuperAdmin } from "@/lib/session";
import { useSession } from "@/store/auth";
import { fontFamilies, fontSizes } from "@/theme/tokens";

/** Platform console: only `super_admin` may enter. */
export default function SuperAdminLayout() {
  const session = useSession();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  if (!session) {
    return <Redirect href="/(auth)/login" />;
  }

  if (!isSuperAdmin(session)) {
    return <Redirect href="/(app)/(tabs)/home" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerBackTitle: "Kembali",
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontFamily: fontFamilies.display, fontSize: fontSizes.header },
        headerShadowVisible: false,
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
  );
}
