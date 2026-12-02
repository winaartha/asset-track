import { forwardRef, type ComponentRef } from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { minTouchTarget, radii, spacing } from "@/theme/tokens";

export type TextFieldProps = Omit<TextInputProps, "style"> & {
  label?: string;
  /** Inline validation message; also switches the field to the error style. */
  error?: string;
  /** Helper text shown when there is no error. */
  hint?: string;
  required?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
};

/** React Native 0.88 exposes the TextInput instance through this ref type. */
export type TextFieldRef = ComponentRef<typeof TextInput>;

/**
 * Form validation wrapper (style guide section 7, state 4): label, 44px input,
 * red border/background plus an inline message when invalid.
 */
export const TextField = forwardRef<TextFieldRef, TextFieldProps>(function TextField(
  {
    label,
    error,
    hint,
    required = false,
    containerStyle,
    inputStyle,
    editable = true,
    accessibilityLabel,
    ...inputProps
  },
  ref,
) {
  const { colors } = useTheme();
  const hasError = Boolean(error);
  const description = error ?? hint;

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <Text style={[styles.label, { color: colors.textPrimary }]}>
          {label}
          {required ? <Text style={{ color: colors.danger }}> *</Text> : null}
        </Text>
      ) : null}

      <TextInput
        ref={ref}
        {...inputProps}
        editable={editable}
        accessibilityLabel={
          accessibilityLabel ?? (description ? `${label ?? "Input"}, ${description}` : label)
        }
        placeholderTextColor={colors.textMuted}
        style={[
          styles.input,
          {
            borderColor: hasError ? colors.danger : colors.borderStrong,
            backgroundColor: hasError ? colors.dangerBg : colors.surface,
            color: colors.textPrimary,
          },
          !editable && { backgroundColor: colors.surfaceAlt, color: colors.textMuted },
          inputStyle,
        ]}
      />

      {hasError ? (
        <Text accessibilityLiveRegion="polite" style={[styles.message, { color: colors.danger }]}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={[styles.message, { color: colors.textMuted }]}>{hint}</Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
  },
  input: {
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.sm,
    borderWidth: 1,
    fontSize: 14,
  },
  message: {
    fontSize: 12,
    fontWeight: "500",
  },
});
