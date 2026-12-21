import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import { radii, spacing, tabularNums, typography } from "@/theme/tokens";

export type FilterOverlayOption = {
  value: string;
  label: string;
};

export type FilterOverlaySection = {
  key: string;
  title: string;
  options: readonly FilterOverlayOption[];
  value: string;
  onChange: (value: string) => void;
};

export type ActiveFilterPill = {
  key: string;
  label: string;
  onRemove: () => void;
};

type FilterOverlayModalProps = {
  visible: boolean;
  title?: string;
  sections: readonly FilterOverlaySection[];
  onApply: () => void;
  onReset: () => void;
  onClose: () => void;
};

/** Reusable categorized filter overlay (bottom sheet modal) with Apply & Reset actions. */
export function FilterOverlayModal({
  visible,
  title = "Filter",
  sections,
  onApply,
  onReset,
  onClose,
}: FilterOverlayModalProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup filter"
          onPress={onClose}
          style={[styles.backdrop, { backgroundColor: colors.overlay }]}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={[styles.sheetHeader, { borderColor: colors.border }]}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>{title}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tutup filter"
              hitSlop={8}
              onPress={onClose}
              style={styles.closeButton}
            >
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
          >
            {sections.map((section) => (
              <View key={section.key} style={styles.section}>
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  {section.title}
                </Text>
                <View style={styles.chipWrap}>
                  {section.options.map((option) => {
                    const selected = option.value === section.value;
                    return (
                      <Pressable
                        key={option.value}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => section.onChange(option.value)}
                        style={({ pressed }) => [
                          styles.chip,
                          {
                            backgroundColor: selected
                              ? colors.primarySoft
                              : colors.surfaceAlt,
                            borderColor: selected ? colors.primary : colors.border,
                            opacity: pressed ? 0.85 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.bodySm,
                            {
                              color: selected ? colors.primary : colors.textSecondary,
                            },
                          ]}
                        >
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>

          <View
            style={[
              styles.footer,
              {
                borderColor: colors.border,
                paddingBottom: Math.max(spacing.lg, insets.bottom + spacing.sm),
              },
            ]}
          >
            <View style={styles.footerBtn}>
              <Button label="Reset" variant="outline" onPress={onReset} fullWidth />
            </View>
            <View style={styles.footerBtn}>
              <Button label="Terapkan" variant="primary" onPress={onApply} fullWidth />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

type FilterTriggerButtonProps = {
  activeCount: number;
  onPress: () => void;
};

/** Compact "Filter" button placed beside search fields with an active-count badge. */
export function FilterTriggerButton({ activeCount, onPress }: FilterTriggerButtonProps) {
  const { colors } = useTheme();
  const hasActive = activeCount > 0;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hasActive ? `Filter (${activeCount} aktif)` : "Filter"}
      onPress={onPress}
      style={({ pressed }) => [
        styles.trigger,
        {
          backgroundColor: hasActive ? colors.primarySoft : colors.surface,
          borderColor: hasActive ? colors.primary : colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Ionicons
        name="options-outline"
        size={18}
        color={hasActive ? colors.primary : colors.textPrimary}
      />
      <Text
        style={[
          typography.bodySm,
          { color: hasActive ? colors.primary : colors.textPrimary },
        ]}
      >
        Filter
      </Text>
      {hasActive ? (
        <View style={[styles.countBadge, { backgroundColor: colors.primary }]}>
          <Text style={[typography.caption, tabularNums, { color: colors.onPrimary }]}>
            {activeCount}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

type ActiveFilterPillsProps = {
  pills: readonly ActiveFilterPill[];
  onResetAll: () => void;
};

/** Compact removable pills showing currently active filters below the search bar. */
export function ActiveFilterPills({ pills, onResetAll }: ActiveFilterPillsProps) {
  const { colors } = useTheme();
  if (pills.length === 0) return null;

  return (
    <View style={styles.pillsRow}>
      {pills.map((pill) => (
        <Pressable
          key={pill.key}
          accessibilityRole="button"
          accessibilityLabel={`Hapus filter ${pill.label}`}
          hitSlop={6}
          onPress={pill.onRemove}
          style={({ pressed }) => [
            styles.activePill,
            {
              backgroundColor: colors.primarySoft,
              borderColor: colors.primaryBorder,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Text style={[typography.caption, { color: colors.primary }]}>{pill.label}</Text>
          <Ionicons name="close-circle" size={14} color={colors.primary} />
        </Pressable>
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Reset semua filter"
        hitSlop={6}
        onPress={onResetAll}
        style={({ pressed }) => [
          styles.resetPill,
          { opacity: pressed ? 0.65 : 1 },
        ]}
      >
        <Text style={[typography.caption, { color: colors.textMuted }]}>Reset</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderWidth: 1,
    borderBottomWidth: 0,
    maxHeight: "80%",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    gap: spacing.lg,
    padding: spacing.lg,
  },
  section: {
    gap: spacing.sm,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  footer: {
    flexDirection: "row",
    gap: spacing.md,
    padding: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerBtn: {
    flex: 1,
  },
  trigger: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  countBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: radii.full,
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  pillsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.xs,
  },
  activePill: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  resetPill: {
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
});
