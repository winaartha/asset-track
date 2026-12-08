import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { RoleBadge } from "@/components/users/role-badge";
import { EntitlementLockBanner } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { canManageUsers } from "@/lib/user-management";
import { useSession } from "@/store/auth";
import { radii, spacing, typography } from "@/theme/tokens";

/**
 * Task 3.4 will turn this into the fifth tab. For now it is the entry point to
 * member management and mirrors the "More" section from the PRD.
 */
export default function MoreScreen() {
  const session = useSession();
  const { colors } = useTheme();

  if (!session) return null;

  const canManage = canManageUsers(session.role);

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View
        style={[styles.profile, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        <View style={styles.profileHead}>
          <View style={styles.profileCopy}>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>
              {session.user.name ?? "Pengguna"}
            </Text>
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              {session.user.email ?? "—"}
            </Text>
          </View>
          <RoleBadge role={session.role} />
        </View>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          Profil lengkap, ubah kata sandi, dan pengaturan tema tersedia pada task
          berikutnya.
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>Manajemen</Text>

        {canManage ? (
          <Pressable
            onPress={() => router.push("/(app)/users")}
            accessibilityRole="button"
            accessibilityLabel="Buka Anggota dan Undangan"
            style={({ pressed }) => [
              styles.menuItem,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <View
              style={[styles.menuIcon, { backgroundColor: colors.primarySoft }]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Text style={{ color: colors.primary, fontSize: 18 }}>👥</Text>
            </View>
            <View style={styles.menuCopy}>
              <Text style={[typography.body, { color: colors.textPrimary }]}>
                Anggota & Undangan
              </Text>
              <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                Daftar anggota, ubah role, dan undang rekan tim.
              </Text>
            </View>
            <Text
              style={[styles.chevron, { color: colors.textMuted }]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              ›
            </Text>
          </Pressable>
        ) : (
          <EntitlementLockBanner
            tone="permission"
            title="Manajemen Anggota Terkunci"
            message="Hanya Company Owner, Company Admin, dan Office Admin yang dapat mengelola anggota."
          />
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.xl,
    padding: spacing.lg,
  },
  profile: {
    gap: spacing.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  profileHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  profileCopy: {
    flex: 1,
    gap: 2,
  },
  section: {
    gap: spacing.md,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 64,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  menuIcon: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
  },
  menuCopy: {
    flex: 1,
    gap: 2,
  },
  chevron: {
    fontSize: 24,
    lineHeight: 28,
  },
});
