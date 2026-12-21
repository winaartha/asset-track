import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet } from "react-native";

import { TextField, type TextFieldProps } from "@/components/ui/text-field";
import { useTheme } from "@/hooks/use-theme";

export type SearchFieldProps = Omit<TextFieldProps, "rightAccessory" | "value" | "onChangeText"> & {
  value: string;
  onChangeText: (text: string) => void;
  onClear?: () => void;
  clearAccessibilityLabel?: string;
};

/** Live-search TextField with an automatic clear (X) button when non-empty. */
export function SearchField({
  value,
  onChangeText,
  onClear,
  clearAccessibilityLabel = "Hapus kata kunci pencarian",
  autoCapitalize = "none",
  autoCorrect = false,
  returnKeyType = "search",
  ...rest
}: SearchFieldProps) {
  const { colors } = useTheme();
  const hasValue = value.length > 0;

  const handleClear = () => {
    if (onClear) onClear();
    else onChangeText("");
  };

  return (
    <TextField
      {...rest}
      value={value}
      onChangeText={onChangeText}
      autoCapitalize={autoCapitalize}
      autoCorrect={autoCorrect}
      returnKeyType={returnKeyType}
      rightAccessory={
        hasValue ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={clearAccessibilityLabel}
            hitSlop={6}
            onPress={handleClear}
            style={({ pressed }) => [
              styles.clearBtn,
              { opacity: pressed ? 0.65 : 1 },
            ]}
          >
            <Ionicons
              name="close-circle"
              size={18}
              color={colors.textMuted}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            />
          </Pressable>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  clearBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
});
