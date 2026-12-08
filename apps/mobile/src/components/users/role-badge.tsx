import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import type { Role } from "@/lib/session";
import { radii, roleBadge, spacing, typography } from "@/theme/tokens";

type Props = {
  role: Role;
  style?: StyleProp<ViewStyle>;
};

/**
 * RBAC role badge (style guide section 03): one colour per role, from the
 * shared `roleBadge` token map.
 */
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
      <Text style={[styles.label, { color: token.color }]}>{token.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  label: {
    fontSize: typography.caption.fontSize,
    lineHeight: typography.caption.lineHeight,
    fontWeight: typography.caption.fontWeight,
    fontFamily: typography.caption.fontFamily,
  },
});
