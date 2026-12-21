import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { AssetCard } from "@/components/assets/asset-card";
import { FormMessage } from "@/components/auth/form-message";
import {
  ActiveFilterPills,
  Button,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  FilterOverlayModal,
  FilterTriggerButton,
  LoadingState,
  SearchField,
  type ActiveFilterPill,
  type FilterOverlayOption,
  type FilterOverlaySection,
} from "@/components/ui";
import {
  useAssetCategories,
  useAssetList,
  useAssetOffices,
} from "@/hooks/use-assets";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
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

const CONDITION_OPTIONS: readonly FilterOverlayOption[] = [
  { value: "all", label: "Semua" },
  ...ASSET_CONDITION_KEYS.map((key) => ({
    value: key,
    label: conditionBadge(key).label,
  })),
];

const STATUS_OPTIONS: readonly FilterOverlayOption[] = [
  { value: "all", label: "Semua" },
  ...ASSET_STATUS_KEYS.map((key) => ({
    value: key,
    label: operationalStatusBadge(key).label,
  })),
];

/** Asset List tab: search, role-scoped filters, and infinite pagination. */
export default function AssetsScreen() {
  const session = useSession();

  if (!session) return null;

  return <AssetListScreen session={session} />;
}

function AssetListScreen({ session }: { session: Session }) {
  const { colors } = useTheme();
  const companyId = session.companyId;

  const [searchText, setSearchText] = useState("");
  const debouncedSearch = useDebouncedValue(searchText, 350);
  const [filters, setFilters] = useState<AssetFilters>({ ...EMPTY_ASSET_FILTERS });
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftModalFilters, setDraftModalFilters] = useState<AssetFilters>({
    ...EMPTY_ASSET_FILTERS,
  });

  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    setFilters((current) =>
      current.search === trimmed ? current : { ...current, search: trimmed },
    );
  }, [debouncedSearch]);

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

  const officeOptions = useMemo<readonly FilterOverlayOption[]>(
    () => [
      { value: "all", label: "Semua" },
      ...(officesQuery.data ?? []).map((office) => ({
        value: office.id,
        label: office.name,
      })),
    ],
    [officesQuery.data],
  );

  const categoryOptions = useMemo<readonly FilterOverlayOption[]>(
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
  const categoryFilterCount =
    (filters.homeOfficeId ? 1 : 0) +
    (filters.categoryId ? 1 : 0) +
    (filters.condition ? 1 : 0) +
    (filters.status ? 1 : 0);
  const hasFilters = hasActiveAssetFilters(filters);
  const total = list.data?.pages[0]?.total ?? 0;

  const summary = list.isPending
    ? "Memuat daftar aset…"
    : list.isError && assets.length === 0
      ? "Daftar aset gagal dimuat"
      : hasFilters
        ? `${total} aset cocok dengan filter`
        : `${total} aset terdaftar`;

  const resetFilters = () => {
    setSearchText("");
    setFilters({ ...EMPTY_ASSET_FILTERS });
  };

  const openFilterModal = () => {
    setDraftModalFilters({ ...filters });
    setFilterOpen(true);
  };

  const applyFilterModal = () => {
    setFilters((current) => ({
      ...draftModalFilters,
      search: current.search,
    }));
    setFilterOpen(false);
  };

  const resetCategoryFilters = () => {
    setDraftModalFilters((current) => ({
      ...EMPTY_ASSET_FILTERS,
      search: current.search,
    }));
    setFilters((current) => ({
      ...EMPTY_ASSET_FILTERS,
      search: current.search,
    }));
    setFilterOpen(false);
  };

  const filterSections: FilterOverlaySection[] = [
    ...(canFilterByOffice
      ? [
          {
            key: "office",
            title: "Kantor",
            options: officeOptions,
            value: draftModalFilters.homeOfficeId ?? "all",
            onChange: (value: string) =>
              setDraftModalFilters((current) => ({
                ...current,
                homeOfficeId: value === "all" ? null : value,
              })),
          },
        ]
      : []),
    {
      key: "category",
      title: "Kategori Aset",
      options: categoryOptions,
      value: draftModalFilters.categoryId ?? "all",
      onChange: (value: string) =>
        setDraftModalFilters((current) => ({
          ...current,
          categoryId: value === "all" ? null : value,
        })),
    },
    {
      key: "condition",
      title: "Kondisi",
      options: CONDITION_OPTIONS,
      value: draftModalFilters.condition ?? "all",
      onChange: (value: string) =>
        setDraftModalFilters((current) => ({
          ...current,
          condition: value === "all" ? null : (value as AssetConditionKey),
        })),
    },
    {
      key: "status",
      title: "Status Operasional",
      options: STATUS_OPTIONS,
      value: draftModalFilters.status ?? "all",
      onChange: (value: string) =>
        setDraftModalFilters((current) => ({
          ...current,
          status: value === "all" ? null : (value as AssetStatusKey),
        })),
    },
  ];

  const activePills: ActiveFilterPill[] = [];
  if (filters.homeOfficeId) {
    const label =
      officeOptions.find((o) => o.value === filters.homeOfficeId)?.label ?? "Kantor";
    activePills.push({
      key: "office",
      label: `Kantor: ${label}`,
      onRemove: () => setFilters((current) => ({ ...current, homeOfficeId: null })),
    });
  }
  if (filters.categoryId) {
    const label =
      categoryOptions.find((c) => c.value === filters.categoryId)?.label ?? "Kategori";
    activePills.push({
      key: "category",
      label: `Kategori: ${label}`,
      onRemove: () => setFilters((current) => ({ ...current, categoryId: null })),
    });
  }
  if (filters.condition) {
    activePills.push({
      key: "condition",
      label: `Kondisi: ${conditionBadge(filters.condition).label}`,
      onRemove: () => setFilters((current) => ({ ...current, condition: null })),
    });
  }
  if (filters.status) {
    activePills.push({
      key: "status",
      label: `Status: ${operationalStatusBadge(filters.status).label}`,
      onRemove: () => setFilters((current) => ({ ...current, status: null })),
    });
  }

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
      icon="cube-outline"
      title={hasFilters ? "Tidak Ada Aset yang Cocok" : "Belum Ada Aset Terdaftar"}
      description={
        hasFilters
          ? "Tidak ada aset yang cocok. Reset filter untuk melihat semua aset."
          : lock.locked
            ? "Aset lama tetap bisa dibaca. Paket saat ini membatasi penambahan aset baru."
            : "Catat aset pertama untuk memantau kondisi dan penyusutannya."
      }
      actionLabel={
        hasFilters ? "Reset Filter" : lock.locked ? "Lihat Langganan" : "Tambah Aset"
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
          label="Tambah"
          icon="add"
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

      <View style={styles.searchRow}>
        <View style={styles.searchField}>
          <SearchField
            label="Cari aset"
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Nama, kode, atau nomor seri"
          />
        </View>
        <FilterTriggerButton
          activeCount={categoryFilterCount}
          onPress={openFilterModal}
        />
      </View>

      <ActiveFilterPills
        pills={activePills}
        onResetAll={resetCategoryFilters}
      />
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

      <FilterOverlayModal
        visible={filterOpen}
        title="Filter Aset"
        sections={filterSections}
        onApply={applyFilterModal}
        onReset={resetCategoryFilters}
        onClose={() => setFilterOpen(false)}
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
  searchRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
  },
  searchField: {
    flex: 1,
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
