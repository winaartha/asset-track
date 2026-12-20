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

import {
  FilterChipRow,
  type FilterChipOption,
} from "@/components/assets/filter-chip-row";
import { FormMessage } from "@/components/auth/form-message";
import { BorrowingCard } from "@/components/borrowings/borrowing-card";
import { BorrowingTabBar } from "@/components/borrowings/borrowing-tab-bar";
import {
  Button,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
  TextField,
} from "@/components/ui";
import { useBorrowingList } from "@/hooks/use-borrowings";
import { useSubscriptionState } from "@/hooks/use-subscription";
import { useTheme } from "@/hooks/use-theme";
import type { BorrowingSummaryResponse } from "@/lib/api";
import {
  BORROWING_TABS,
  borrowingDetailTarget,
  borrowingErrorText,
  borrowingLockFromSubscription,
  borrowingStatusFilterLabel,
  borrowingStatusFilters,
  canUseBorrowings,
  defaultBorrowingStatusFilter,
  initialBorrowingFilters,
  type BorrowingListFilters,
  type BorrowingStatusFilter,
  type BorrowingTabKey,
} from "@/lib/borrowing-format";
import { ApiError } from "@/lib/api-error";
import { getErrorMessage } from "@/lib/error-message";
import type { Session } from "@/lib/session";
import { useSession } from "@/store/auth";
import { spacing, tabularNums, typography } from "@/theme/tokens";

const EMPTY_COPY: Record<
  BorrowingTabKey,
  { title: string; description: string }
> = {
  incoming: {
    title: "Belum Ada Permintaan Masuk",
    description:
      "Permintaan kantor lain untuk meminjam aset kantor Anda akan muncul di sini.",
  },
  outgoing: {
    title: "Belum Ada Permintaan Keluar",
    description:
      "Ajukan peminjaman aset dari kantor lain untuk kebutuhan kantor Anda.",
  },
  active: {
    title: "Tidak Ada Peminjaman Aktif",
    description:
      "Peminjaman dengan status ini belum ada. Pilih status lain atau periksa tab Riwayat.",
  },
  history: {
    title: "Riwayat Masih Kosong",
    description:
      "Peminjaman yang selesai, ditolak, dibatalkan, atau kedaluwarsa akan tercatat di sini.",
  },
};

function listErrorText(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const mapped = borrowingErrorText(error);
    if (mapped) return mapped;
  }

  return getErrorMessage(error, fallback);
}

/**
 * Borrowing tab (module 08, task 3.1): Masuk / Keluar / Aktif / Riwayat with
 * server-side status filters, search, infinite scroll, the transaction status
 * badges, and the Free Tier / Soft Lock paywall on new requests. Existing
 * requests stay readable while creation is locked.
 */
export default function BorrowingsScreen() {
  const session = useSession();
  if (!session) return null;

  return <BorrowingListScreen session={session} />;
}

