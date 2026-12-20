import { router } from "expo-router";
import { useMemo } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { AssetBadge } from "@/components/assets/asset-badge";
import { FormMessage } from "@/components/auth/form-message";
import {
  Button,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
} from "@/components/ui";
import { useDepreciationSummary } from "@/hooks/use-depreciation";
import { useTheme } from "@/hooks/use-theme";
import type {
  AssetDepreciationItem,
  DepreciationSummaryResponse,
  OfficeDepreciationSummary,
} from "@/lib/api";
import { operationalStatusBadge } from "@/lib/asset-format";
import {
  accumulatedLabel,
  disclaimerText,
  moneyLabel,
  summaryTotalsModel,
} from "@/lib/depreciation-format";
import { getErrorMessage } from "@/lib/error-message";
import { canViewDepreciation } from "@/lib/menu-access";
import { useSession } from "@/store/auth";
import {
  fontFamilies,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

/**
 * Statuses whose depreciation is frozen (`depreciation_stopped_at`).
 */
const FROZEN_STATUSES = new Set(["retired", "lost"]);

function DisclaimerBanner({ text }: { text: string }) {
  const { colors } = useTheme();

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`Catatan penting. ${text}`}
      style={[
        styles.banner,
        { backgroundColor: colors.infoBg, borderColor: colors.infoBorder },
      ]}
    >
      <Text style={styles.bannerIcon}>ℹ</Text>
      <View style={styles.bannerCopy}>
        <Text
          style={[
            typography.bodySm,
            styles.bannerTitle,
            { color: colors.info },
          ]}
        >
          Estimasi Manajerial, Bukan Laporan Resmi
        </Text>
        <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
          {text}
        </Text>
      </View>
    </View>
  );
}

function TotalsCard({ summary }: { summary: DepreciationSummaryResponse }) {
  const { colors } = useTheme();
  const totals = summaryTotalsModel(summary);

  return (
    <View
      accessible
      accessibilityLabel={`Total nilai buku ${totals.bookValue}. Total nilai perolehan ${totals.acquisitionCost}. Total akumulasi penyusutan ${totals.accumulated}. ${totals.assetCountLabel}. ${totals.asOfLabel}.`}
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.rowBetween}>
        <Text style={[typography.bodySm, { color: colors.textMuted }]}>
          Total Nilai Buku
        </Text>
        <Text style={[typography.mono, { color: colors.secondary }]}>
          Straight-Line
        </Text>
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[styles.heroValue, tabularNums, { color: colors.textPrimary }]}
      >
        {totals.bookValue}
      </Text>
      <View style={[styles.rowBetween, styles.wrap]}>
        <Text
          style={[
            typography.bodySm,
            tabularNums,
            { color: colors.textSecondary },
          ]}
        >
          Perolehan: {totals.acquisitionCost}
        </Text>
        <Text
          style={[
            typography.bodySm,
            tabularNums,
            { color: colors.textSecondary },
          ]}
        >
          Akumulasi: {totals.accumulated}
        </Text>
      </View>
      <Text
        style={[typography.caption, tabularNums, { color: colors.textMuted }]}
      >
        {totals.assetCountLabel} • {totals.asOfLabel}
      </Text>
    </View>
  );
}

