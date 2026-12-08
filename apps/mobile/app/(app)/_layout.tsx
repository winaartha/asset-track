import { Link, Redirect, Stack } from "expo-router";
import { Pressable, Text } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { isSuperAdmin } from "@/lib/session";
import { useSession } from "@/store/auth";

/**
 * Authenticated tenant group (company/office users).
 * Unauthenticated visitors are sent to login; super admins go to their console.
 */
export default function AppLayout() {
  const session = useSession();
  const { colors } = useTheme();

  if (!session) {
    return <Redirect href="/(auth)/login" />;
  }

  if (isSuperAdmin(session)) {
    return <Redirect href="/(super-admin)/companies" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerBackTitle: "Kembali",
      }}
    >
      <Stack.Screen
        name="dashboard"
        options={{
          title: "Dashboard",
          // Task 3.4 adds the bottom tab bar; until then this keeps the More
          // menu (member management) one tap away.
          headerRight: () => (
            <Link href="/(app)/more" asChild>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel="Buka menu More"
                style={{ paddingHorizontal: 12, paddingVertical: 8 }}
              >
                <Text style={{ color: colors.primary, fontSize: 14, fontWeight: "600" }}>
                  Menu
                </Text>
              </Pressable>
            </Link>
          ),
        }}
      />
      <Stack.Screen name="assets" options={{ title: "Aset" }} />
      <Stack.Screen name="more" options={{ title: "More" }} />
      <Stack.Screen name="users" options={{ title: "Anggota & Undangan" }} />
      <Stack.Screen name="invite-member" options={{ title: "Undang Anggota" }} />
    </Stack>
  );
}
