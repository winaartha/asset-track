import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet } from "react-native";

import { TextField, type TextFieldProps } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { minTouchTarget, radii } from "@/theme/tokens";

type Props = Omit<TextFieldProps, "secureTextEntry" | "rightAccessory">;

/** Password input with an accessible reveal/hide icon control. */
export function PasswordField(props: Props) {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);

  return (
    <TextField
      {...props}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      rightAccessory={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
          onPress={() => setVisible((current) => !current)}
          hitSlop={8}
          style={({ pressed }) => [
            styles.toggle,
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Ionicons
            name={visible ? "eye-off-outline" : "eye-outline"}
            size={20}
            color={colors.primary}
          />
        </Pressable>
      }
    />
  );
}

const styles = StyleSheet.create({
  toggle: {
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
  },
});
