import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import { ChoiceChips } from "@/components/users/choice-chips";
import { Button } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type { AssetDetailResponse, AssetUpdateRequest } from "@/lib/api";
import {
  buildAssetConditionStatusUpdate,
  type ConditionStatusDraft,
} from "@/lib/asset-detail";
import {
  canManageTerminalStatus,
  conditionChoiceOptions,
  isConditionStatusLockedForRole,
  normalizeStatusForCondition,
  statusChoiceOptions,
  type AssetStatusValue,
} from "@/lib/asset-form";
import type { Role } from "@/lib/session";
import { radii, spacing, typography } from "@/theme/tokens";

type Props = {
  detail: AssetDetailResponse;
  role: Role;
  busy: boolean;
  feedbackError?: string | null;
  feedbackSuccess?: string | null;
  onRequestUpdate: (request: {
    body: AssetUpdateRequest;
    currentStatus: AssetStatusValue;
    nextStatus: AssetStatusValue;
  }) => void;
};

/**
 * Quick condition/status editor on Asset Detail (module 06, task 3.3).
 *
 * Shares the form's matrix, borrowed-return lock, and terminal-status role
 * rules. Terminal transitions are only requested upward; the screen wraps them
 * in `ConfirmDialog` before mutating.
 */
export function AssetConditionStatusCard({
  detail,
  role,
  busy,
  feedbackError,
  feedbackSuccess,
  onRequestUpdate,
}: Props) {
  const { colors } = useTheme();
  const [draft, setDraft] = useState<ConditionStatusDraft>({
    condition: detail.condition,
    operational_status: detail.operational_status,
  });
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setDraft({
      condition: detail.condition,
      operational_status: detail.operational_status,
    });
    setLocalError(null);
  }, [detail.id, detail.condition, detail.operational_status]);

  const conditionOptions = useMemo(() => conditionChoiceOptions(), []);
  const statusOptions = useMemo(
    () =>
      statusChoiceOptions({
        role,
        condition: draft.condition,
        currentStatus: detail.operational_status,
        editing: true,
      }),
    [role, draft.condition, detail.operational_status],
  );

  const statusLocked = isConditionStatusLockedForRole({
    role,
    currentStatus: detail.operational_status,
    editing: true,
  });
  const dirty =
    draft.condition !== detail.condition ||
    draft.operational_status !== detail.operational_status;

  const save = () => {
    if (busy) return;
    const result = buildAssetConditionStatusUpdate(detail, draft, role);
    if (!result.ok) {
      setLocalError(result.message);
      return;
    }
    if (!result.body) {
      setLocalError("Belum ada perubahan kondisi atau status.");
      return;
    }
    setLocalError(null);
    onRequestUpdate({
      body: result.body,
      currentStatus: detail.operational_status,
      nextStatus: draft.operational_status,
    });
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Text style={[typography.h3, { color: colors.textPrimary }]}>
        Kondisi & Status
      </Text>
      <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
        Perbarui kondisi fisik dan status operasional aset. Perubahan status
        terminal wajib dikonfirmasi.
      </Text>

      <ChoiceChips
        label="Kondisi Fisik *"
        options={conditionOptions}
        value={draft.condition}
        onChange={(value) => {
          setLocalError(null);
          setDraft((current) => ({
            condition: value,
            operational_status: normalizeStatusForCondition(
              value,
              current.operational_status,
            ),
          }));
        }}
        disabled={busy || statusLocked}
      />

      <ChoiceChips
        label="Status Operasional *"
        options={statusOptions}
        value={draft.operational_status}
        onChange={(value) => {
          setLocalError(null);
          setDraft((current) => ({
            ...current,
            operational_status: value,
          }));
        }}
        disabled={busy || statusLocked}
      />

      {statusLocked ? (
        <FormMessage
          tone="info"
          message="Aset berstatus terminal hanya dapat diubah kondisi atau statusnya oleh Office Admin, Company Admin, atau Company Owner. Atribut lain tetap dapat diperbarui lewat Edit Aset."
        />
      ) : !canManageTerminalStatus(role) ? (
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          Status Retired/Lost hanya dapat diatur oleh Office Admin, Company
          Admin, atau Company Owner.
        </Text>
      ) : null}

      {localError ? <FormMessage message={localError} /> : null}
      {feedbackError ? <FormMessage message={feedbackError} /> : null}
      {feedbackSuccess ? (
        <FormMessage tone="success" message={feedbackSuccess} />
      ) : null}

      <Button
        label="Simpan Kondisi & Status"
        variant="outline"
        size="sm"
        disabled={busy || statusLocked || !dirty}
        loading={busy}
        onPress={save}
        style={styles.saveButton}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  saveButton: {
    alignSelf: "flex-start",
  },
});
