import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { OfficeRoute } from "@/components/borrowings/office-route";
import { AssetBadge } from "@/components/assets/asset-badge";
import { Button } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type {
  BorrowingDetailResponse,
  BorrowingItemResponse,
} from "@/lib/api";
import { conditionBadge, operationalStatusBadge } from "@/lib/asset-format";
import {
  borrowingItemStatusToken,
  returnConditionMeta,
  type borrowingAvailableActions,
  type borrowingTimeline,
  type TimelineTone,
} from "@/lib/borrowing-detail";
import {
  borrowingDateRangeLabel,
  borrowingItemCountLabel,
  borrowingStatusToken,
} from "@/lib/borrowing-format";
import { formatDate } from "@/lib/subscription-format";
import { fontFamilies, radii, spacing, tabularNums, typography } from "@/theme/tokens";

type BorrowingActions = ReturnType<typeof borrowingAvailableActions>;
type TimelineEntry = ReturnType<typeof borrowingTimeline>[number];

function Card({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      {children}
    </View>
  );
}

export function BorrowingHeaderCard({
  detail,
}: {
  detail: BorrowingDetailResponse;
}) {
  const { colors } = useTheme();
  const headerBadge = borrowingStatusToken(detail.status);

  return (
    <Card>
      <View style={styles.headerTop}>
        <Text
          style={[typography.mono, tabularNums, { color: colors.textSecondary }]}
        >
          {detail.request_code}
        </Text>
        <AssetBadge
          label={headerBadge.label}
          color={headerBadge.color}
          bg={headerBadge.bg}
          border={headerBadge.border}
        />
      </View>

      <OfficeRoute
        source={detail.source_office_name}
        target={detail.target_office_name}
        style={[typography.h2, { color: colors.textPrimary }]}
      />

      <View style={styles.metaGrid}>
        <MetaRow
          label="Rentang Tanggal"
          value={borrowingDateRangeLabel(
            detail.requested_start_date,
            detail.expected_return_date,
          )}
          tabular
        />
        <MetaRow
          label="Jumlah Aset"
          value={borrowingItemCountLabel(
            detail.item_count,
            detail.active_item_count,
          )}
          tabular
        />
        {detail.requested_by_name ? (
          <MetaRow label="Pemohon" value={detail.requested_by_name} />
        ) : null}
        <MetaRow label="Alasan" value={detail.reason} />
        {detail.handover_notes ? (
          <MetaRow label="Catatan Serah Terima" value={detail.handover_notes} />
        ) : null}
        {detail.rejection_reason ? (
          <MetaRow
            label="Catatan Penolakan / Batal"
            value={detail.rejection_reason}
          />
        ) : null}
      </View>
    </Card>
  );
}

type ActionsCardProps = {
  actions: BorrowingActions;
  disabled: boolean;
  onApprove: () => void;
  onMarkReady: () => void;
  onConfirmReceive: () => void;
  onInspectReturn: () => void;
  onRequestReturn: () => void;
  onRequestExtension: () => void;
  onReviewExtension: (approve: boolean) => void;
  onReject: () => void;
  onCancel: () => void;
};

