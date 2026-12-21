import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "@/hooks/use-theme";
import { radii, spacing, typography } from "@/theme/tokens";

export type OfficeDropdownOption = {
  value: string;
  label: string;
};

type Props = {
  label?: string;
  options: readonly OfficeDropdownOption[];
  value: string;
  onChange: (value: string) => void;
};

/** Dropdown selector for switching offices on Office Dashboard without overflowing chip rows. */
export function OfficeDropdown({
  label = "Kantor",
  options,
  value,
  onChange,
}: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);

  const selectedLabel =
    options.find((opt) => opt.value === value)?.label ?? "Pilih kantor";

  return (
    <View style={styles.wrap}>
      <Text style={[typography.caption, { color: colors.textMuted }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selectedLabel}. Ketuk untuk memilih kantor`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.trigger,
          {
            backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <View style={styles.triggerLeft}>
          <Ionicons
            name="business-outline"
            size={18}
            color={colors.primary}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[typography.body, styles.triggerText, { color: colors.textPrimary }]}
          >
            {selectedLabel}
          </Text>
        </View>
        <Ionicons
          name="chevron-down"
          size={18}
          color={colors.textSecondary}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tutup pilihan kantor"
            onPress={() => setOpen(false)}
            style={[styles.backdrop, { backgroundColor: colors.overlay }]}
          />
          <View
            accessibilityViewIsModal
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                paddingBottom: Math.max(spacing.lg, insets.bottom + spacing.sm),
              },
            ]}
          >
            <View style={[styles.sheetHeader, { borderColor: colors.border }]}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Pilih Kantor
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tutup pilihan kantor"
                onPress={() => setOpen(false)}
                style={({ pressed }) => [
                  styles.closeBtn,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <Ionicons
                  name="close"
                  size={20}
                  color={colors.textSecondary}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                />
              </Pressable>
            </View>

            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
            >
              {options.map((option) => {
                const selected = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.optionRow,
                      {
                        backgroundColor: selected
                          ? colors.primarySoft
                          : pressed
                            ? colors.surfaceAlt
                            : colors.surface,
                        borderColor: selected ? colors.primaryBorder : colors.border,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      style={[
                        typography.body,
                        styles.optionText,
                        { color: selected ? colors.primary : colors.textPrimary },
                      ]}
                    >
                      {option.label}
                    </Text>
                    {selected ? (
                      <Ionicons
                        name="checkmark"
                        size={20}
                        color={colors.primary}
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.xs,
  },
  trigger: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  triggerLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  triggerText: {
    flex: 1,
  },
  modalRoot: {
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
    maxHeight: "70%",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    gap: spacing.sm,
    padding: spacing.lg,
  },
  optionRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  optionText: {
    flex: 1,
  },
});
