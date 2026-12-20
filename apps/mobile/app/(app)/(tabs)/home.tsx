import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { FilterChipRow } from "@/components/assets/filter-chip-row";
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
} from "@/components/ui";
import { RoleBadge } from "@/components/users/role-badge";
import { useAssetOffices } from "@/hooks/use-assets";
import { useCompanyDashboard, useOfficeDashboard } from "@/hooks/use-dashboard";
import { useMe } from "@/hooks/use-me";
import { useTheme } from "@/hooks/use-theme";
import { ApiError } from "@/lib/api-error";
import {
  bucketCount,
  canViewCompanyDashboard,
  companyBookValueModel,
  companyPendingBorrowingModel,
  defaultDashboardScope,
  officeBookValueModel,
  officeDistributionRows,
  officePendingBorrowingModel,
  type DashboardScope,
} from "@/lib/dashboard-format";
import { getErrorMessage } from "@/lib/error-message";
import {
  canManageSubscription,
  canViewReports,
} from "@/lib/menu-access";
import { useSession } from "@/store/auth";
import {
  fontFamilies,
  minTouchTarget,
  radii,
  spacing,
  typography,
} from "@/theme/tokens";

/**
 * Home Dashboard tab (module 09, task 2.1 — style guide Bagian 08).
 *
 * Company-level roles (`company_owner`, `company_admin`) can toggle between
 * Company Dashboard and Office Dashboard (with an office picker). Office-scoped
 * roles (`office_admin`, `inventory_manager`) see Office Dashboard only.
 */
