import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { Badge } from "@/components/subscription/badge";
import { Button, EmptyState, ErrorState, LoadingState, SearchField } from "@/components/ui";
import { ChoiceChips } from "@/components/users/choice-chips";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useTheme } from "@/hooks/use-theme";
import { useCompanyList, type CompanyListFilters } from "@/hooks/use-super-admin";
import type { SuperAdminCompanySummary } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-message";
import { companyStatusBadge, COMPANY_STATUS_FILTERS, companyTierBadge, PLAN_FILTERS, type CompanyStatusFilter } from "@/lib/super-admin-format";
import { formatDate } from "@/lib/subscription-format";
import {
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

const DEFAULT_FILTERS: CompanyListFilters = {
  search: "",
  status: "all",
  plan_code: "all",
};

/** Super Admin tenant list. Only company metadata is shown. */
export default function CompaniesScreen() {
  const { colors } = useTheme();
  const [searchText, setSearchText] = useState("");
  const debouncedSearch = useDebouncedValue(searchText, 350);
  const [filters, setFilters] = useState<CompanyListFilters>(DEFAULT_FILTERS);

  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    setFilters((current) =>
      current.search === trimmed ? current : { ...current, search: trimmed },
    );
  }, [debouncedSearch]);

  const companiesQuery = useCompanyList(filters);
  const [hasLoaded, setHasLoaded] = useState(false);
  const companies = companiesQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const total = companiesQuery.data?.pages[0]?.total ?? 0;
  const filtersActive =
    filters.search.length > 0 || filters.status !== "all" || filters.plan_code !== "all";

  useEffect(() => {
    if (companiesQuery.isSuccess) {
      setHasLoaded(true);
    }
  }, [companiesQuery.isSuccess]);

  const resetFilters = () => {
    setSearchText("");
    setFilters(DEFAULT_FILTERS);
  };

  const header = (
    <View style={styles.header}>
      <View style={styles.heading}>
        <Text style={[typography.h1, { color: colors.textPrimary }]}>Perusahaan Tenant</Text>
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Status langganan semua perusahaan. Data operasional tidak ditampilkan.
        </Text>
      </View>

      <Button
        label="Kelola Paket Langganan"
        onPress={() => router.push("/(super-admin)/plans")}
        variant="outline"
        accessibilityHint="Membuka editor konfigurasi paket Free, Pro, dan Enterprise"
      />

      <SearchField
        label="Cari perusahaan"
        placeholder="Nama atau email"
        value={searchText}
        onChangeText={setSearchText}
      />

      <ChoiceChips
        label="Status perusahaan"
        options={COMPANY_STATUS_FILTERS}
        value={filters.status}
        onChange={(status: CompanyStatusFilter) => setFilters((current) => ({ ...current, status }))}
      />

      <ChoiceChips
        label="Paket"
        options={PLAN_FILTERS}
        value={filters.plan_code}
        onChange={(plan_code) => setFilters((current) => ({ ...current, plan_code }))}
      />

      {filtersActive ? (
        <Button label="Reset Filter" onPress={resetFilters} variant="ghost" size="sm" />
      ) : null}

      {!companiesQuery.isPending && !companiesQuery.isError ? (
        <Text style={[typography.caption, tabularNums, { color: colors.textMuted }]}>
          {companies.length} dari {total} perusahaan
        </Text>
      ) : null}
    </View>
  );

  let listEmpty: ReactNode;

  if (companiesQuery.isPending) {
    listEmpty = <LoadingState rows={3} label="Memuat daftar perusahaan" />;
  } else if (companiesQuery.isError) {
    listEmpty = (
      <ErrorState
        title="Daftar perusahaan gagal dimuat"
        message={getErrorMessage(companiesQuery.error, "Data perusahaan belum dapat ditampilkan.")}
        onRetry={() => void companiesQuery.refetch()}
        retrying={companiesQuery.isFetching}
      />
    );
  } else {
    listEmpty = (
      <EmptyState
        icon="business-outline"
        title={filtersActive ? "Tidak ada perusahaan yang cocok" : "Belum ada perusahaan"}
        description={
          filtersActive
            ? "Ubah kata kunci atau filter di atas untuk melihat perusahaan lain."
            : "Perusahaan yang mendaftar muncul di sini dengan status langganannya."
        }
      />
    );
  }

  let body: ReactNode;

  if (!hasLoaded && !filtersActive && companiesQuery.isPending) {
    body = (
      <View style={styles.state}>
        <LoadingState rows={5} label="Memuat daftar perusahaan" />
      </View>
    );
  } else if (!hasLoaded && !filtersActive && companiesQuery.isError && companies.length === 0) {
    body = (
      <View style={styles.state}>
        <ErrorState
          title="Daftar perusahaan gagal dimuat"
          message={getErrorMessage(companiesQuery.error, "Data perusahaan belum dapat ditampilkan.")}
          onRetry={() => void companiesQuery.refetch()}
          retrying={companiesQuery.isFetching}
        />
      </View>
    );
  } else {
    body = (
      <FlatList
        data={companies}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <CompanyRow
            company={item}
            onPress={() =>
              router.push({
                pathname: "/(super-admin)/companies/[id]",
                params: { id: item.id },
              })
            }
          />
        )}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={
          companiesQuery.hasNextPage ? (
            <Button
              label={companiesQuery.isFetchingNextPage ? "Memuat…" : "Muat Lebih Banyak"}
              onPress={() => void companiesQuery.fetchNextPage()}
              variant="outline"
              loading={companiesQuery.isFetchingNextPage}
              disabled={companiesQuery.isFetchingNextPage}
              style={styles.footerButton}
            />
          ) : undefined
        }
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
      />
    );
  }

  return <View style={[styles.screen, { backgroundColor: colors.background }]}>{body}</View>;
}

function CompanyRow({
  company,
  onPress,
}: {
  company: SuperAdminCompanySummary;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const companyBadge = companyStatusBadge(company.status);
  const tier = companyTierBadge(company.plan_code);
  const period = company.grace_period_ends_at
    ? `Masa tenggang s.d. ${formatDate(company.grace_period_ends_at)}`
    : company.current_period_end
      ? `Aktif s.d. ${formatDate(company.current_period_end)}`
      : "Belum ada periode aktif";

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${company.name}, paket ${company.plan_name}, status ${companyBadge.label}`}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      <View style={styles.rowCopy}>
        <Text style={[typography.h3, { color: colors.textPrimary }]} numberOfLines={1}>
          {company.name}
        </Text>
        <Text style={[typography.bodySm, { color: colors.textSecondary }]} numberOfLines={1}>
          {company.email}
        </Text>
        <Text style={[typography.caption, tabularNums, { color: colors.textMuted }]}>{period}</Text>
      </View>

      <View style={styles.rowBadges}>
        <Badge label={tier.label} color={tier.color} bg={tier.bg} border={tier.border} />
        <Badge
          label={companyBadge.label}
          color={companyBadge.color}
          bg={companyBadge.bg}
          border={companyBadge.border}
        />
        {company.soft_locked ? (
          <Badge label="Soft Lock" color={colors.danger} bg={colors.dangerBg} border={colors.dangerBorder} />
        ) : null}
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  list: {
    gap: spacing.sm,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  header: {
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  heading: {
    gap: spacing.xs,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
    minHeight: 72,
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
  rowBadges: {
    alignItems: "flex-end",
    gap: spacing.xs,
  },
  separator: {
    height: spacing.sm,
  },
  state: {
    flex: 1,
    justifyContent: "center",
    padding: spacing.lg,
  },
  footerButton: {
    marginTop: spacing.md,
  },
});
