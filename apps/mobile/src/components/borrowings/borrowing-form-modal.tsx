import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Button } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { radii, spacing, typography } from "@/theme/tokens";

type Props = {
  visible: boolean;
  title: string;
  description?: string;
  submitLabel: string;
  /** Destructive submits (reject, cancel) use the danger tone. */
  destructive?: boolean;
  loading?: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
};

/**
 * Modal shell for borrowing actions that need input (reason, new date,
 * inspection). Matches `ConfirmDialog`: backdrop and Android back cancel
 * unless a request is in flight, and the card is announced as modal.
 */
export function BorrowingFormModal({
  visible,
  title,
  description,
  submitLabel,
  destructive = false,
  loading = false,
  onSubmit,
  onCancel,
  children,
}: Props) {
  const { colors } = useTheme();

  const dismiss = () => {
    if (!loading) onCancel();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={dismiss}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[styles.overlay, { backgroundColor: colors.overlay }]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={dismiss}
          accessibilityRole="button"
          accessibilityLabel="Tutup dialog"
        />
        <View
          accessibilityViewIsModal
          importantForAccessibility="yes"
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <ScrollView
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              {title}
            </Text>
            {description ? (
              <Text
                style={[typography.bodySm, { color: colors.textSecondary }]}
              >
                {description}
              </Text>
            ) : null}
            {children}
          </ScrollView>
          <View style={styles.actions}>
            <Button
              label="Batal"
              onPress={dismiss}
              variant="outline"
              size="sm"
              disabled={loading}
            />
            <Button
              label={submitLabel}
              onPress={onSubmit}
              variant={destructive ? "danger" : "primary"}
              size="sm"
              loading={loading}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  card: {
    width: "100%",
    maxWidth: 460,
    maxHeight: "85%",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    elevation: 12,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
  },
  body: {
    gap: spacing.sm,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: spacing.sm,
  },
});
