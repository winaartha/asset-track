import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import type { Role } from "@/lib/session";
import { badgeLayout, badgeText, roleBadge } from "@/theme/tokens";

type Props = {
  role: Role;
  style?: StyleProp<ViewStyle>;
};

/** Role badge, one color per role from the `roleBadge` token map. */
export function RoleBadge({ role, style }: Props) {
  const token = roleBadge[role];

  return (
    <View
      accessibilityLabel={`Role ${token.label}`}
      style={[
        styles.badge,
        {
          backgroundColor: token.bg,
          borderColor: token.border,
        },
        style,
      ]}
    >
      <Text style={[badgeText, { color: token.color }]}>{token.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    ...badgeLayout,
  },
});
