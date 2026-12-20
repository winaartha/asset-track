import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { AssetCard } from "@/components/assets/asset-card";
import {
  FilterChipRow,
  type FilterChipOption,
} from "@/components/assets/filter-chip-row";
import { FormMessage } from "@/components/auth/form-message";
import {
  Button,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
  TextField,
} from "@/components/ui";
import {
  useAssetCategories,
  useAssetList,
  useAssetOffices,
} from "@/hooks/use-assets";
import { useSubscriptionState } from "@/hooks/use-subscription";
import { useTheme } from "@/hooks/use-theme";
import type { AssetSummaryResponse } from "@/lib/api";
import { assetDetailTarget } from "@/lib/asset-detail";
import {
  ASSET_CONDITION_KEYS,
  ASSET_STATUS_KEYS,
  assetLockFromSubscription,
  conditionBadge,
  countActiveAssetFilters,
  EMPTY_ASSET_FILTERS,
  hasActiveAssetFilters,
  operationalStatusBadge,
  type AssetConditionKey,
  type AssetFilters,
  type AssetStatusKey,
} from "@/lib/asset-format";
import { getErrorMessage } from "@/lib/error-message";
import { canManageOffices } from "@/lib/menu-access";
import type { Session } from "@/lib/session";
import { useSession } from "@/store/auth";
import { spacing, tabularNums, typography } from "@/theme/tokens";

type ConditionFilter = "all" | AssetConditionKey;
type StatusFilter = "all" | AssetStatusKey;

const CONDITION_OPTIONS: readonly FilterChipOption<ConditionFilter>[] = [
  { value: "all", label: "Semua" },
  ...ASSET_CONDITION_KEYS.map((key) => ({
    value: key,
    label: conditionBadge(key).label,
  })),
];

const STATUS_OPTIONS: readonly FilterChipOption<StatusFilter>[] = [
  { value: "all", label: "Semua" },
  ...ASSET_STATUS_KEYS.map((key) => ({
    value: key,
    label: operationalStatusBadge(key).label,
  })),
];

/**
 * Asset List tab (module 06, task 3.1).
 *
 * Search bar, role-scoped office/category/condition/status filter chips,
 * infinite-scroll pagination via `useInfiniteQuery`, and the six mandatory UI
 * states including quota/Soft Lock handling.
 */
export default function AssetsScreen() {
  const session = useSession();

  if (!session) return null;

  return <AssetListScreen session={session} />;
}

