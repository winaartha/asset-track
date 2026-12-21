import { useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import {
  CompanyDashboardView,
  DashboardScopeSwitcher,
  DashboardShortcuts,
  OfficeDashboardView,
} from "@/components/dashboard/dashboard-views";
import { OfficeDropdown } from "@/components/dashboard/office-dropdown";
import { RoleBadge } from "@/components/users/role-badge";
import { useAssetOffices } from "@/hooks/use-assets";
import { useCompanyDashboard, useOfficeDashboard } from "@/hooks/use-dashboard";
import { useMe } from "@/hooks/use-me";
import { useTheme } from "@/hooks/use-theme";
import {
  canViewCompanyDashboard,
  defaultDashboardScope,
  type DashboardScope,
} from "@/lib/dashboard-format";
import { canManageSubscription, canViewReports } from "@/lib/menu-access";
import { useSession } from "@/store/auth";
import { radii, spacing, typography } from "@/theme/tokens";

/** Home tab. Company roles can switch to Company Dashboard; office roles see Office Dashboard only. */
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


  const officePickerOptions = useMemo(() => {
    return (officesQuery.data ?? []).map((office) => ({
      value: office.id,
      label: office.name,
    }));
  }, [officesQuery.data]);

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
      <View
        style={[
          styles.hero,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.heroCopy}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            style={[typography.h1, { color: colors.textPrimary }]}
          >
            {effectiveScope === "company"
              ? "Company Dashboard"
              : "Office Dashboard"}
          </Text>
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[typography.bodySm, { color: colors.textSecondary }]}
          >
            {officeSubtitle}
          </Text>
        </View>
        <RoleBadge role={session.role} />
      </View>

      {canSwitchScope ? (
        <View style={styles.switcherWrap}>
          <DashboardScopeSwitcher scope={effectiveScope} onChange={setScope} />

          {effectiveScope === "office" && officePickerOptions.length > 0 ? (
            <OfficeDropdown
              label="Kantor"
              options={officePickerOptions}
              value={activeOfficeId ?? ""}
              onChange={(nextId) => setSelectedOfficeId(nextId)}
            />
          ) : null}
        </View>
      ) : null}

      {effectiveScope === "company" ? (
        <CompanyDashboardView
          query={companyQuery}
          canManagePlan={canManageSubscription(session.role)}
          onShowOfficeDashboard={() => setScope("office")}
          onSelectOffice={(officeId) => {
            setSelectedOfficeId(officeId);
            setScope("office");
          }}
        />
      ) : (
        <OfficeDashboardView query={officeQuery} />
      )}

      <DashboardShortcuts showReports={canViewReports(session.role)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  hero: {
    minHeight: 92,
    flexDirection: "row",
    alignItems: "center",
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
});
