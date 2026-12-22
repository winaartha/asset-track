import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
  BookValueSummaryCard,
  DashboardKpiGrid,
  DashboardQuotaCard,
  OfficeDistributionCard,
  PendingBorrowingCard,
  RecentActivitiesCard,
  type KpiCardItem,
} from "@/components/dashboard/dashboard-widgets";
import {
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
  type IconName,
} from "@/components/ui";
import type {
  useCompanyDashboard,
  useOfficeDashboard,
} from "@/hooks/use-dashboard";
import { useTheme } from "@/hooks/use-theme";
import { ApiError } from "@/lib/api-error";
import {
  bucketCount,
  companyBookValueModel,
  companyPendingBorrowingModel,
  officeBookValueModel,
  officeDistributionRows,
  officePendingBorrowingModel,
  type DashboardScope,
} from "@/lib/dashboard-format";
import { getErrorMessage } from "@/lib/error-message";
import {
  fontFamilies,
  fontSizes,
  minTouchTarget,
  radii,
  spacing,
  typography,
} from "@/theme/tokens";

type CompanyDashboardQuery = ReturnType<typeof useCompanyDashboard>;
type OfficeDashboardQuery = ReturnType<typeof useOfficeDashboard>;

const SCOPE_TABS = [
  { key: "company", label: "Company Dashboard" },
  { key: "office", label: "Office Dashboard" },
] as const;

