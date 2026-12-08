import { forwardRef, type ComponentRef, type ReactNode } from "react";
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
import { fontFamilies, minTouchTarget, radii, spacing } from "@/theme/tokens";

export type TextFieldProps = Omit<TextInputProps, "style"> & {
  label?: string;
  /** Inline validation message; also switches the field to the error style. */
  error?: string;
  /** Helper text shown when there is no error. */
  hint?: string;
  required?: boolean;
  /** Rendered inside the field on the right (e.g. a reveal-password toggle). */
  rightAccessory?: ReactNode;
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
    rightAccessory,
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

      <View style={styles.inputWrap}>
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
            rightAccessory ? styles.inputWithAccessory : null,
            {
              borderColor: hasError ? colors.danger : colors.borderStrong,
              backgroundColor: hasError ? colors.dangerBg : colors.surface,
              color: colors.textPrimary,
            },
            !editable && { backgroundColor: colors.surfaceAlt, color: colors.textMuted },
            inputStyle,
          ]}
        />
        {rightAccessory ? <View style={styles.accessory}>{rightAccessory}</View> : null}
      </View>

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
    fontFamily: fontFamilies.bodySemi,
  },
  inputWrap: {
    position: "relative",
    justifyContent: "center",
  },
  input: {
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.sm,
    borderWidth: 1,
    fontSize: 14,
    fontFamily: fontFamilies.body,
  },
  inputWithAccessory: {
    paddingRight: 60,
  },
  accessory: {
    position: "absolute",
    top: 0,
    right: spacing.sm,
    bottom: 0,
    justifyContent: "center",
  },
  message: {
    fontSize: 12,
    fontWeight: "500",
    fontFamily: fontFamilies.bodyMedium,
  },
});
