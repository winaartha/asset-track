import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import { ChoiceChips } from "@/components/users/choice-chips";
import { Button, TextField } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type { BorrowingItemResponse } from "@/lib/api";
import {
  buildReturnInspection,
  INSPECTION_NOTES_MAX_LENGTH,
  inspectionConfirmCopy,
  RETURN_CONDITION_KEYS,
  returnConditionLabel,
  type InspectionDraft,
  type InspectionPayload,
} from "@/lib/borrowing-format";
import { radii, spacing, typography } from "@/theme/tokens";

import { BorrowingFormModal } from "./borrowing-form-modal";

const CONDITION_OPTIONS = RETURN_CONDITION_KEYS.map((key) => ({
  value: key,
  label: returnConditionLabel(key),
}));

type Props = {
  visible: boolean;
  items: readonly BorrowingItemResponse[];
  loading: boolean;
  error: string | null;
  /** Called with the validated (and, for damaged/lost, confirmed) body. */
  onSubmit: (body: InspectionPayload) => void;
  onCancel: () => void;
};

/**
 * Return Condition Inspection (task 3.3): the owner office records the
 * physical outcome of every returned item (`good` / `damaged` / `lost`).
 * Damaged and lost items need a note and one more confirmation step, shown
 * inside this modal so two native modals never stack.
 */
export function ReturnInspectionModal({
  visible,
  items,
  loading,
  error,
  onSubmit,
  onCancel,
}: Props) {
  const { colors } = useTheme();
  const [draft, setDraft] = useState<InspectionDraft>({});
  const [localError, setLocalError] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    body: InspectionPayload;
    title: string;
    message: string;
    confirmLabel: string;
  } | null>(null);

  // Reset only when the modal opens or the set of items changes, so a
  // background refetch of the detail never wipes what the user entered.
  const itemKey = items.map((item) => item.id).join(",");
  useEffect(() => {
    if (!visible) return;
    setLocalError(null);
    setPending(null);

    setDraft(
      Object.fromEntries(
        itemKey
          .split(",")
          .filter(Boolean)
          .map((id) => [id, { condition: null, notes: "" }]),
      ),
    );
  }, [visible, itemKey]);

  const update = (itemId: string, patch: Partial<InspectionDraft[string]>) => {
    setDraft((current) => ({
      ...current,
      [itemId]: {
        ...(current[itemId] ?? { condition: null, notes: "" }),
        ...patch,
      },
    }));
  };

  const submit = () => {
    const result = buildReturnInspection(
      items.map((item) => item.id),
      draft,
    );

    if (!result.ok) {
      setLocalError(result.message);
      return;
    }

    setLocalError(null);
    const copy = inspectionConfirmCopy(result.damaged, result.lost);

    if (copy) {
      setPending({ body: result.body, ...copy });
      return;
    }

    onSubmit(result.body);
  };

  if (pending) {
    return (
      <BorrowingFormModal
        visible={visible}
        title={pending.title}
        description={pending.message}
        submitLabel={pending.confirmLabel}
        destructive
        loading={loading}
        onSubmit={() => onSubmit(pending.body)}
        onCancel={onCancel}
      >
        <Button
          label="Ubah Pemeriksaan"
          variant="ghost"
          size="sm"
          disabled={loading}
          onPress={() => setPending(null)}
        />
        {error ? <FormMessage message={error} /> : null}
      </BorrowingFormModal>
    );
  }

  return (
    <BorrowingFormModal
      visible={visible}
      title="Pemeriksaan Kondisi Pengembalian"
      description="Periksa fisik setiap aset yang dikembalikan. Aset rusak berpindah ke Under Maintenance, aset hilang berstatus Lost."
      submitLabel="Simpan Pemeriksaan"
      loading={loading}
      onSubmit={submit}
      onCancel={onCancel}
    >
      {items.map((item) => {
        const entry = draft[item.id];
        const needsNote =
          entry?.condition === "damaged" || entry?.condition === "lost";
        return (
          <View
            key={item.id}
            style={[
              styles.item,
              {
                borderColor: colors.border,
                backgroundColor: colors.surfaceAlt,
              },
            ]}
          >
            <Text
              style={[
                typography.bodySm,
                styles.name,
                { color: colors.textPrimary },
              ]}
            >
              {item.asset_name}
            </Text>
            <Text style={[typography.mono, { color: colors.textMuted }]}>
              {item.asset_code}
            </Text>
            <ChoiceChips
              label="Kondisi saat diterima kembali"
              options={CONDITION_OPTIONS}
              value={entry?.condition ?? null}
              onChange={(condition) => update(item.id, { condition })}
              disabled={loading}
            />
            <TextField
              label={needsNote ? "Catatan (wajib)" : "Catatan (opsional)"}
              value={entry?.notes ?? ""}
              onChangeText={(notes) => update(item.id, { notes })}
              placeholder="Contoh: layar retak di sudut kanan"
              maxLength={INSPECTION_NOTES_MAX_LENGTH}
              editable={!loading}
            />
          </View>
        );
      })}
      {localError ? <FormMessage message={localError} /> : null}
      {error ? <FormMessage message={error} /> : null}
    </BorrowingFormModal>
  );
}

const styles = StyleSheet.create({
  item: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  name: {
    fontWeight: "600",
  },
});