/** Workflow buttons; the parent decides which ones `actions` allows. */
export function BorrowingActionsCard({
  actions,
  disabled,
  onApprove,
  onMarkReady,
  onConfirmReceive,
  onInspectReturn,
  onRequestReturn,
  onRequestExtension,
  onReviewExtension,
  onReject,
  onCancel,
}: ActionsCardProps) {
  const { colors } = useTheme();

  return (
    <Card>
      <Text style={[typography.h3, { color: colors.textPrimary }]}>
        Aksi Workflow
      </Text>

      <View style={styles.actionStack}>
        {actions.canApprove ? (
          <Button
            label="Setujui Peminjaman"
            disabled={disabled}
            onPress={onApprove}
            fullWidth
          />
        ) : null}

        {actions.canMarkReady ? (
          <Button
            label="Tandai Siap Diserahkan"
            disabled={disabled}
            onPress={onMarkReady}
            fullWidth
          />
        ) : null}

        {actions.canConfirmReceive ? (
          <Button
            label="Konfirmasi Penerimaan (QR)"
            disabled={disabled}
            onPress={onConfirmReceive}
            fullWidth
          />
        ) : null}

        {actions.canConfirmReturn ? (
          <Button
            label={`Inspeksi Pengembalian (${actions.inspectableItems.length})`}
            disabled={disabled}
            onPress={onInspectReturn}
            fullWidth
          />
        ) : null}

        {actions.canRequestReturn ? (
          <Button
            label="Ajukan Pengembalian Aset"
            variant={actions.canConfirmReturn ? "outline" : "primary"}
            disabled={disabled}
            onPress={onRequestReturn}
            fullWidth
          />
        ) : null}

        {actions.canRequestExtension ? (
          <Button
            label="Ajukan Perpanjangan"
            variant="outline"
            disabled={disabled}
            onPress={onRequestExtension}
            fullWidth
          />
        ) : null}

        {actions.canReviewExtension && actions.pendingExtension ? (
          <View style={styles.inlineActions}>
            <View style={styles.flexButton}>
              <Button
                label="Setujui Perpanjangan"
                variant="outline"
                size="sm"
                disabled={disabled}
                onPress={() => onReviewExtension(true)}
                fullWidth
              />
            </View>
            <View style={styles.flexButton}>
              <Button
                label="Tolak Perpanjangan"
                variant="danger"
                size="sm"
                disabled={disabled}
                onPress={() => onReviewExtension(false)}
                fullWidth
              />
            </View>
          </View>
        ) : null}

        {actions.canReject ? (
          <Button
            label="Tolak Permintaan"
            variant="danger"
            disabled={disabled}
            onPress={onReject}
            fullWidth
          />
        ) : null}

        {actions.canCancel ? (
          <Button
            label="Batalkan Permintaan"
            variant="danger"
            disabled={disabled}
            onPress={onCancel}
            fullWidth
          />
        ) : null}
      </View>
    </Card>
  );
}

export function BorrowingItemsSection({
  items,
}: {
  items: BorrowingItemResponse[];
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[typography.h2, { color: colors.textPrimary }]}>
        Daftar Aset ({items.length})
      </Text>
      <View style={styles.listStack}>
        {items.map((item) => (
          <BorrowingItemRow key={item.id} item={item} />
        ))}
      </View>
    </View>
  );
}

export function BorrowingExtensionHistory({
  extensions,
}: {
  extensions: BorrowingDetailResponse["extensions"];
}) {
  const { colors } = useTheme();
  if (extensions.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text style={[typography.h2, { color: colors.textPrimary }]}>
        Riwayat Perpanjangan ({extensions.length})
      </Text>
      <View style={styles.listStack}>
        {extensions.map((ext) => (
          <Card key={ext.id}>
            <View style={styles.headerTop}>
              <Text
                style={[
                  typography.bodySm,
                  tabularNums,
                  { color: colors.textPrimary, fontFamily: fontFamilies.bodySemi },
                ]}
              >
                {formatDate(ext.previous_expected_return_date)}{" "}
                <Ionicons name="arrow-forward" size={12} color={colors.textMuted} />{" "}
                {formatDate(ext.requested_expected_return_date)}
              </Text>
              <AssetBadge
                label={
                  ext.status === "approved"
                    ? "Disetujui"
                    : ext.status === "rejected"
                      ? "Ditolak"
                      : "Menunggu"
                }
                color={
                  ext.status === "approved"
                    ? colors.success
                    : ext.status === "rejected"
                      ? colors.danger
                      : colors.warning
                }
                bg={
                  ext.status === "approved"
                    ? colors.successBg
                    : ext.status === "rejected"
                      ? colors.dangerBg
                      : colors.warningBg
                }
              />
            </View>
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              {ext.reason}
            </Text>
            {ext.review_notes ? (
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Catatan tinjauan: {ext.review_notes}
              </Text>
            ) : null}
          </Card>
        ))}
      </View>
    </View>
  );
}

export function BorrowingTimelineSection({
  timeline,
}: {
  timeline: TimelineEntry[];
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[typography.h2, { color: colors.textPrimary }]}>
        Timeline Peminjaman
      </Text>
      <Card>
        {timeline.map((entry, index) => (
          <TimelineRow
            key={entry.id}
            title={entry.title}
            subtitle={entry.subtitle}
            timestamp={entry.timestamp}
            tone={entry.tone}
            isLast={index === timeline.length - 1}
          />
        ))}
      </Card>
    </View>
  );
}