export function DashboardScopeSwitcher({
  scope,
  onChange,
}: {
  scope: DashboardScope;
  onChange: (scope: DashboardScope) => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.segmented,
        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
      ]}
    >
      {SCOPE_TABS.map((tab) => {
        const selected = scope === tab.key;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={({ pressed }) => [
              styles.segment,
              selected && {
                backgroundColor: colors.surface,
                borderColor: colors.primaryBorder,
              },
              { opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text
              style={[
                styles.segmentLabel,
                { color: selected ? colors.primary : colors.textSecondary },
              ]}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A 403 here is a plan lock, not an error: owners can upgrade, others fall back to Office. */
export function CompanyDashboardView({
  query,
  canManagePlan,
  onShowOfficeDashboard,
  onSelectOffice,
}: {
  query: CompanyDashboardQuery;
  canManagePlan: boolean;
  onShowOfficeDashboard: () => void;
  onSelectOffice: (officeId: string) => void;
}) {
  const { colors } = useTheme();

  if (query.isLoading) {
    return <LoadingState rows={4} label="Memuat ringkasan Company Dashboard" />;
  }

  if (query.isError) {
    const isEntitlementLock =
      query.error instanceof ApiError && query.error.status === 403;

    if (isEntitlementLock) {
      return (
        <EntitlementLockBanner
          title="Company Dashboard Terbatas"
          message={getErrorMessage(
            query.error,
            "Company Dashboard tersedia di paket Pro dan Enterprise. Office Dashboard tetap bisa dipakai.",
          )}
          actionLabel={
            canManagePlan ? "Lihat Paket Langganan" : "Buka Office Dashboard"
          }
          onAction={() => {
            if (canManagePlan) {
              router.push("/(app)/subscription");
            } else {
              onShowOfficeDashboard();
            }
          }}
        />
      );
    }

    return (
      <ErrorState
        title="Company Dashboard gagal dimuat"
        message={getErrorMessage(
          query.error,
          "Tidak dapat memuat metrik perusahaan saat ini.",
        )}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }

  const data = query.data;
  if (!data) return null;

  if (data.total_offices === 0 && data.total_assets === 0) {
    return (
      <EmptyState
        title="Belum Ada Data Aset"
        description="Tambahkan kantor atau aset pertama perusahaan Anda."
        actionLabel="Tambah Aset Pertama"
        onAction={() => router.push("/(app)/assets/new")}
      />
    );
  }

  const availableCount = bucketCount(data.status_counts, "available");
  const maintenanceCount = bucketCount(data.status_counts, "under_maintenance");
  const damagedCount = bucketCount(data.condition_counts, "damaged");
  const lostCount = bucketCount(data.status_counts, "lost");

  const kpis: KpiCardItem[] = [
    {
      key: "total-assets",
      label: "Total Aset",
      value: data.total_assets,
      hint: `${data.total_offices} kantor aktif`,
    },
    {
      key: "available",
      label: "Aset Tersedia",
      value: availableCount,
      accentColor: colors.success,
      hint: "Siap digunakan",
    },
    {
      key: "borrowed",
      label: "Sedang Dipinjam",
      value: data.active_borrowings,
      accentColor: colors.info,
      hint:
        data.overdue_borrowings > 0
          ? `${data.overdue_borrowings} terlambat`
          : "Tepat waktu",
    },
    {
      key: "issues",
      label: "Perawatan / Rusak",
      value: maintenanceCount + damagedCount + lostCount,
      accentColor: damagedCount + lostCount > 0 ? colors.danger : colors.warning,
      hint: `Rusak ${damagedCount} • Hilang ${lostCount}`,
    },
  ];

  const bookValue = companyBookValueModel(data);

  return (
    <View style={styles.stack}>
      <DashboardKpiGrid items={kpis} />

      <PendingBorrowingCard
        model={companyPendingBorrowingModel(data)}
        onReview={() => router.navigate("/(app)/(tabs)/borrowings")}
        secondaryLabel="Daftar Aset"
        onSecondary={() => router.navigate("/(app)/(tabs)/assets")}
      />

      <BookValueSummaryCard
        title="Ringkasan Nilai Buku Perusahaan"
        bookValue={bookValue.bookValue}
        acquisitionCost={bookValue.acquisitionCost}
        accumulatedDepreciation={bookValue.accumulatedDepreciation}
        disclaimer={bookValue.disclaimer}
        onOpenDepreciation={() => router.push("/(app)/depreciation")}
      />

      <OfficeDistributionCard
        rows={officeDistributionRows(data.offices, data.total_assets)}
        onSelectOffice={onSelectOffice}
      />

      <DashboardQuotaCard
        quota={data.quota}
        canManagePlan={canManagePlan}
        onManageSubscription={() => router.push("/(app)/subscription")}
      />
    </View>
  );
}

export function OfficeDashboardView({ query }: { query: OfficeDashboardQuery }) {
  const { colors } = useTheme();

  if (query.isLoading) {
    return <LoadingState rows={4} label="Memuat ringkasan Office Dashboard" />;
  }

  if (query.isError) {
    return (
      <ErrorState
        title="Office Dashboard gagal dimuat"
        message={getErrorMessage(
          query.error,
          "Tidak dapat memuat metrik kantor saat ini.",
        )}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }

  const data = query.data;
  if (!data) {
    return (
      <EmptyState
        title="Kantor Belum Dipilih"
        description="Pilih kantor untuk melihat metriknya."
      />
    );
  }

  const availableCount = bucketCount(data.status_counts, "available");
  const borrowedCount = bucketCount(data.status_counts, "borrowed");
  const maintenanceCount = bucketCount(data.status_counts, "under_maintenance");
  const damagedCount = bucketCount(data.condition_counts, "damaged");

  const kpis: KpiCardItem[] = [
    {
      key: "office-total",
      label: "Total Aset Kantor",
      value: data.total_assets,
      hint: data.office_code,
    },
    {
      key: "office-available",
      label: "Aset Tersedia",
      value: availableCount,
      accentColor: colors.success,
      hint: "Siap operasional",
    },
    {
      key: "office-borrowed",
      label: "Sedang Dipinjam",
      value: borrowedCount,
      accentColor: colors.info,
      hint: `Keluar ${data.active_borrowed_out} • Masuk ${data.active_borrowed_in}`,
    },
    {
      key: "office-condition",
      label: "Perawatan / Rusak",
      value: maintenanceCount + damagedCount,
      accentColor: damagedCount > 0 ? colors.danger : colors.warning,
      hint: `Perawatan ${maintenanceCount} • Rusak ${damagedCount}`,
    },
  ];

  const bookValue = officeBookValueModel(data);

  return (
    <View style={styles.stack}>
      {data.total_assets === 0 ? (
        <EmptyState
          title="Belum Ada Aset di Kantor Ini"
          description="Daftarkan aset pertama untuk memantau kondisi, peminjaman, dan nilai buku."
          actionLabel="Tambah Aset"
          onAction={() => router.push("/(app)/assets/new")}
        />
      ) : (
        <DashboardKpiGrid items={kpis} />
      )}

      <PendingBorrowingCard
        model={officePendingBorrowingModel(data)}
        onReview={() => router.navigate("/(app)/(tabs)/borrowings")}
        secondaryLabel="Daftar Aset"
        onSecondary={() => router.navigate("/(app)/(tabs)/assets")}
      />

      <BookValueSummaryCard
        title="Ringkasan Nilai Buku Kantor"
        bookValue={bookValue.bookValue}
        disclaimer={bookValue.disclaimer}
        onOpenDepreciation={() => router.push("/(app)/depreciation")}
      />

      <RecentActivitiesCard
        key={data.office_id}
        activities={data.recent_activities}
        onOpenAsset={(assetId) =>
          router.push({
            pathname: "/(app)/assets/[id]",
            params: { id: assetId },
          })
        }
      />
    </View>
  );
}

export function DashboardShortcuts({ showReports }: { showReports: boolean }) {
  return (
    <View style={styles.shortcutRow}>
      <ShortcutChip
        icon="add"
        label="Tambah Aset"
        onPress={() => router.push("/(app)/assets/new")}
      />
      {showReports ? (
        <ShortcutChip
          label="Buka Laporan"
          onPress={() => router.push("/(app)/reports")}
        />
      ) : null}
    </View>
  );
}

function ShortcutChip({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.shortcutChip,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      {icon ? <Ionicons name={icon} size={16} color={colors.textPrimary} /> : null}
      <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: spacing.lg,
  },
  segmented: {
    flexDirection: "row",
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.xs,
  },
  segment: {
    flex: 1,
    minHeight: minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: spacing.sm,
  },
  segmentLabel: {
    fontSize: fontSizes.bodySm,
    lineHeight: 18,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
  shortcutRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  shortcutChip: {
    flexGrow: 1,
    minHeight: minTouchTarget,
    flexDirection: "row",
    gap: spacing.xs,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
