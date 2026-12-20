import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { AssetBadge } from "@/components/assets/asset-badge";
import { FormMessage } from "@/components/auth/form-message";
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  TextField,
} from "@/components/ui";
import { useAssetList } from "@/hooks/use-assets";
import { useTheme } from "@/hooks/use-theme";
import type { AssetSummaryResponse } from "@/lib/api";
import {
  conditionBadge,
  EMPTY_ASSET_FILTERS,
  operationalStatusBadge,
  type AssetFilters,
} from "@/lib/asset-format";
import { BORROWING_MAX_ASSETS } from "@/lib/validation/borrowing";
import { getErrorMessage } from "@/lib/error-message";
import {
  fontFamilies,
  minTouchTarget,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

type Props = {
  companyId: string;
  sourceOfficeId: string;
  selectedIds: readonly string[];
  onChange: (ids: string[]) => void;
  error?: string;
  disabled?: boolean;
};

/**
 * Multi-select of borrowable assets for the chosen source office (task 3.2).
 *
 * The server already filters to `available` + `good` assets owned by the
 * source office, so only eligible assets can be picked. Each row keeps the
 * condition and operational-status badges separate (style guide Bagian 06).
 */
export function BorrowingAssetPicker({
  companyId,
  sourceOfficeId,
  selectedIds,
  onChange,
  error,
  disabled = false,
}: Props) {
  const { colors } = useTheme();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");

  const filters = useMemo<AssetFilters>(
    () => ({
      ...EMPTY_ASSET_FILTERS,
      search,
      homeOfficeId: sourceOfficeId,
      condition: "good",
      status: "available",
    }),
    [search, sourceOfficeId],
  );

  const list = useAssetList(companyId, filters, Boolean(sourceOfficeId));
  const assets = useMemo(
    () => list.data?.pages.flatMap((page) => page.items) ?? [],
    [list.data],
  );

  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const limitReached = selectedIds.length >= BORROWING_MAX_ASSETS;

  const toggle = (asset: AssetSummaryResponse) => {
    if (disabled) return;
    if (selected.has(asset.id)) {
      onChange(selectedIds.filter((id) => id !== asset.id));
    } else if (!limitReached) {
      onChange([...selectedIds, asset.id]);
    }
  };

  return (
    <View style={styles.container}>
      <TextField
        label="Cari aset tersedia"
        value={draftSearch}
        onChangeText={setDraftSearch}
        onSubmitEditing={() => setSearch(draftSearch.trim())}
        placeholder="Nama, kode, atau nomor seri"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        hint="Hanya aset berstatus Available dan kondisi Good yang dapat dipinjam."
        editable={!disabled}
      />

      <Text
        accessibilityLiveRegion="polite"
        style={[
          typography.caption,
          tabularNums,
          { color: colors.textSecondary },
        ]}
      >
        {selectedIds.length} dari maks. {BORROWING_MAX_ASSETS} aset dipilih
      </Text>

      {error ? <FormMessage message={error} /> : null}

      {list.isPending ? (
        <LoadingState rows={3} label="Memuat aset kantor asal" />
      ) : list.isError && assets.length === 0 ? (
        <ErrorState
          title="Gagal Memuat Aset"
          message={getErrorMessage(
            list.error,
            "Daftar aset kantor asal gagal dimuat.",
          )}
          onRetry={() => void list.refetch()}
          retrying={list.isRefetching}
        />
      ) : assets.length === 0 ? (
        <EmptyState
          icon="📦"
          title="Tidak Ada Aset Tersedia"
          description={
            search
              ? "Tidak ada aset tersedia yang cocok dengan pencarian ini."
              : "Kantor asal belum memiliki aset berstatus Available dengan kondisi Good."
          }
        />
      ) : (
        <View style={styles.list} accessibilityRole="list">
          {assets.map((asset) => (
            <AssetOption
              key={asset.id}
              asset={asset}
              checked={selected.has(asset.id)}
              disabled={disabled || (!selected.has(asset.id) && limitReached)}
              onToggle={() => toggle(asset)}
            />
          ))}
        </View>
      )}

      {list.hasNextPage || list.isFetchNextPageError ? (
        <Button
          label={
            list.isFetchNextPageError
              ? "Muat Ulang Halaman"
              : "Muat Aset Lainnya"
          }
          variant="outline"
          size="sm"
          loading={list.isFetchingNextPage}
          onPress={() => void list.fetchNextPage()}
        />
      ) : null}
    </View>
  );
}

function AssetOption({
  asset,
  checked,
  disabled,
  onToggle,
}: {
  asset: AssetSummaryResponse;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const { colors } = useTheme();
  const condition = conditionBadge(asset.condition);
  const status = operationalStatusBadge(asset.operational_status);

  return (
    <Pressable
      onPress={onToggle}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={`${asset.asset_name}, kode ${asset.asset_code}. Kondisi ${condition.label}, status ${status.label}.`}
      style={({ pressed }) => [
        styles.option,
        {
          backgroundColor: checked ? colors.primarySoft : colors.surface,
          borderColor: checked ? colors.primary : colors.border,
          opacity: disabled && !checked ? 0.55 : pressed ? 0.86 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.checkbox,
          {
            backgroundColor: checked ? colors.primary : "transparent",
            borderColor: checked ? colors.primary : colors.borderStrong,
          },
        ]}
      >
        {checked ? (
          <Text style={[styles.checkmark, { color: colors.onPrimary }]}>✓</Text>
        ) : null}
      </View>
      <View style={styles.optionBody}>
        <Text
          numberOfLines={2}
          style={[styles.name, { color: colors.textPrimary }]}
        >
          {asset.asset_name}
        </Text>
        <Text
          numberOfLines={1}
          style={[typography.mono, { color: colors.textMuted }]}
        >
          {asset.asset_code}
        </Text>
        <View style={styles.badges}>
          <AssetBadge
            label={condition.label}
            color={condition.color}
            bg={condition.bg}
            border={condition.border}
            dot
          />
          <AssetBadge
            label={status.label}
            color={status.color}
            bg={status.bg}
            border={status.border}
          />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  list: {
    gap: spacing.sm,
  },
  option: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    minHeight: minTouchTarget,
    padding: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  checkbox: {
    width: 22,
    height: 22,
    marginTop: 2,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.xs,
    borderWidth: 2,
  },
  checkmark: {
    fontSize: 13,
    lineHeight: 16,
    fontFamily: fontFamilies.bodyBold,
  },
  optionBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    fontSize: 14,
    lineHeight: 19,
    fontFamily: fontFamilies.bodySemi,
  },
  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs + 2,
    marginTop: 2,
  },
});