function BorrowingListScreen({ session }: { session: Session }) {
  const { colors } = useTheme();
  const companyId = session.companyId;
  const allowed = canUseBorrowings(session.role);

  const [draftSearch, setDraftSearch] = useState("");
  const [filters, setFilters] = useState<BorrowingListFilters>(() =>
    initialBorrowingFilters(),
  );

  const list = useBorrowingList(companyId, filters, allowed);
  const subscriptionQuery = useSubscriptionState(
    companyId,
    Boolean(companyId) && allowed,
  );

  const lock = useMemo(
    () => borrowingLockFromSubscription(subscriptionQuery.data),
    [subscriptionQuery.data],
  );

  const borrowings = useMemo(
    () => list.data?.pages.flatMap((page) => page.items) ?? [],
    [list.data],
  );

  const statusOptions = useMemo<
    readonly FilterChipOption<BorrowingStatusFilter>[]
  >(
    () =>
      borrowingStatusFilters(filters.tab).map((value) => ({
        value,
        label: borrowingStatusFilterLabel(value),
      })),
    [filters.tab],
  );

  if (!companyId || !allowed) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <EntitlementLockBanner
          tone="permission"
          title="Peminjaman Tidak Tersedia"
          message={
            companyId
              ? "Role Anda tidak memiliki akses ke peminjaman antarkantor."
              : "Akun ini tidak terhubung ke perusahaan mana pun."
          }
        />
      </View>
    );
  }

  const searching = filters.search.trim().length > 0;
  const total = list.data?.pages[0]?.total ?? 0;
  const summary = list.isPending
    ? "Memuat daftar peminjaman…"
    : list.isError && borrowings.length === 0
      ? "Daftar peminjaman gagal dimuat"
      : `${total} permintaan`;

  const changeTab = (tab: BorrowingTabKey) => {
    setFilters((current) => ({
      ...current,
      tab,
      status: defaultBorrowingStatusFilter(tab),
    }));
  };

  const applySearch = () => {
    setFilters((current) => ({ ...current, search: draftSearch.trim() }));
  };

  const clearSearch = () => {
    setDraftSearch("");
    setFilters((current) => ({ ...current, search: "" }));
  };

  const openSubscription = () => router.push("/(app)/subscription");
  const openCreate = () => {
    if (lock.locked) return;
    router.push("/(app)/borrowings/new");
  };

  const emptyCopy = EMPTY_COPY[filters.tab];
  const emptyState = list.isPending ? (
    <LoadingState rows={4} label="Memuat daftar peminjaman" />
  ) : list.isError ? (
    <ErrorState
      title="Gagal Memuat Peminjaman"
      message={listErrorText(list.error, "Daftar peminjaman gagal dimuat.")}
      onRetry={() => void list.refetch()}
      retrying={list.isRefetching}
    />
  ) : (
    <EmptyState
      icon="🔄"
      title={searching ? "Tidak Ada yang Cocok" : emptyCopy.title}
      description={
        searching
          ? "Tidak ada permintaan yang cocok dengan pencarian ini."
          : emptyCopy.description
      }
      actionLabel={
        searching
          ? "Hapus Pencarian"
          : filters.tab === "outgoing"
            ? lock.locked
              ? "Lihat Langganan"
              : "+ Ajukan Peminjaman"
            : undefined
      }
      onAction={
        searching
          ? clearSearch
          : filters.tab === "outgoing"
            ? lock.locked
              ? openSubscription
              : openCreate
            : undefined
      }
    />
  );

  const listErrorWithData =
    borrowings.length > 0 && (list.isFetchNextPageError || list.isRefetchError);

  const footer = list.isFetchingNextPage ? (
    <View style={styles.footer}>
      <ActivityIndicator
        accessibilityLabel="Memuat peminjaman lainnya"
        color={colors.primary}
      />
    </View>
  ) : listErrorWithData ? (
    <View style={styles.footer}>
      <FormMessage
        message={listErrorText(
          list.error,
          "Sebagian daftar peminjaman gagal dimuat.",
        )}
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
  ) : borrowings.length > 0 && !list.hasNextPage && !list.isFetching ? (
    <View style={styles.footer}>
      <Text
        style={[
          typography.caption,
          tabularNums,
          styles.endText,
          { color: colors.textMuted },
        ]}
      >
        Semua permintaan sudah ditampilkan
      </Text>
    </View>
  ) : null;

  const header = (
    <View style={styles.header}>
      <View style={styles.heading}>
        <View style={styles.headingCopy}>
          <Text style={[typography.h1, { color: colors.textPrimary }]}>
            Peminjaman
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[
              typography.bodySm,
              tabularNums,
              { color: colors.textSecondary },
            ]}
          >
            {summary}
          </Text>
        </View>

        <Button
          label="+ Ajukan"
          size="sm"
          disabled={lock.locked}
          onPress={openCreate}
          accessibilityHint="Membuka formulir pengajuan peminjaman"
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

      <BorrowingTabBar
        tabs={BORROWING_TABS}
        value={filters.tab}
        onChange={changeTab}
      />

      <TextField
        label="Cari peminjaman"
        value={draftSearch}
        onChangeText={setDraftSearch}
        onSubmitEditing={applySearch}
        placeholder="Kode permintaan atau nama kantor"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        hint="Tekan enter untuk mencari."
      />

      <FilterChipRow
        label="Status"
        options={statusOptions}
        value={filters.status}
        onChange={(status) => setFilters((current) => ({ ...current, status }))}
      />
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <FlatList<BorrowingSummaryResponse>
        data={borrowings}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <BorrowingCard
            borrowing={item}
            onPress={() => router.push(borrowingDetailTarget(item.id))}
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
          if (
            list.hasNextPage &&
            !list.isFetchingNextPage &&
            !list.isFetching
          ) {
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
