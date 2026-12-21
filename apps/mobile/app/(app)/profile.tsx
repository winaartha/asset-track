import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Button, ConfirmDialog, ErrorState, LoadingState } from "@/components/ui";
import { type ChoiceOption, ChoiceChips } from "@/components/users/choice-chips";
import { RoleBadge } from "@/components/users/role-badge";
import { useMe } from "@/hooks/use-me";
import { useTheme } from "@/hooks/use-theme";
import { roleLabel } from "@/lib/user-management";
import { authStore, useSession } from "@/store/auth";
import { useThemeStore, type ThemeMode } from "@/store/theme-store";
import { radii, spacing, typography } from "@/theme/tokens";

const THEME_OPTIONS: readonly ChoiceOption<ThemeMode>[] = [
  { value: "light", label: "Light", description: "Selalu terang", icon: "sunny-outline" },
  { value: "dark", label: "Dark", description: "Selalu gelap", icon: "moon-outline" },
  {
    value: "system",
    label: "System",
    description: "Ikuti perangkat",
    icon: "phone-portrait-outline",
  },
];

function InfoRow({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();

  return (
    <View style={styles.infoRow}>
      <Text style={[typography.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[typography.bodySm, { color: colors.textPrimary }]}>{value}</Text>
    </View>
  );
}

export default function ProfileScreen() {
  const session = useSession();
  const { colors } = useTheme();
  const me = useMe(session?.user.id);
  const themeMode = useThemeStore((state) => state.mode);
  const setThemeMode = useThemeStore((state) => state.setMode);

  const [logoutOpen, setLogoutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const onLogout = async () => {
    setSigningOut(true);
    try {
      await authStore.getState().signOut();
    } finally {
      setSigningOut(false);
      setLogoutOpen(false);
      router.replace("/(auth)/login");
    }
  };

  if (!session) return null;

  const companyName = me.data?.company?.name ?? "—";
  const officeName = me.data?.office?.name;
  const officeCode = me.data?.office?.code;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.identityHead}>
          <View style={styles.identityCopy}>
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
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>Informasi Akun</Text>

        {me.isLoading ? <LoadingState rows={1} label="Memuat informasi akun" /> : null}

        {me.isError ? (
          <ErrorState
            title="Informasi akun gagal dimuat"
            message="Nama perusahaan dan kantor belum dapat ditampilkan."
            onRetry={() => void me.refetch()}
            retrying={me.isFetching}
          />
        ) : null}

        {me.data ? (
          <View style={styles.infoList}>
            <InfoRow label="Peran" value={roleLabel(session.role)} />
            <InfoRow label="Perusahaan" value={companyName} />
            <InfoRow
              label="Kantor"
              value={
                officeName ? `${officeName}${officeCode ? ` (${officeCode})` : ""}` : "Semua kantor"
              }
            />
            <InfoRow
              label="Status Email"
              value={me.data.is_email_verified ? "Terverifikasi" : "Belum terverifikasi"}
            />
          </View>
        ) : null}
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>Keamanan</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ubah Kata Sandi"
          onPress={() => router.push("/(app)/change-password")}
          style={({ pressed }) => [
            styles.navRow,
            {
              backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={[styles.navIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="lock-closed-outline" size={18} color={colors.primary} />
          </View>
          <View style={styles.navCopy}>
            <Text style={[typography.body, { color: colors.textPrimary }]}>Ubah Kata Sandi</Text>
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Perbarui kata sandi akun Anda
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.cardHeading}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Tampilan</Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Pilih tema terang, gelap, atau ikuti pengaturan perangkat.
          </Text>
        </View>
        <ChoiceChips
          options={THEME_OPTIONS}
          value={themeMode}
          onChange={setThemeMode}
          label="Mode Tema"
        />
      </View>

      <Button
        label="Logout"
        variant="danger"
        onPress={() => setLogoutOpen(true)}
        fullWidth
      />

      <ConfirmDialog
        visible={logoutOpen}
        title="Keluar dari akun?"
        message="Masuk lagi untuk mengakses data perusahaan."
        confirmLabel="Ya, Keluar"
        loading={signingOut}
        onConfirm={() => void onLogout()}
        onCancel={() => setLogoutOpen(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  card: {
    gap: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  cardHeading: {
    gap: spacing.xs,
  },
  identityHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  identityCopy: {
    flex: 1,
    gap: 2,
  },
  infoList: {
    gap: spacing.md,
  },
  infoRow: {
    gap: 2,
  },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  navIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  navCopy: {
    flex: 1,
    gap: 2,
  },
});
