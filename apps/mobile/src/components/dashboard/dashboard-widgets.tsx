import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Badge } from "@/components/subscription/badge";
import { QuotaMeter } from "@/components/subscription/quota-meter";
import { Button } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type {
  AssetActivityLogResponse,
  DashboardQuotaSummary,
} from "@/lib/api";
import {
  activityActionLabel,
  activityDateLabel,
  dashboardQuotaItems,
  visibleRecentActivities,
  type OfficeDistributionRow,
  type PendingBorrowingBannerModel,
} from "@/lib/dashboard-format";
import { tierBadge } from "@/lib/subscription-format";
import {
  fontFamilies,
  fontSizes,
  minTouchTarget,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

export type KpiCardItem = {
  key: string;
  label: string;
  value: string | number;
  accentColor?: string;
  hint?: string;
};

/** 2-column KPI grid. */
export function DashboardKpiGrid({ items }: { items: readonly KpiCardItem[] }) {
  const { colors } = useTheme();

  return (
    <View style={styles.kpiGrid}>
      {items.map((item) => (
        <View
          key={item.key}
          accessible
          accessibilityLabel={`${item.label}: ${item.value}${item.hint ? `. ${item.hint}` : ""}`}
          style={[
            styles.kpiCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {item.label}
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[
              styles.kpiValue,
              tabularNums,
              { color: item.accentColor ?? colors.textPrimary },
            ]}
          >
            {item.value}
          </Text>
          {item.hint ? (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {item.hint}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** Pending borrowing / approval card. */
export function PendingBorrowingCard({
  model,
  onReview,
  onSecondary,
  secondaryLabel,
}: {
  model: PendingBorrowingBannerModel;
  onReview: () => void;
  onSecondary?: () => void;
  secondaryLabel?: string;
}) {
  const { colors } = useTheme();

  const badgeColors =
    model.badgeTone === "danger"
      ? {
          color: colors.danger,
          bg: colors.dangerBg,
          border: colors.dangerBorder,
        }
      : model.badgeTone === "warning"
        ? {
            color: colors.warning,
            bg: colors.warningBg,
            border: colors.warningBorder,
          }
        : {
            color: colors.success,
            bg: colors.successBg,
            border: colors.successBorder,
          };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.cardHeaderRow}>
        <Text
          style={[typography.h3, styles.flexTitle, { color: colors.textPrimary }]}
        >
          {model.title}
        </Text>
        <Badge
          label={model.badgeLabel}
          color={badgeColors.color}
          bg={badgeColors.bg}
          border={badgeColors.border}
        />
      </View>

      <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
        {model.description}
      </Text>

      <View style={styles.cardActions}>
        <Button
          label={model.totalAttention > 0 ? "Tinjau" : "Buka Peminjaman"}
          variant={model.totalAttention > 0 ? "primary" : "outline"}
          size="sm"
          onPress={onReview}
          style={styles.flexButton}
        />
        {onSecondary && secondaryLabel ? (
          <Button
            label={secondaryLabel}
            variant="outline"
            size="sm"
            onPress={onSecondary}
          />
        ) : null}
      </View>
    </View>
  );
}

/** Book value summary card with official depreciation disclaimer. */
export function BookValueSummaryCard({
  title,
  bookValue,
  acquisitionCost,
  accumulatedDepreciation,
  disclaimer,
  onOpenDepreciation,
}: {
  title: string;
  bookValue: string;
  acquisitionCost?: string;
  accumulatedDepreciation?: string;
  disclaimer: string;
  onOpenDepreciation: () => void;
}) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.cardHeaderRow}>
        <Text
          style={[typography.h3, styles.flexTitle, { color: colors.textPrimary }]}
        >
          {title}
        </Text>
        <Button
          label="Rincian"
          variant="outline"
          size="sm"
          onPress={onOpenDepreciation}
        />
      </View>

      <View style={styles.bookValueHero}>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          TOTAL NILAI BUKU SAAT INI
        </Text>
        <Text
          style={[
            typography.h1,
            tabularNums,
            { color: colors.primary },
          ]}
        >
          {bookValue}
        </Text>
      </View>

      {acquisitionCost || accumulatedDepreciation ? (
        <View style={[styles.dividerRow, { borderTopColor: colors.border }]}>
          {acquisitionCost ? (
            <View style={styles.metricCol}>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Nilai Perolehan
              </Text>
              <Text
                style={[
                  typography.bodySm,
                  tabularNums,
                  { color: colors.textPrimary },
                ]}
              >
                {acquisitionCost}
              </Text>
            </View>
          ) : null}
          {accumulatedDepreciation ? (
            <View style={styles.metricCol}>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Akumulasi Penyusutan
              </Text>
              <Text
                style={[
                  typography.bodySm,
                  tabularNums,
                  { color: colors.warning },
                ]}
              >
                {accumulatedDepreciation}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <Text style={[typography.caption, { color: colors.textMuted }]}>
        * {disclaimer}
      </Text>
    </View>
  );
}

/** Office asset distribution horizontal bars on Company Dashboard. */
export function OfficeDistributionCard({
  rows,
  onSelectOffice,
}: {
  rows: readonly OfficeDistributionRow[];
  onSelectOffice: (officeId: string) => void;
}) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.cardHeaderRow}>
        <Text
          style={[typography.h3, styles.flexTitle, { color: colors.textPrimary }]}
        >
          Distribusi Aset per Kantor
        </Text>
        <Text style={[typography.caption, tabularNums, { color: colors.textMuted }]}>
          {rows.length} kantor
        </Text>
      </View>

      {rows.length === 0 ? (
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Belum ada kantor aktif yang terdaftar.
        </Text>
      ) : (
        <View style={styles.distributionList}>
          {rows.map((row) => (
            <Pressable
              key={row.officeId}
              onPress={() => onSelectOffice(row.officeId)}
              accessibilityRole="button"
              accessibilityLabel={`Buka Office Dashboard ${row.officeName}, ${row.assetCount} aset (${row.sharePercent}%)`}
              style={({ pressed }) => [
                styles.officeRow,
                { opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <View style={styles.officeRowHead}>
                <View style={styles.officeNameGroup}>
                  <Text
                    numberOfLines={1}
                    style={[typography.bodySm, { color: colors.textPrimary }]}
                  >
                    {row.officeName}
                  </Text>
                  <Text
                    style={[typography.mono, { color: colors.textMuted }]}
                  >
                    {row.officeCode}
                  </Text>
                </View>
                <Text
                  style={[
                    typography.bodySm,
                    tabularNums,
                    { color: colors.textPrimary },
                  ]}
                >
                  {row.assetCount} aset ({row.sharePercent}%)
                </Text>
              </View>

              <View
                style={[styles.barTrack, { backgroundColor: colors.surfaceAlt }]}
              >
                <View
                  style={[
                    styles.barFill,
                    {
                      width: `${row.barWidthPercent}%`,
                      backgroundColor: colors.primary,
                    },
                  ]}
                />
              </View>

              <View style={styles.officeRowFoot}>
                <Text
                  style={[
                    typography.caption,
                    tabularNums,
                    { color: colors.textSecondary },
                  ]}
                >
                  Nilai buku: {row.bookValueLabel}
                </Text>
                {row.borrowedOutCount > 0 || row.borrowedInCount > 0 ? (
                  <Text
                    style={[
                      typography.caption,
                      tabularNums,
                      { color: colors.info },
                    ]}
                  >
                    Keluar {row.borrowedOutCount} • Masuk {row.borrowedInCount}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** Subscription quota card (reuses `QuotaMeter`). */
export function DashboardQuotaCard({
  quota,
  canManagePlan,
  onManageSubscription,
}: {
  quota: DashboardQuotaSummary;
  canManagePlan: boolean;
  onManageSubscription: () => void;
}) {
  const { colors } = useTheme();
  const plan = tierBadge(quota.plan_code);
  const meters = dashboardQuotaItems(quota);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.cardHeaderRow}>
        <View style={styles.flexTitle}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Kuota Langganan
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            Paket aktif: {quota.plan_name}
          </Text>
        </View>
        <Badge
          label={plan.label}
          color={plan.color}
          bg={plan.bg}
          border={plan.border}
        />
      </View>

      {quota.soft_locked ? (
        <View
          style={[
            styles.softLockNotice,
            {
              backgroundColor: colors.dangerBg,
              borderColor: colors.dangerBorder,
            },
          ]}
        >
          <Text style={[typography.caption, { color: colors.danger }]}>
            Soft Lock aktif: pemakaian melebihi batas paket. Data lama tetap
            dapat dibaca.
          </Text>
        </View>
      ) : null}

      <View style={styles.quotaList}>
        {meters.map((item) => (
          <QuotaMeter key={item.resource} quota={item} />
        ))}
      </View>

      {canManagePlan ? (
        <Button
          label="Kelola Langganan & Upgrade"
          variant="outline"
          size="sm"
          onPress={onManageSubscription}
        />
      ) : null}
    </View>
  );
}

/** Recent asset activities list shown on the Office Dashboard. */
export function RecentActivitiesCard({
  activities,
  onOpenAsset,
}: {
  activities: readonly AssetActivityLogResponse[];
  onOpenAsset: (assetId: string) => void;
}) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const { items: visibleActivities, hasMore, remainingCount } =
    visibleRecentActivities(activities, expanded);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Text style={[typography.h3, { color: colors.textPrimary }]}>
        Aktivitas Terbaru
      </Text>

      {activities.length === 0 ? (
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Belum ada aktivitas aset tercatat di kantor ini.
        </Text>
      ) : (
        <View style={styles.activityList}>
          {visibleActivities.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => onOpenAsset(item.asset_id)}
              accessibilityRole="button"
              accessibilityLabel={`${activityActionLabel(item.action)}. ${item.description ?? ""}`}
              style={({ pressed }) => [
                styles.activityRow,
                {
                  borderTopColor: colors.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <View style={styles.activityHead}>
                <Text
                  style={[typography.bodySm, { color: colors.textPrimary }]}
                >
                  {activityActionLabel(item.action)}
                </Text>
                <Text
                  style={[
                    typography.caption,
                    tabularNums,
                    { color: colors.textMuted },
                  ]}
                >
                  {activityDateLabel(item.created_at)}
                </Text>
              </View>
              {item.description ? (
                <Text
                  numberOfLines={2}
                  style={[typography.caption, { color: colors.textSecondary }]}
                >
                  {item.description}
                </Text>
              ) : null}
              {item.actor_name ? (
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  Oleh {item.actor_name}
                </Text>
              ) : null}
            </Pressable>
          ))}

          {hasMore ? (
            <Pressable
              onPress={() => setExpanded((current) => !current)}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              accessibilityLabel={
                expanded
                  ? "Tampilkan lebih sedikit aktivitas terbaru"
                  : `Lihat selengkapnya, ${remainingCount} aktivitas lainnya`
              }
              style={({ pressed }) => [
                styles.activityToggle,
                {
                  borderTopColor: colors.border,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Text
                style={[styles.activityToggleLabel, { color: colors.primary }]}
              >
                {expanded
                  ? "Tampilkan lebih sedikit"
                  : `Lihat selengkapnya (${remainingCount} lainnya)`}
              </Text>
              <Ionicons
                name={expanded ? "chevron-up-outline" : "chevron-down-outline"}
                size={16}
                color={colors.primary}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  kpiCard: {
    flexBasis: "47%",
    flexGrow: 1,
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  kpiValue: {
    fontSize: typography.display.fontSize,
    lineHeight: typography.display.lineHeight,
    fontWeight: typography.display.fontWeight,
    fontFamily: typography.display.fontFamily,
  },
  card: {
    gap: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  flexTitle: {
    flex: 1,
    gap: 2,
  },
  cardActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  flexButton: {
    flex: 1,
  },
  bookValueHero: {
    gap: spacing.xs,
  },
  dividerRow: {
    flexDirection: "row",
    gap: spacing.md,
    borderTopWidth: 1,
    paddingTop: spacing.md,
  },
  metricCol: {
    flex: 1,
    gap: 2,
  },
  distributionList: {
    gap: spacing.md,
  },
  officeRow: {
    gap: spacing.xs,
    minHeight: minTouchTarget,
    justifyContent: "center",
  },
  officeRowHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  officeNameGroup: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  barTrack: {
    height: 8,
    borderRadius: radii.full,
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    borderRadius: radii.full,
  },
  officeRowFoot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  softLockNotice: {
    borderRadius: radii.sm,
    borderWidth: 1,
    padding: spacing.sm,
  },
  quotaList: {
    gap: spacing.md,
  },
  activityList: {
    gap: spacing.sm,
  },
  activityRow: {
    gap: 2,
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    minHeight: minTouchTarget,
    justifyContent: "center",
  },
  activityHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  activityToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    minHeight: minTouchTarget,
  },
  activityToggleLabel: {
    fontSize: fontSizes.bodySm,
    lineHeight: 20,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
});