function AssetListScreen({ session }: { session: Session }) {
  const { colors } = useTheme();
  const companyId = session.companyId;

  const [draftSearch, setDraftSearch] = useState("");
  const [filters, setFilters] = useState<AssetFilters>({ ...EMPTY_ASSET_FILTERS });

  const list = useAssetList(companyId, filters);
  // `inventory_manager` is office-scoped and cannot read the office directory;
  // the backend already limits their assets to their assigned office.
  const canFilterByOffice = canManageOffices(session.role);
  const officesQuery = useAssetOffices(companyId, canFilterByOffice);
  const categoriesQuery = useAssetCategories(companyId);
  const subscriptionQuery = useSubscriptionState(companyId, Boolean(companyId));

  const lock = useMemo(
    () => assetLockFromSubscription(subscriptionQuery.data),
    [subscriptionQuery.data],
  );

  const assets = useMemo(
    () => list.data?.pages.flatMap((page) => page.items) ?? [],
    [list.data],
  );

  const officeOptions = useMemo<readonly FilterChipOption<string>[]>(
    () => [
      { value: "all", label: "Semua" },
      ...(officesQuery.data ?? []).map((office) => ({
        value: office.id,
        label: office.name,
      })),
    ],
    [officesQuery.data],
  );

  const categoryOptions = useMemo<readonly FilterChipOption<string>[]>(
    () => [
      { value: "all", label: "Semua" },
      ...(categoriesQuery.data ?? []).map((category) => ({
        value: category.id,
        label: category.name,
      })),
    ],
    [categoriesQuery.data],
  );

  if (!companyId) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <EntitlementLockBanner
          tone="permission"
          title="Daftar Aset Tidak Tersedia"
          message="Akun ini tidak terhubung ke perusahaan mana pun."
          actionLabel="Kembali"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const activeFilterCount = countActiveAssetFilters(filters);
  const hasFilters = hasActiveAssetFilters(filters);
  const total = list.data?.pages[0]?.total ?? 0;

  const summary = list.isPending
    ? "Memuat daftar aset…"
    : list.isError && assets.length === 0
      ? "Daftar aset gagal dimuat"
      : hasFilters
        ? `${total} aset cocok dengan filter`
        : `${total} aset terdaftar`;

  const applySearch = () => {
    setFilters((current) => ({ ...current, search: draftSearch.trim() }));
  };

  const resetFilters = () => {
    setDraftSearch("");
    setFilters({ ...EMPTY_ASSET_FILTERS });
  };

  const openSubscription = () => {
    router.push("/(app)/subscription");
  };

  const openAddAsset = () => {
    if (lock.locked) return;
    router.push("/(app)/assets/new");
  };

  const emptyState = list.isPending ? (
    <LoadingState rows={4} label="Memuat daftar aset" />
  ) : list.isError ? (
    <ErrorState
      title="Gagal Memuat Data Aset"
      message={getErrorMessage(list.error, "Daftar aset gagal dimuat.")}
      onRetry={() => void list.refetch()}
      retrying={list.isRefetching}
    />
  ) : (
    <EmptyState
      icon="📦"
      title={hasFilters ? "Tidak Ada Aset yang Cocok" : "Belum Ada Aset Terdaftar"}
      description={
        hasFilters
          ? "Tidak ada aset yang cocok dengan pencarian atau filter ini. Reset filter untuk melihat aset lainnya."
          : lock.locked
            ? "Aset lama tetap dapat dibaca, tetapi penambahan aset baru sedang dibatasi oleh paket langganan."
            : "Mulai catat aset tetap kantor Anda untuk memantau kondisi dan penyusutan."
      }
      actionLabel={
        hasFilters ? "Reset Filter" : lock.locked ? "Lihat Langganan" : "+ Tambah Aset"
      }
      onAction={hasFilters ? resetFilters : lock.locked ? openSubscription : openAddAsset}
    />
  );

  const listErrorWithData =
    assets.length > 0 && (list.isFetchNextPageError || list.isRefetchError);

  const footer =
    list.isFetchingNextPage ? (
      <View style={styles.footer}>
        <ActivityIndicator
          accessibilityLabel="Memuat aset lainnya"
          color={colors.primary}
        />
      </View>
    ) : listErrorWithData ? (
      <View style={styles.footer}>
        <FormMessage
          message={getErrorMessage(list.error, "Sebagian daftar aset gagal dimuat.")}
        />
        <Button
          label={list.isFetchNextPageError ? "Muat Ulang Halaman" : "Coba Lagi"}
          variant="outline"
          size="sm"
          loading={list.isFetching}
          onPress={() => {
            if (list.isFetchNextPageError) void list.fetchNextPage();
            else void list.refetch();
          }}
        />
      </View>
    ) : assets.length > 0 && !list.hasNextPage && !list.isFetching ? (
      <View style={styles.footer}>
        <Text
          style={[
            typography.caption,
            tabularNums,
            styles.endText,
            { color: colors.textMuted },
          ]}
        >
          Semua aset sudah ditampilkan
        </Text>
      </View>
    ) : null;

  const header = (
    <View style={styles.header}>
      <View style={styles.heading}>
        <View style={styles.headingCopy}>
          <Text style={[typography.h1, { color: colors.textPrimary }]}>
            Daftar Aset
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[typography.bodySm, { color: colors.textSecondary }]}
          >
            {summary}
          </Text>
        </View>
        <Button
          label="+ Tambah"
          size="sm"
          disabled={lock.locked}
          onPress={openAddAsset}
          accessibilityHint="Membuka formulir tambah aset"
        />
      </View>

      {lock.locked ? (
        <EntitlementLockBanner
          title={lock.title}
          message={lock.message}
          actionLabel="Lihat Langganan"
          onAction={openSubscription}
        />
      ) : null}

      <TextField
        label="Cari aset"
        value={draftSearch}
        onChangeText={setDraftSearch}
        onSubmitEditing={applySearch}
        placeholder="Nama, kode, atau nomor seri"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        hint="Tekan enter untuk mencari."
      />

      <View style={styles.filters}>
        {canFilterByOffice ? (
          <FilterChipRow
            label="Kantor"
            options={officeOptions}
            value={filters.homeOfficeId ?? "all"}
            onChange={(value) =>
              setFilters((current) => ({
                ...current,
                homeOfficeId: value === "all" ? null : value,
              }))
            }
          />
        ) : null}
        <FilterChipRow
          label="Kategori"
          options={categoryOptions}
          value={filters.categoryId ?? "all"}
          onChange={(value) =>
            setFilters((current) => ({
              ...current,
              categoryId: value === "all" ? null : value,
            }))
          }
        />
        <FilterChipRow
          label="Kondisi"
          options={CONDITION_OPTIONS}
          value={filters.condition ?? "all"}
          onChange={(value) =>
            setFilters((current) => ({
              ...current,
              condition: value === "all" ? null : value,
            }))
          }
        />
        <FilterChipRow
          label="Status"
          options={STATUS_OPTIONS}
          value={filters.status ?? "all"}
          onChange={(value) =>
            setFilters((current) => ({
              ...current,
              status: value === "all" ? null : value,
            }))
          }
        />
      </View>

      {activeFilterCount > 0 ? (
        <View style={styles.filterSummary}>
          <Text
            style={[
              typography.caption,
              tabularNums,
              { color: colors.textMuted },
            ]}
          >
            {activeFilterCount} filter aktif
          </Text>
          <Button
            label="Reset filter"
            variant="ghost"
            size="sm"
            onPress={resetFilters}
          />
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <FlatList<AssetSummaryResponse>
        data={assets}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <AssetCard
            asset={item}
            onPress={() => router.push(assetDetailTarget(item.id))}
          />
        )}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header}
        ListEmptyComponent={emptyState}
        ListFooterComponent={footer ?? undefined}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage && !list.isFetching) {
            void list.fetchNextPage();
          }
        }}
        refreshControl={
          <RefreshControl
            refreshing={list.isRefetching && !list.isFetchingNextPage}
            onRefresh={() => void list.refetch()}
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
    padding: spacing.lg,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
  },
  header: {
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  headingCopy: {
    flex: 1,
    gap: 2,
  },
  filters: {
    gap: spacing.xs,
  },
  filterSummary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  separator: {
    height: spacing.md,
  },
  footer: {
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.lg,
  },
  endText: {
    textAlign: "center",
  },
});