export default function HomeScreen() {
  const session = useSession();
  const { colors } = useTheme();
  const role = session?.role ?? "inventory_manager";
  const canSwitchScope = canViewCompanyDashboard(role);

  const [scope, setScope] = useState<DashboardScope>(() =>
    defaultDashboardScope(role),
  );
  const [selectedOfficeId, setSelectedOfficeId] = useState<string | null>(
    session?.officeId ?? null,
  );
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setScope(defaultDashboardScope(role));
  }, [role]);

  const effectiveScope: DashboardScope = canSwitchScope ? scope : "office";

  const me = useMe(session?.user.id);
  const officesQuery = useAssetOffices(
    session?.companyId ?? null,
    canSwitchScope,
  );

  // Pick a default office for company-level users viewing Office Dashboard.
  const activeOfficeId = useMemo(() => {
    if (!canSwitchScope) return session?.officeId ?? null;
    if (selectedOfficeId) return selectedOfficeId;
    return session?.officeId ?? officesQuery.data?.[0]?.id ?? null;
  }, [canSwitchScope, selectedOfficeId, session?.officeId, officesQuery.data]);

  const companyQuery = useCompanyDashboard(
    session?.companyId ?? null,
    effectiveScope === "company",
  );
  const officeQuery = useOfficeDashboard(
    session?.companyId ?? null,
    activeOfficeId,
    effectiveScope === "office",
  );

  if (!session) return null;

  const companyName =
    companyQuery.data?.company_name ??
    me.data?.company?.name ??
    "Perusahaan Anda";

  const officeSubtitle =
    effectiveScope === "company"
      ? `${companyName} • Semua Kantor`
      : `${companyName} • ${
          officeQuery.data?.office_name ?? me.data?.office?.name ?? "Kantor"
        }`;

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        me.refetch(),
        effectiveScope === "company"
          ? companyQuery.refetch()
          : officeQuery.refetch(),
        canSwitchScope ? officesQuery.refetch() : Promise.resolve(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const officePickerOptions = useMemo(() => {
    return (officesQuery.data ?? []).map((office) => ({
      value: office.id,
      label: office.name,
    }));
  }, [officesQuery.data]);

  const renderCompanyDashboard = () => {
    if (companyQuery.isLoading) {
      return (
        <LoadingState
          rows={4}
          label="Memuat ringkasan Company Dashboard"
        />
      );
    }

    if (companyQuery.isError) {
      const isEntitlementLock =
        companyQuery.error instanceof ApiError &&
        companyQuery.error.status === 403;

      if (isEntitlementLock) {
        return (
          <EntitlementLockBanner
            title="Company Dashboard Terbatas"
            message={getErrorMessage(
              companyQuery.error,
              "Company Dashboard lengkap tersedia di paket Pro dan Enterprise. Anda tetap dapat memantau Office Dashboard.",
            )}
            actionLabel={
              canManageSubscription(session.role)
                ? "Lihat Paket Langganan"
                : "Buka Office Dashboard"
            }
            onAction={() => {
              if (canManageSubscription(session.role)) {
                router.push("/(app)/subscription");
              } else {
                setScope("office");
              }
            }}
          />
        );
      }

      return (
        <ErrorState
          title="Company Dashboard gagal dimuat"
          message={getErrorMessage(
            companyQuery.error,
            "Tidak dapat memuat metrik perusahaan saat ini.",
          )}
          onRetry={() => void companyQuery.refetch()}
          retrying={companyQuery.isFetching}
        />
      );
    }

    const data = companyQuery.data;
    if (!data) return null;

    if (data.total_offices === 0 && data.total_assets === 0) {
      return (
        <EmptyState
          title="Belum Ada Data Aset"
          description="Mulai dengan menambahkan kantor atau mendaftarkan aset pertama perusahaan Anda."
          actionLabel="Tambah Aset Pertama"
          onAction={() => router.push("/(app)/assets/new")}
        />
      );
    }

    const availableCount = bucketCount(data.status_counts, "available");
    const maintenanceCount = bucketCount(
      data.status_counts,
      "under_maintenance",
    );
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
        accentColor:
          damagedCount + lostCount > 0 ? colors.danger : colors.warning,
        hint: `Rusak ${damagedCount} • Hilang ${lostCount}`,
      },
    ];

    const pendingModel = companyPendingBorrowingModel(data);
    const bookValue = companyBookValueModel(data);
    const distribution = officeDistributionRows(data.offices, data.total_assets);

    return (
      <View style={styles.stack}>
        <DashboardKpiGrid items={kpis} />

        <PendingBorrowingCard
          model={pendingModel}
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
          rows={distribution}
          onSelectOffice={(officeId) => {
            setSelectedOfficeId(officeId);
            setScope("office");
          }}
        />

        <DashboardQuotaCard
          quota={data.quota}
          canManagePlan={canManageSubscription(session.role)}
          onManageSubscription={() => router.push("/(app)/subscription")}
        />
      </View>
    );
  };

  const renderOfficeDashboard = () => {
    if (officeQuery.isLoading) {
      return (
        <LoadingState rows={4} label="Memuat ringkasan Office Dashboard" />
      );
    }

    if (officeQuery.isError) {
      return (
        <ErrorState
          title="Office Dashboard gagal dimuat"
          message={getErrorMessage(
            officeQuery.error,
            "Tidak dapat memuat metrik kantor saat ini.",
          )}
          onRetry={() => void officeQuery.refetch()}
          retrying={officeQuery.isFetching}
        />
      );
    }

    const data = officeQuery.data;
    if (!data) {
      return (
        <EmptyState
          title="Kantor Belum Dipilih"
          description="Pilih kantor terlebih dahulu untuk melihat metrik operasional."
        />
      );
    }

    const availableCount = bucketCount(data.status_counts, "available");
    const borrowedCount = bucketCount(data.status_counts, "borrowed");
    const maintenanceCount = bucketCount(
      data.status_counts,
      "under_maintenance",
    );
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

    const pendingModel = officePendingBorrowingModel(data);
    const bookValue = officeBookValueModel(data);

    return (
      <View style={styles.stack}>
        {data.total_assets === 0 ? (
          <EmptyState
            title="Belum Ada Aset di Kantor Ini"
            description="Daftarkan aset pertama di kantor ini untuk mulai memantau kondisi, peminjaman, dan nilai buku."
            actionLabel="Tambah Aset"
            onAction={() => router.push("/(app)/assets/new")}
          />
        ) : (
          <DashboardKpiGrid items={kpis} />
        )}

        <PendingBorrowingCard
          model={pendingModel}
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
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
          tintColor={colors.primary}
        />
      }
    >
      {/* Header card following style guide Bagian 08 */}
      <View
        style={[
          styles.hero,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.heroCopy}>
          <Text style={[typography.h1, { color: colors.textPrimary }]}>
            {effectiveScope === "company"
              ? "Company Dashboard"
              : "Office Dashboard"}
          </Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            {officeSubtitle}
          </Text>
        </View>
        <RoleBadge role={session.role} />
      </View>

      {/* Office vs Company switcher for company-level roles */}
      {canSwitchScope ? (
        <View style={styles.switcherWrap}>
          <View
            accessibilityRole="tablist"
            style={[
              styles.segmented,
              {
                backgroundColor: colors.surfaceAlt,
                borderColor: colors.border,
              },
            ]}
          >
            {(
              [
                { key: "company", label: "Company Dashboard" },
                { key: "office", label: "Office Dashboard" },
              ] as const
            ).map((tab) => {
              const selected = effectiveScope === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setScope(tab.key)}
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
                      {
                        color: selected
                          ? colors.primary
                          : colors.textSecondary,
                      },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {effectiveScope === "office" && officePickerOptions.length > 0 ? (
            <FilterChipRow
              label="Kantor"
              options={officePickerOptions}
              value={activeOfficeId ?? ""}
              onChange={(nextId) => setSelectedOfficeId(nextId)}
            />
          ) : null}
        </View>
      ) : null}

      {effectiveScope === "company"
        ? renderCompanyDashboard()
        : renderOfficeDashboard()}

      {/* Compact operational shortcuts */}
      <View style={styles.shortcutRow}>
        <Pressable
          onPress={() => router.push("/(app)/assets/new")}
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
          <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
            + Tambah Aset
          </Text>
        </Pressable>
        {canViewReports(session.role) ? (
          <Pressable
            onPress={() => router.push("/(app)/reports")}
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
            <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
              📊 Buka Laporan
            </Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  stack: {
    gap: spacing.lg,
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
  switcherWrap: {
    gap: spacing.sm,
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
    fontSize: 13,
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
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