function MetaRow({
  label,
  value,
  tabular = false,
}: {
  label: string;
  value: string;
  tabular?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.metaRow}>
      <Text style={[typography.caption, { color: colors.textMuted }]}>
        {label}
      </Text>
      <Text
        style={[
          typography.bodySm,
          tabular && tabularNums,
          { color: colors.textPrimary },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function BorrowingItemRow({ item }: { item: BorrowingItemResponse }) {
  const { colors } = useTheme();
  const itemBadge = borrowingItemStatusToken(item.status);
  const condBadge = conditionBadge(item.asset_condition);
  const statusBadge = operationalStatusBadge(item.asset_operational_status);

  return (
    <Card>
      <View style={styles.headerTop}>
        <View style={styles.itemTitleWrap}>
          <Text style={[styles.itemName, { color: colors.textPrimary }]}>
            {item.asset_name}
          </Text>
          <Text style={[typography.mono, { color: colors.textMuted }]}>
            {item.asset_code}
          </Text>
        </View>
        <AssetBadge
          label={itemBadge.label}
          color={itemBadge.color}
          bg={itemBadge.bg}
          border={itemBadge.border}
        />
      </View>

      <View style={styles.badgeRow}>
        <AssetBadge
          label={condBadge.label}
          color={condBadge.color}
          bg={condBadge.bg}
          border={condBadge.border}
          dot
        />
        <AssetBadge
          label={statusBadge.label}
          color={statusBadge.color}
          bg={statusBadge.bg}
          border={statusBadge.border}
        />
      </View>

      {item.return_condition ? (
        <Text style={[typography.caption, { color: colors.textSecondary }]}>
          Hasil inspeksi: {returnConditionMeta(item.return_condition).label}
          {item.return_notes ? ` (${item.return_notes})` : ""}
        </Text>
      ) : null}

      {item.rejection_reason ? (
        <Text style={[typography.caption, { color: colors.danger }]}>
          Catatan: {item.rejection_reason}
        </Text>
      ) : null}
    </Card>
  );
}

function TimelineRow({
  title,
  subtitle,
  timestamp,
  tone,
  isLast,
}: {
  title: string;
  subtitle: string;
  timestamp: string;
  tone: TimelineTone;
  isLast: boolean;
}) {
  const { colors } = useTheme();
  const dotColor =
    tone === "success"
      ? colors.success
      : tone === "warning"
        ? colors.warning
        : tone === "danger"
          ? colors.danger
          : tone === "info"
            ? colors.info
            : colors.neutral;

  return (
    <View style={styles.timelineRow}>
      <View style={styles.timelineRail}>
        <View style={[styles.timelineDot, { backgroundColor: dotColor }]} />
        {!isLast ? (
          <View
            style={[styles.timelineLine, { backgroundColor: colors.border }]}
          />
        ) : null}
      </View>
      <View style={[styles.timelineBody, !isLast && styles.timelineBodySpaced]}>
        <Text style={[styles.itemName, { color: colors.textPrimary }]}>
          {title}
        </Text>
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          {subtitle}
        </Text>
        <Text
          style={[typography.caption, tabularNums, { color: colors.textMuted }]}
        >
          {timestamp}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  metaGrid: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  metaRow: {
    gap: 2,
  },
  actionStack: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  inlineActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  flexButton: {
    flex: 1,
  },
  section: {
    gap: spacing.sm,
  },
  listStack: {
    gap: spacing.sm,
  },
  itemTitleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  itemName: {
    fontSize: typography.h3.fontSize,
    lineHeight: typography.h3.lineHeight,
    fontWeight: typography.h3.fontWeight,
    fontFamily: typography.h3.fontFamily,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs + 2,
  },
  timelineRow: {
    flexDirection: "row",
    gap: spacing.md,
  },
  timelineRail: {
    width: 14,
    alignItems: "center",
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: radii.full,
    marginTop: 5,
  },
  timelineLine: {
    width: 2,
    flex: 1,
    marginTop: 4,
  },
  timelineBody: {
    flex: 1,
    gap: 2,
  },
  timelineBodySpaced: {
    paddingBottom: spacing.md,
  },
});
