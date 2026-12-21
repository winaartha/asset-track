import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Button, TextField } from "@/components/ui";
import { useBottomInset } from "@/hooks/use-bottom-inset";
import { useTheme } from "@/hooks/use-theme";
import type {
  BorrowingItemResponse,
  BorrowingReturnCondition,
  BorrowingReturnInspectionItem,
} from "@/lib/api";
import {
  RETURN_CONDITION_OPTIONS,
  returnConditionMeta,
  validateExtensionInput,
  validateReasonInput,
} from "@/lib/borrowing-detail";
import {
  fontFamilies,
  fontSizes,
  minTouchTarget,
  radii,
  spacing,
  tabularNums,
  typography,
  compactControlHeight,
  compactHitSlop,
} from "@/theme/tokens";

type ReasonModalProps = {
  visible: boolean;
  title: string;
  description: string;
  submitLabel: string;
  destructive?: boolean;
  loading: boolean;
  onSubmit: (reason: string) => void;
  onClose: () => void;
};

/** Collects a mandatory reason for Reject or Cancel actions. */
export function ReasonModal({
  visible,
  title,
  description,
  submitLabel,
  destructive = true,
  loading,
  onSubmit,
  onClose,
}: ReasonModalProps) {
  const { colors } = useTheme();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setReason("");
      setError(null);
    }
  }, [visible]);

  const handleSubmit = () => {
    const validationError = validateReasonInput(reason);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    onSubmit(reason.trim());
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={loading ? undefined : onClose}
    >
      <View style={[styles.centerOverlay, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.dialogCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            {title}
          </Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            {description}
          </Text>

          <TextField
            label="Alasan"
            value={reason}
            onChangeText={(value) => {
              setReason(value);
              if (error) setError(null);
            }}
            placeholder="Tuliskan alasan secara singkat dan jelas"
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            error={error ?? undefined}
          />

          <View style={styles.actions}>
            <Button
              label="Batal"
              variant="outline"
              size="sm"
              disabled={loading}
              onPress={onClose}
            />
            <Button
              label={submitLabel}
              variant={destructive ? "danger" : "primary"}
              size="sm"
              loading={loading}
              onPress={handleSubmit}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

type HandoverModalProps = {
  visible: boolean;
  loading: boolean;
  onSubmit: (notes?: string) => void;
  onClose: () => void;
};

/** Optional handover notes when marking approved items Ready for Handover. */
export function HandoverModal({
  visible,
  loading,
  onSubmit,
  onClose,
}: HandoverModalProps) {
  const { colors } = useTheme();
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (visible) setNotes("");
  }, [visible]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={loading ? undefined : onClose}
    >
      <View style={[styles.centerOverlay, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.dialogCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Tandai Siap Diserahkan
          </Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Catatan lokasi ambil atau kelengkapan aset (opsional).
          </Text>

          <TextField
            label="Catatan Serah Terima (Opsional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="Contoh: Siap diambil di ruang IT lantai 2"
            multiline
            numberOfLines={2}
            textAlignVertical="top"
          />

          <View style={styles.actions}>
            <Button
              label="Batal"
              variant="outline"
              size="sm"
              disabled={loading}
              onPress={onClose}
            />
            <Button
              label="Tandai Siap"
              size="sm"
              loading={loading}
              onPress={() => onSubmit(notes.trim() || undefined)}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

type ExtensionModalProps = {
  visible: boolean;
  currentExpectedReturnDate: string;
  loading: boolean;
  onSubmit: (payload: { new_expected_return_date: string; reason: string }) => void;
  onClose: () => void;
};

/** Request a due-date extension for an active borrowing. */
export function ExtensionModal({
  visible,
  currentExpectedReturnDate,
  loading,
  onSubmit,
  onClose,
}: ExtensionModalProps) {
  const { colors } = useTheme();
  const [newDate, setNewDate] = useState("");
  const [reason, setReason] = useState("");
  const [dateError, setDateError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setNewDate("");
      setReason("");
      setDateError(null);
      setReasonError(null);
    }
  }, [visible]);

  const handleSubmit = () => {
    const errors = validateExtensionInput(
      newDate,
      currentExpectedReturnDate,
      reason,
    );
    setDateError(errors.dateError);
    setReasonError(errors.reasonError);
    if (errors.dateError || errors.reasonError) return;
    onSubmit({
      new_expected_return_date: newDate.trim(),
      reason: reason.trim(),
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={loading ? undefined : onClose}
    >
      <View style={[styles.centerOverlay, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.dialogCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Ajukan Perpanjangan
          </Text>
          <Text style={[typography.bodySm, tabularNums, { color: colors.textSecondary }]}>
            Tanggal rencana kembali saat ini: {currentExpectedReturnDate}
          </Text>

          <TextField
            label="Tanggal Kembali Baru"
            value={newDate}
            onChangeText={(value) => {
              setNewDate(value);
              if (dateError) setDateError(null);
            }}
            placeholder="YYYY-MM-DD"
            autoCapitalize="none"
            autoCorrect={false}
            error={dateError ?? undefined}
          />

          <TextField
            label="Alasan Perpanjangan"
            value={reason}
            onChangeText={(value) => {
              setReason(value);
              if (reasonError) setReasonError(null);
            }}
            placeholder="Jelaskan alasan perpanjangan waktu pinjam"
            multiline
            numberOfLines={2}
            textAlignVertical="top"
            error={reasonError ?? undefined}
          />

          <View style={styles.actions}>
            <Button
              label="Batal"
              variant="outline"
              size="sm"
              disabled={loading}
              onPress={onClose}
            />
            <Button
              label="Kirim Pengajuan"
              size="sm"
              loading={loading}
              onPress={handleSubmit}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

type PartialReturnModalProps = {
  visible: boolean;
  items: readonly BorrowingItemResponse[];
  loading: boolean;
  onSubmit: (payload: { item_ids: string[]; notes?: string }) => void;
  onClose: () => void;
};

/** Full or partial return item selector for borrowed items. */
export function PartialReturnModal({
  visible,
  items,
  loading,
  onSubmit,
  onClose,
}: PartialReturnModalProps) {
  const { colors } = useTheme();
  const bottomInset = useBottomInset();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setSelectedIds(items.map((item) => item.id));
      setNotes("");
      setError(null);
    }
  }, [visible, items]);

  const toggleItem = (id: string) => {
    setError(null);
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  };

  const handleSubmit = () => {
    if (selectedIds.length === 0) {
      setError("Pilih minimal 1 aset untuk dikembalikan.");
      return;
    }
    onSubmit({
      item_ids: selectedIds,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={loading ? undefined : onClose}
    >
      <View style={[styles.sheetOverlay, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.sheetCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              paddingBottom: bottomInset,
            },
          ]}
        >
          <View style={styles.sheetHeader}>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>
              Ajukan Pengembalian
            </Text>
            <Button
              label={selectedIds.length === items.length ? "Hapus Semua" : "Pilih Semua"}
              variant="ghost"
              size="sm"
              onPress={() =>
                setSelectedIds(
                  selectedIds.length === items.length
                    ? []
                    : items.map((item) => item.id),
                )
              }
            />
          </View>

          <ScrollView
            style={styles.scrollBody}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              Pilih aset yang dikembalikan ke kantor asal. Boleh sebagian.
            </Text>

            {items.map((item) => {
              const checked = selectedIds.includes(item.id);
              return (
                <Pressable
                  key={item.id}
                  onPress={() => toggleItem(item.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  style={[
                    styles.selectRow,
                    {
                      backgroundColor: checked
                        ? colors.primarySoft
                        : colors.surfaceAlt,
                      borderColor: checked ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.checkbox,
                      {
                        backgroundColor: checked ? colors.primary : colors.surface,
                        borderColor: checked ? colors.primary : colors.borderStrong,
                      },
                    ]}
                  >
                    {checked ? (
                      <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
                    ) : null}
                  </View>
                  <View style={styles.rowCopy}>
                    <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                      {item.asset_name}
                    </Text>
                    <Text style={[typography.mono, { color: colors.textMuted }]}>
                      {item.asset_code}
                    </Text>
                  </View>
                </Pressable>
              );
            })}

            {error ? (
              <Text style={[typography.caption, { color: colors.danger }]}>
                {error}
              </Text>
            ) : null}

            <TextField
              label="Catatan Pengembalian (Opsional)"
              value={notes}
              onChangeText={setNotes}
              placeholder="Contoh: Dikirim lewat kurir internal"
              multiline
              numberOfLines={2}
              textAlignVertical="top"
            />
          </ScrollView>

          <View style={styles.actions}>
            <Button
              label="Batal"
              variant="outline"
              size="sm"
              disabled={loading}
              onPress={onClose}
            />
            <Button
              label={`Kembalikan (${selectedIds.length})`}
              size="sm"
              loading={loading}
              onPress={handleSubmit}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

type ReturnInspectionModalProps = {
  visible: boolean;
  items: readonly BorrowingItemResponse[];
  loading: boolean;
  onSubmit: (inspections: BorrowingReturnInspectionItem[]) => void;
  onClose: () => void;
};

/** Return inspection modal. The parent confirms `damaged`/`lost` in a destructive ConfirmDialog. */
export function ReturnInspectionModal({
  visible,
  items,
  loading,
  onSubmit,
  onClose,
}: ReturnInspectionModalProps) {
  const { colors } = useTheme();
  const bottomInset = useBottomInset();
  const [conditions, setConditions] = useState<
    Record<string, BorrowingReturnCondition>
  >({});
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (visible) {
      const initialConditions: Record<string, BorrowingReturnCondition> = {};
      for (const item of items) {
        initialConditions[item.id] = "good";
      }
      setConditions(initialConditions);
      setNotesMap({});
    }
  }, [visible, items]);

  const handleSubmit = () => {
    const inspections: BorrowingReturnInspectionItem[] = items.map((item) => {
      const note = notesMap[item.id]?.trim();
      return {
        borrowing_item_id: item.id,
        condition: conditions[item.id] ?? "good",
        notes: note || undefined,
      };
    });
    onSubmit(inspections);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={loading ? undefined : onClose}
    >
      <View style={[styles.sheetOverlay, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.sheetCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              paddingBottom: bottomInset,
            },
          ]}
        >
          <Text style={[typography.h2, { color: colors.textPrimary }]}>
            Inspeksi Kondisi Pengembalian
          </Text>

          <ScrollView
            style={styles.scrollBody}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              Periksa kondisi tiap aset. Rusak atau Hilang perlu konfirmasi tambahan.
            </Text>

            {items.map((item) => {
              const selected = conditions[item.id] ?? "good";
              return (
                <View
                  key={item.id}
                  style={[
                    styles.inspectionCard,
                    {
                      backgroundColor: colors.surfaceAlt,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                    {item.asset_name}
                  </Text>
                  <Text style={[typography.mono, { color: colors.textMuted }]}>
                    {item.asset_code}
                  </Text>

                  <View style={styles.conditionRow}>
                    {RETURN_CONDITION_OPTIONS.map((option) => {
                      const meta = returnConditionMeta(option);
                      const isActive = selected === option;
                      const activeBg =
                        option === "good"
                          ? colors.successBg
                          : option === "damaged"
                            ? colors.warningBg
                            : colors.dangerBg;
                      const activeBorder =
                        option === "good"
                          ? colors.successBorder
                          : option === "damaged"
                            ? colors.warningBorder
                            : colors.dangerBorder;
                      const activeText =
                        option === "good"
                          ? colors.success
                          : option === "damaged"
                            ? colors.warning
                            : colors.danger;

                      return (
                        <Pressable
                          key={option}
                          hitSlop={compactHitSlop}
                          onPress={() =>
                            setConditions((prev) => ({
                              ...prev,
                              [item.id]: option,
                            }))
                          }
                          accessibilityRole="radio"
                          accessibilityState={{ checked: isActive }}
                          style={[
                            styles.conditionChip,
                            {
                              backgroundColor: isActive
                                ? activeBg
                                : colors.surface,
                              borderColor: isActive
                                ? activeBorder
                                : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              typography.caption,
                              {
                                color: isActive
                                  ? activeText
                                  : colors.textSecondary,
                              },
                            ]}
                          >
                            {meta.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <TextField
                    label="Catatan Inspeksi (Opsional)"
                    value={notesMap[item.id] ?? ""}
                    onChangeText={(value) =>
                      setNotesMap((prev) => ({ ...prev, [item.id]: value }))
                    }
                    placeholder="Contoh: Layar tergores / charger hilang"
                  />
                </View>
              );
            })}
          </ScrollView>

          <View style={styles.actions}>
            <Button
              label="Batal"
              variant="outline"
              size="sm"
              disabled={loading}
              onPress={onClose}
            />
            <Button
              label="Simpan Inspeksi"
              size="sm"
              loading={loading}
              onPress={handleSubmit}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  centerOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  dialogCard: {
    width: "100%",
    maxWidth: 440,
    gap: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  sheetOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheetCard: {
    maxHeight: "88%",
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  scrollBody: {
    maxHeight: 420,
  },
  scrollContent: {
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  selectRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: minTouchTarget,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: radii.xs,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  rowCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowTitle: {
    fontSize: fontSizes.md,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
  inspectionCard: {
    gap: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  conditionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  conditionChip: {
    minHeight: compactControlHeight,
    justifyContent: "center",
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.sm,
  },
});
