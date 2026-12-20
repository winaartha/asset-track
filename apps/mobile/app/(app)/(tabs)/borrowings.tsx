import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import { BorrowingCard } from "@/components/borrowings/borrowing-card";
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
import { borrowingDetailTarget } from "@/lib/borrowing-detail";
import {
  BORROWING_TAB_OPTIONS,
  borrowingEmptyCopy,
  borrowingLockFromSubscription,
  matchesBorrowingTab,
  type BorrowingTabKey,
} from "@/lib/borrowing-format";
import { getErrorMessage } from "@/lib/error-message";
import type { Session } from "@/lib/session";
import { useSession } from "@/store/auth";
import {
  fontFamilies,
  minTouchTarget,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

/**
 * Borrowing List & History tab (module 08, task 3.1).
 *
 * Four workflow tabs (Masuk / Keluar / Aktif / Riwayat), search bar,
 * infinite pagination scoped by `companyId`, Free Tier / Soft Lock banner
 * (keeping history readable), and the mandatory UI states.
 */
export default function BorrowingsScreen() {
  const session = useSession();

  if (!session) return null;

  return <BorrowingListScreen session={session} />;
}

function BorrowingListScreen({ session }: { session: Session }) {
  const { colors } = useTheme();
  const companyId = session.companyId;

  const [tab, setTab] = useState<BorrowingTabKey>("incoming");
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");

  const list = useBorrowingList(companyId, tab, search);
  const subscriptionQuery = useSubscriptionState(companyId, Boolean(companyId));

  const lock = useMemo(
    () => borrowingLockFromSubscription(subscriptionQuery.data),
    [subscriptionQuery.data],
  );

  const rawItems = useMemo(
    () => list.data?.pages.flatMap((page) => page.items) ?? [],
    [list.data],
  );

  const items = useMemo(
    () => rawItems.filter((item) => matchesBorrowingTab(item.status, tab)),
    [rawItems, tab],
  );

  if (!companyId) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <EntitlementLockBanner
          tone="permission"
          title="Peminjaman Tidak Tersedia"
          message="Akun ini tidak terhubung ke perusahaan mana pun."
          actionLabel="Kembali"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const hasSearch = search.trim().length > 0;
  const isClientFilteredTab = tab === "active" || tab === "history";
  const displayCount = isClientFilteredTab
    ? items.length
    : (list.data?.pages[0]?.total ?? items.length);

  const summary = list.isPending
    ? "Memuat daftar peminjaman…"
    : list.isError && items.length === 0
      ? "Daftar peminjaman gagal dimuat"
      : `${displayCount} permintaan ${
          BORROWING_TAB_OPTIONS.find((opt) => opt.value === tab)?.label.toLowerCase() ?? ""
        }`;

  const applySearch = () => {
    setSearch(draftSearch.trim());
  };

  const resetSearch = () => {
    setDraftSearch("");
    setSearch("");
  };

  const openSubscription = () => {
    router.push("/(app)/subscription");
  };

  const openCreateBorrowing = () => {
    if (lock.locked) return;
    router.push("/(app)/borrowings/new");
  };

  const emptyCopy = borrowingEmptyCopy(tab, hasSearch);

  const emptyState = list.isPending ? (
    <LoadingState rows={4} label="Memuat daftar peminjaman" />
  ) : list.isError ? (
    <ErrorState
      title="Gagal Memuat Data Peminjaman"
      message={getErrorMessage(list.error, "Daftar peminjaman gagal dimuat.")}
      onRetry={() => void list.refetch()}
      retrying={list.isRefetching}
    />
  ) : (
    <EmptyState
      icon="🔄"
      title={emptyCopy.title}
      description={emptyCopy.description}
      actionLabel={
        hasSearch
          ? "Reset Pencarian"
          : lock.locked
            ? "Lihat Langganan"
            : "+ Ajukan Peminjaman"
      }
      onAction={
        hasSearch
          ? resetSearch
          : lock.locked
            ? openSubscription
            : openCreateBorrowing
      }
    />
  );

  const listErrorWithData =
    items.length > 0 && (list.isFetchNextPageError || list.isRefetchError);

  const footer =
    list.isFetchingNextPage ? (
      <View style={styles.footer}>
        <ActivityIndicator
          accessibilityLabel="Memuat peminjaman lainnya"
          color={colors.primary}
        />
      </View>
    ) : listErrorWithData ? (
      <View style={styles.footer}>
        <FormMessage
          message={getErrorMessage(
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
    ) : items.length > 0 && !list.hasNextPage && !list.isFetching ? (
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
            style={[typography.bodySm, tabularNums, { color: colors.textSecondary }]}
          >
            {summary}
          </Text>
        </View>
        <Button
          label="+ Ajukan"
          size="sm"
          disabled={lock.locked}
          onPress={openCreateBorrowing}
          accessibilityHint="Membuka formulir pengajuan peminjaman baru"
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

      <View
        accessibilityRole="tablist"
        style={[
          styles.tabBar,
          { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
        ]}
      >
        {BORROWING_TAB_OPTIONS.map((option) => {
          const selected = option.value === tab;
          return (
            <Pressable
              key={option.value}
              onPress={() => setTab(option.value)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={[
                styles.tabButton,
                selected && {
                  backgroundColor: colors.surface,
                  borderColor: colors.primaryBorder,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.tabLabel,
                  {
                    color: selected ? colors.primary : colors.textSecondary,
                  },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <TextField
        label="Cari permintaan"
        value={draftSearch}
        onChangeText={setDraftSearch}
        onSubmitEditing={applySearch}
        placeholder="Kode request, kantor, atau alasan"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        hint="Tekan enter untuk mencari."
      />

      {hasSearch ? (
        <View style={styles.searchSummary}>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            Pencarian aktif: &ldquo;{search}&rdquo;
          </Text>
          <Button
            label="Reset"
            variant="ghost"
            size="sm"
            onPress={resetSearch}
          />
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <FlatList<BorrowingSummaryResponse>
        data={items}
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
  tabBar: {
    flexDirection: "row",
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.xs,
  },
  tabButton: {
    flex: 1,
    minHeight: minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: spacing.xs,
  },
  tabLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
  searchSummary: {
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
