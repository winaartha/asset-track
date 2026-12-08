import { useState } from "react";
import { Pressable, Text } from "react-native";

import { TextField, type TextFieldProps } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { fontFamilies } from "@/theme/tokens";

type Props = Omit<TextFieldProps, "secureTextEntry" | "rightAccessory">;

/** Password input with an accessible reveal/hide control. */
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
        >
          <Text
            style={{
              color: colors.primary,
              fontSize: 12,
              fontWeight: "600",
              fontFamily: fontFamilies.bodySemi,
            }}
          >
            {visible ? "Tutup" : "Lihat"}
          </Text>
        </Pressable>
      }
    />
  );
}
