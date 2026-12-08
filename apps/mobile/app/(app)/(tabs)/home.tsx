import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { RoleBadge } from "@/components/users/role-badge";
import { ErrorState, LoadingState } from "@/components/ui";
import { useMe } from "@/hooks/use-me";
import { useTheme } from "@/hooks/use-theme";
import { canManageUsers } from "@/lib/user-management";
import { useSession } from "@/store/auth";
import { radii, spacing, typography } from "@/theme/tokens";

type QuickAction = {
  key: string;
  label: string;
  description: string;
  icon: string;
  onPress: () => void;
};

/**
 * Home tab. Module 09 will replace the placeholder summary with the real
 * company/office KPI dashboard; the shell already shows identity + shortcuts.
 */
export default function HomeScreen() {
  const session = useSession();
  const { colors } = useTheme();
  const me = useMe(session?.user.id);

  if (!session) return null;

  const firstName = session.user.name?.split(" ")[0] ?? "Pengguna";
  const companyName = me.data?.company?.name ?? "Perusahaan Anda";
  const officeName = me.data?.office?.name ?? (session.officeId ? "Kantor" : null);

  const actions: QuickAction[] = [
    {
      key: "assets",
      label: "Daftar Aset",
      description: "Registry & QR aset",
      icon: "📦",
      onPress: () => router.navigate("/(app)/(tabs)/assets"),
    },
    {
      key: "borrowings",
      label: "Peminjaman",
      description: "Pinjam & kembalikan",
      icon: "↔",
      onPress: () => router.navigate("/(app)/(tabs)/borrowings"),
    },
  ];

  if (canManageUsers(session.role)) {
    actions.push({
      key: "users",
      label: "Anggota",
      description: "Undang & atur role",
      icon: "👥",
      onPress: () => router.push("/(app)/users"),
    });
  }

  actions.push({
    key: "profile",
    label: "Profil",
    description: "Akun & pengaturan",
    icon: "⚙",
    onPress: () => router.push("/(app)/profile"),
  });

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View
        style={[styles.hero, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        <View style={styles.heroCopy}>
          <Text style={[typography.caption, { color: colors.textMuted }]}>SELAMAT DATANG</Text>
          <Text style={[typography.h1, { color: colors.textPrimary }]}>Halo, {firstName}</Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            {companyName}
            {officeName ? ` • ${officeName}` : ""}
          </Text>
        </View>
        <RoleBadge role={session.role} />
      </View>

      {me.isLoading ? <LoadingState rows={1} label="Memuat info perusahaan" /> : null}

      {me.isError ? (
        <ErrorState
          title="Info perusahaan gagal dimuat"
          message="Data akun tetap dapat diakses. Coba muat ulang untuk menampilkan nama perusahaan dan kantor."
          onRetry={() => void me.refetch()}
          retrying={me.isFetching}
        />
      ) : null}

      <View style={styles.section}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>Akses Cepat</Text>
        <View style={styles.grid}>
          {actions.map((action) => (
            <Pressable
              key={action.key}
              onPress={action.onPress}
              accessibilityRole="button"
              accessibilityLabel={`${action.label}, ${action.description}`}
              style={({ pressed }) => [
                styles.action,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={[styles.actionIcon, { backgroundColor: colors.primarySoft }]}>
                <Text style={{ fontSize: 20 }}>{action.icon}</Text>
              </View>
              <Text style={[typography.body, { color: colors.textPrimary }]}>{action.label}</Text>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                {action.description}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View
        style={[styles.note, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
      >
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Ringkasan KPI, persetujuan peminjaman, dan aktivitas terbaru akan tersedia pada modul
          09-dashboards-and-reports.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.xl,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  hero: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  heroCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  section: {
    gap: spacing.md,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  action: {
    flexBasis: "47%",
    flexGrow: 1,
    minHeight: 112,
    gap: spacing.xs,
    justifyContent: "center",
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  actionIcon: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
    marginBottom: spacing.xs,
  },
  note: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
});
