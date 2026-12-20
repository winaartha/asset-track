import { StyleSheet, Text, View } from "react-native";

import { AssetBadge } from "@/components/assets/asset-badge";
import { useTheme } from "@/hooks/use-theme";
import type { AssetDetailResponse } from "@/lib/api";
import {
  assetMetaLine,
  conditionBadge,
  operationalStatusBadge,
  ownershipParts,
} from "@/lib/asset-format";
import { formatDate } from "@/lib/subscription-format";
import {
  fontFamilies,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

type Props = {
  detail: AssetDetailResponse;
};

function orDash(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : "—";
}

function InfoRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[typography.bodySm, styles.rowLabel, { color: colors.textMuted }]}>
        {label}
      </Text>
      <Text
        selectable={mono}
        style={[
          typography.bodySm,
          mono && styles.mono,
          styles.rowValue,
          { color: colors.textPrimary },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

/**
 * Read-only identity, ownership vs physical location, and metadata cards for
 * Asset Detail (module 06, task 3.3). Condition and status stay as two separate
 * badges; ownership (`home_office`) and physical location (`current_office`)
 * never collapse into one field.
 */
export function AssetDetailInfo({ detail }: Props) {
  const { colors } = useTheme();
  const condition = conditionBadge(detail.condition);
  const status = operationalStatusBadge(detail.operational_status);
  const ownership = ownershipParts(detail);
  const sameOffice = ownership.homeOffice === ownership.currentOffice;

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[typography.mono, { color: colors.textMuted }]}>
          {assetMetaLine(detail)}
        </Text>
        <Text style={[typography.h2, { color: colors.textPrimary }]}>
          {detail.asset_name}
        </Text>

        <View style={styles.badgeRow}>
          <AssetBadge
            label={`Kondisi: ${condition.label}`}
            color={condition.color}
            bg={condition.bg}
            border={condition.border}
            dot
          />
          <AssetBadge
            label={`Status: ${status.label}`}
            color={status.color}
            bg={status.bg}
            border={status.border}
          />
        </View>

        <View style={styles.rows}>
          <InfoRow label="Kode Aset" value={orDash(detail.asset_code)} mono />
          <InfoRow label="Kategori" value={orDash(detail.category_name)} />
          <InfoRow label="Merek" value={orDash(detail.brand)} />
          <InfoRow label="Model" value={orDash(detail.model)} />
          <InfoRow label="Nomor Seri" value={orDash(detail.serial_number)} mono />
          <InfoRow
            label="Kedaluwarsa Garansi"
            value={
              detail.warranty_expiration
                ? formatDate(detail.warranty_expiration)
                : "—"
            }
          />
          <InfoRow label="Deskripsi" value={orDash(detail.description)} />
        </View>

        <View
          style={[
            styles.metaFooter,
            { borderTopColor: colors.border },
          ]}
        >
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            Terdaftar {formatDate(detail.created_at)}
          </Text>
          <Text
            style={[
              typography.caption,
              tabularNums,
              { color: colors.textMuted },
            ]}
          >
            Diperbarui {formatDate(detail.updated_at)}
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Kepemilikan & Lokasi Fisik
        </Text>
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Kantor pemilik aset dan lokasi fisik tempat aset berada saat ini
          dicatat terpisah.
        </Text>

        <View style={styles.ownershipGrid}>
          <View
            style={[
              styles.ownershipBox,
              {
                backgroundColor: colors.surfaceAlt,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Milik (Kantor Pemilik)
            </Text>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              {ownership.homeOffice}
            </Text>
          </View>

          <View
            style={[
              styles.ownershipBox,
              {
                backgroundColor: colors.surfaceAlt,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Lokasi Fisik Saat Ini
            </Text>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              {ownership.currentOffice}
            </Text>
          </View>
        </View>

        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {sameOffice
            ? "Aset berada di kantor pemiliknya."
            : "Lokasi fisik berbeda dari kantor pemilik aset."}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  rows: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  rowLabel: {
    flexShrink: 0,
    width: 132,
  },
  rowValue: {
    flex: 1,
    textAlign: "right",
  },
  mono: {
    fontFamily: fontFamilies.monoMedium,
    fontSize: 12.5,
    lineHeight: 18,
  },
  metaFooter: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
  },
  ownershipGrid: {
    gap: spacing.sm,
  },
  ownershipBox: {
    gap: 2,
    padding: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
});
