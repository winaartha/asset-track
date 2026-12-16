import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { Badge } from "@/components/subscription/badge";
import { Button, EmptyState, ErrorState, LoadingState, TextField } from "@/components/ui";
import { ChoiceChips } from "@/components/users/choice-chips";
import { useTheme } from "@/hooks/use-theme";
import { useCompanyList, type CompanyListFilters } from "@/hooks/use-super-admin";
import type { SuperAdminCompanySummary } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-message";
import { companyStatusBadge, COMPANY_STATUS_FILTERS, companyTierBadge, PLAN_FILTERS, type CompanyStatusFilter } from "@/lib/super-admin-format";
import { formatDate } from "@/lib/subscription-format";
import { radii, spacing, tabularNums, typography } from "@/theme/tokens";

const DEFAULT_FILTERS: CompanyListFilters = {
  search: "",
  status: "all",
  plan_code: "all",
};

/**
 * Super Admin console — tenant list (module 04, task 3.3).
 *
 * Search, status/plan filters, pagination, and pull-to-refresh over
 * `GET /api/v1/super-admin/companies`. Only company metadata is rendered; the
 * detail screen exposes the subscription state and invoices.
 */
export default function CompaniesScreen() {
  const { colors } = useTheme();
  const [draftSearch, setDraftSearch] = useState("");
  const [filters, setFilters] = useState<CompanyListFilters>(DEFAULT_FILTERS);

  const companiesQuery = useCompanyList(filters);
  const companies = companiesQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const total = companiesQuery.data?.pages[0]?.total ?? 0;
  const filtersActive =
    filters.search.length > 0 || filters.status !== "all" || filters.plan_code !== "all";

  const applySearch = () => {
    setFilters((current) => ({ ...current, search: draftSearch.trim() }));
  };

  const resetFilters = () => {
    setDraftSearch("");
    setFilters(DEFAULT_FILTERS);
  };

  const header = (
    <View style={styles.header}>
      <View style={styles.heading}>
        <Text style={[typography.h1, { color: colors.textPrimary }]}>Perusahaan Tenant</Text>
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Pantau status langganan seluruh perusahaan penyewa. Data operasional internal tidak
          ditampilkan.
        </Text>
      </View>

      <Button
        label="Kelola Paket Langganan"
        onPress={() => router.push("/(super-admin)/plans")}
        variant="outline"
        accessibilityHint="Membuka editor konfigurasi paket Free, Pro, dan Enterprise"
      />

      <View style={styles.searchRow}>
        <TextField
          label="Cari perusahaan"
          placeholder="Nama atau email"
          value={draftSearch}
          onChangeText={setDraftSearch}
          onSubmitEditing={applySearch}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          containerStyle={styles.searchField}
        />
        <Button label="Cari" onPress={applySearch} size="sm" />
      </View>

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

      {companies.length > 0 ? (
        <Text style={[typography.caption, tabularNums, { color: colors.textMuted }]}>
          {companies.length} dari {total} perusahaan
        </Text>
      ) : null}
    </View>
  );

  let body: ReactNode;

  if (companiesQuery.isPending) {
    body = (
      <View style={styles.state}>
        <LoadingState rows={5} label="Memuat daftar perusahaan" />
      </View>
    );
  } else if (companiesQuery.isError && companies.length === 0) {
    body = (
      <View style={styles.state}>
        <ErrorState
          title="Daftar perusahaan gagal dimuat"
          message={getErrorMessage(companiesQuery.error, "Data tenant belum dapat ditampilkan.")}
          onRetry={() => void companiesQuery.refetch()}
          retrying={companiesQuery.isFetching}
        />
      </View>
    );
  } else if (companies.length === 0) {
    body = (
      <View style={styles.state}>
        <EmptyState
          icon="🏢"
          title={filtersActive ? "Tidak ada perusahaan yang cocok" : "Belum ada perusahaan"}
          description={
            filtersActive
              ? "Ubah kata kunci atau filter status/paket untuk melihat tenant lain."
              : "Perusahaan yang mendaftar akan muncul di sini beserta status langganannya."
          }
          actionLabel={filtersActive ? "Reset Filter" : undefined}
          onAction={filtersActive ? resetFilters : undefined}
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
        <Text style={[styles.chevron, { color: colors.textMuted }]}>›</Text>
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
  searchRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
  },
  searchField: {
    flex: 1,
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
  chevron: {
    fontSize: 22,
    lineHeight: 24,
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
