import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { NotificationBadge } from "@/components/notifications/notification-badge";
import { EntitlementLockBanner } from "@/components/ui";
import { RoleBadge } from "@/components/users/role-badge";
import { useMe } from "@/hooks/use-me";
import { useTheme } from "@/hooks/use-theme";
import { unreadCountValue, useUnreadCount } from "@/hooks/use-unread-count";
import {
  canManageCompany,
  canManageOffices,
  canManageSubscription,
  canViewDepreciation,
  canViewReports,
} from "@/lib/menu-access";
import { canManageUsers } from "@/lib/user-management";
import { useSession } from "@/store/auth";
import { radii, spacing, typography } from "@/theme/tokens";

type MenuRowProps = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  onPress: () => void;
  badge?: number;
};

function MenuRow({
  icon,
  title,
  description,
  onPress,
  badge = 0,
}: MenuRowProps) {
  const { colors } = useTheme();
  const hasBadge = badge > 0;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${description}${hasBadge ? ` ${badge} belum dibaca.` : ""}`}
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
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <View style={styles.menuCopy}>
        <Text style={[typography.body, { color: colors.textPrimary }]}>
          {title}
        </Text>
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          {description}
        </Text>
      </View>
      {hasBadge ? <NotificationBadge count={badge} /> : null}
      <Ionicons
        name="chevron-forward"
        size={20}
        color={colors.textMuted}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </Pressable>
  );
}

/** Menu tab: role-aware links to every tenant area that is not a primary tab. */
export default function MoreScreen() {
  const session = useSession();
  const { colors } = useTheme();

  const me = useMe(session?.user.id);
  const unread = unreadCountValue(
    useUnreadCount(session?.user.id, session?.companyId),
  );

  if (!session) return null;

  const canManage = canManageUsers(session.role);
  const companyName = me.data?.company?.name ?? "Perusahaan Anda";
  const officeName = me.data?.office?.name;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Pressable
        onPress={() => router.push("/(app)/profile")}
        accessibilityRole="button"
        accessibilityLabel="Buka Profil dan Pengaturan"
        style={({ pressed }) => [
          styles.profile,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            opacity: pressed ? 0.9 : 1,
          },
        ]}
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
          {companyName}
          {officeName ? ` • ${officeName}` : " • Semua kantor"}
        </Text>
      </Pressable>

      <View style={styles.section}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Organisasi
        </Text>

        {canManage ? (
          <MenuRow
            icon="people-outline"
            title="Anggota & Undangan"
            description="Daftar anggota, ubah role, dan undang rekan tim."
            onPress={() => router.push("/(app)/users")}
          />
        ) : (
          <EntitlementLockBanner
            tone="permission"
            title="Manajemen Anggota Terkunci"
            message="Hanya Company Owner, Company Admin, dan Office Admin yang dapat mengelola anggota."
          />
        )}

        {canManageCompany(session.role) ? (
          <MenuRow
            icon="business-outline"
            title="Profil Perusahaan"
            description="Nama, kontak, dan kategori aset."
            onPress={() => router.push("/(app)/company")}
          />
        ) : null}

        {canManageOffices(session.role) ? (
          <MenuRow
            icon="storefront-outline"
            title="Kantor Cabang"
            description="Kelola kantor dan batas kuota paket."
            onPress={() => router.push("/(app)/offices")}
          />
        ) : null}
      </View>

      <View style={styles.section}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Operasional
        </Text>

        <MenuRow
          icon="cube-outline"
          title="Daftar Aset"
          description="Registry aset, kondisi, dan QR label."
          onPress={() => router.navigate("/(app)/(tabs)/assets")}
        />

        <MenuRow
          icon="swap-horizontal-outline"
          title="Peminjaman"
          description="Permintaan pinjam dan pengembalian."
          onPress={() => router.navigate("/(app)/(tabs)/borrowings")}
        />

        {canViewDepreciation(session.role) ? (
          <MenuRow
            icon="trending-down-outline"
            title="Ringkasan Penyusutan"
            description="Nilai perolehan, akumulasi, dan nilai buku aset."
            onPress={() => router.push("/(app)/depreciation")}
          />
        ) : null}

        {canViewReports(session.role) ? (
          <MenuRow
            icon="bar-chart-outline"
            title="Laporan"
            description="Laporan aset, penyusutan, dan aktivitas."
            onPress={() => router.push("/(app)/reports")}
          />
        ) : null}
      </View>

      <View style={styles.section}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>Akun</Text>

        <MenuRow
          icon="notifications-outline"
          title="Notifikasi"
          description="Pengingat pemeliharaan dan persetujuan."
          badge={unread}
          onPress={() => router.push("/(app)/notifications")}
        />

        {canManageSubscription(session.role) ? (
          <MenuRow
            icon="card-outline"
            title="Langganan"
            description="Paket aktif, kuota, dan riwayat tagihan."
            onPress={() => router.push("/(app)/subscription")}
          />
        ) : null}

        <MenuRow
          icon="settings-outline"
          title="Profil & Pengaturan"
          description="Info akun, kata sandi, tema, dan keluar."
          onPress={() => router.push("/(app)/profile")}
        />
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
});