function OfficeRow({ office }: { office: OfficeDepreciationSummary }) {
  const { colors } = useTheme();
  const bookValue = moneyLabel(office.total_book_value);
  const acquisition = moneyLabel(office.total_acquisition_cost);
  const accumulated = accumulatedLabel(office.total_accumulated_depreciation);

  return (
    <View
      accessible
      accessibilityLabel={`${office.office_name}, kode ${office.office_code}, ${office.asset_count} aset. Nilai buku ${bookValue}. Perolehan ${acquisition}. Akumulasi ${accumulated}.`}
      style={[
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.rowBetween}>
        <View style={styles.rowTitle}>
          <Text
            numberOfLines={1}
            style={[styles.name, { color: colors.textPrimary }]}
          >
            {office.office_name}
          </Text>
          <Text
            numberOfLines={1}
            style={[typography.mono, { color: colors.textMuted }]}
          >
            {office.office_code} • {office.asset_count} aset
          </Text>
        </View>
        <Text style={[styles.value, tabularNums, { color: colors.primary }]}>
          {bookValue}
        </Text>
      </View>
      <Text
        style={[
          typography.caption,
          tabularNums,
          { color: colors.textSecondary },
        ]}
      >
        Perolehan {acquisition} • Akumulasi {accumulated}
      </Text>
    </View>
  );
}

function AssetRow({ asset }: { asset: AssetDepreciationItem }) {
  const { colors } = useTheme();
  const bookValue = moneyLabel(asset.current_book_value);
  const acquisition = moneyLabel(asset.purchase_price);
  const accumulated = accumulatedLabel(asset.accumulated_depreciation);

  const frozen = FROZEN_STATUSES.has(asset.operational_status);
  const status = operationalStatusBadge(asset.operational_status);
  const note = !asset.is_depreciable
    ? "Tidak disusutkan"
    : frozen
      ? "Penyusutan dihentikan"
      : null;

  return (
    <View
      accessible
      accessibilityLabel={`${asset.asset_name}, kode ${asset.asset_code}, milik ${asset.home_office_name}. Nilai buku ${bookValue}. Perolehan ${acquisition}. Akumulasi ${accumulated}.${note ? ` ${note}.` : ""}`}
      style={[
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.rowBetween}>
        <View style={styles.rowTitle}>
          <Text
            numberOfLines={2}
            style={[styles.name, { color: colors.textPrimary }]}
          >
            {asset.asset_name}
          </Text>
          <Text
            numberOfLines={1}
            style={[typography.mono, { color: colors.textMuted }]}
          >
            {asset.asset_code} • {asset.home_office_name}
          </Text>
        </View>
        <Text style={[styles.value, tabularNums, { color: colors.primary }]}>
          {bookValue}
        </Text>
      </View>
      <Text
        style={[
          typography.caption,
          tabularNums,
          { color: colors.textSecondary },
        ]}
      >
        Perolehan {acquisition} • Akumulasi {accumulated}
      </Text>
      {note ? (
        <View style={styles.badgeRow}>
          {frozen ? (
            <AssetBadge
              label={status.label}
              color={status.color}
              bg={status.bg}
              border={status.border}
            />
          ) : null}
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {note}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Depreciation Overview (module 07, task 2.2), opened from Menu/More.
 *
 * Totals and the per-office breakdown come from the first page and always
 * cover every asset in the actor's scope; per-asset rows page in as the list
 * scrolls. Office-scoped roles only receive their own office from the API.
 */
export default function DepreciationOverviewScreen() {
  const session = useSession();
  const { colors } = useTheme();

  const allowed = session ? canViewDepreciation(session.role) : false;
  const companyId = session?.companyId ?? null;
  const summaryQuery = useDepreciationSummary(companyId, null, allowed);

  const assets = useMemo(
    () => summaryQuery.data?.pages.flatMap((page) => page.assets) ?? [],
    [summaryQuery.data],
  );

  if (!session) return null;

  if (!allowed || !companyId) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <EntitlementLockBanner
          tone="permission"
          title="Ringkasan Penyusutan Terkunci"
          message={
            companyId
              ? "Ringkasan penyusutan hanya tersedia untuk Company Owner, Company Admin, Office Admin, dan Inventory Manager."
              : "Akun ini tidak terhubung ke perusahaan mana pun."
          }
          actionLabel="Kembali"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const summary = summaryQuery.data?.pages[0] ?? null;
  const disclaimer = disclaimerText(summary?.disclaimer);

  if (summaryQuery.isPending) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <DisclaimerBanner text={disclaimer} />
        <LoadingState rows={4} label="Memuat ringkasan penyusutan" />
      </View>
    );
  }

  if (summaryQuery.isError && !summary) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <DisclaimerBanner text={disclaimer} />
        <ErrorState
          title="Gagal Memuat Ringkasan Penyusutan"
          message={getErrorMessage(
            summaryQuery.error,
            "Ringkasan penyusutan gagal dimuat.",
          )}
          onRetry={() => void summaryQuery.refetch()}
          retrying={summaryQuery.isRefetching}
        />
      </View>
    );
  }

  const header = (
    <View style={styles.header}>
      <DisclaimerBanner text={disclaimer} />
      {summary ? <TotalsCard summary={summary} /> : null}

      {summary && summary.by_office.length > 0 ? (
        <View style={styles.section}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Per Kantor Pemilik
          </Text>
          {summary.by_office.map((office) => (
            <OfficeRow key={office.office_id} office={office} />
          ))}
        </View>
      ) : null}

      {assets.length > 0 ? (
        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Per Aset
        </Text>
      ) : null}
    </View>
  );

  const listErrorWithData =
    assets.length > 0 &&
    (summaryQuery.isFetchNextPageError || summaryQuery.isRefetchError);

  const footer = summaryQuery.isFetchingNextPage ? (
    <View style={styles.footer}>
      <ActivityIndicator
        accessibilityLabel="Memuat aset lainnya"
        color={colors.primary}
      />
    </View>
  ) : listErrorWithData ? (
    <View style={styles.footer}>
      <FormMessage
        message={getErrorMessage(
          summaryQuery.error,
          "Sebagian ringkasan gagal dimuat.",
        )}
      />
      <Button
        label={
          summaryQuery.isFetchNextPageError ? "Muat Ulang Halaman" : "Coba Lagi"
        }
        variant="outline"
        size="sm"
        loading={summaryQuery.isFetching}
        onPress={() => {
          if (summaryQuery.isFetchNextPageError)
            void summaryQuery.fetchNextPage();
          else void summaryQuery.refetch();
        }}
      />
    </View>
  ) : assets.length > 0 &&
    !summaryQuery.hasNextPage &&
    !summaryQuery.isFetching ? (
    <View style={styles.footer}>
      <Text
        style={[typography.caption, tabularNums, { color: colors.textMuted }]}
      >
        Menampilkan semua {assets.length} aset
      </Text>
    </View>
  ) : null;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <FlatList<AssetDepreciationItem>
        data={assets}
        keyExtractor={(item) => item.asset_id}
        renderItem={({ item }) => <AssetRow asset={item} />}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <EmptyState
            icon="📉"
            title="Belum Ada Aset untuk Disusutkan"
            description="Ringkasan penyusutan muncul setelah aset dengan harga perolehan dicatat."
            actionLabel="Lihat Daftar Aset"
            onAction={() => router.navigate("/(app)/(tabs)/assets")}
          />
        }
        ListFooterComponent={footer ?? undefined}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (
            summaryQuery.hasNextPage &&
            !summaryQuery.isFetchingNextPage &&
            !summaryQuery.isFetching
          ) {
            void summaryQuery.fetchNextPage();
          }
        }}
        refreshControl={
          <RefreshControl
            refreshing={
              summaryQuery.isRefetching && !summaryQuery.isFetchingNextPage
            }
            onRefresh={() => void summaryQuery.refetch()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      />
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  fallback: {
    flex: 1,
    gap: spacing.lg,
    padding: spacing.lg,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
  },
  header: {
    gap: spacing.lg,
    marginBottom: spacing.md,
  },
  section: {
    gap: spacing.sm,
  },
  banner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  bannerIcon: {
    fontSize: 16,
    lineHeight: 20,
  },
  bannerCopy: {
    flex: 1,
    gap: 2,
  },
  bannerTitle: {
    fontFamily: fontFamilies.bodySemi,
    fontWeight: "600",
  },
  card: {
    gap: spacing.xs,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  heroValue: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: "800",
    fontFamily: fontFamilies.displayExtra,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  wrap: {
    flexWrap: "wrap",
  },
  row: {
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: 14,
  },
  rowTitle: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fontFamilies.bodyBold,
  },
  value: {
    flexShrink: 0,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    fontFamily: fontFamilies.bodyBold,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: 2,
  },
  separator: {
    height: spacing.md,
  },
  footer: {
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.lg,
  },
});
