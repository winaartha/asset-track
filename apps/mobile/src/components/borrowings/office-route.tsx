import { Ionicons } from "@expo/vector-icons";
import { Text, type StyleProp, type TextStyle } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { borrowingRouteLabel, borrowingRouteParts } from "@/lib/borrowing-format";

type Props = {
  source: string | null | undefined;
  target: string | null | undefined;
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
};

/** "Source -> Target" with a vector arrow; screen readers get the plain label. */
export function OfficeRoute({ source, target, numberOfLines, style }: Props) {
  const { colors } = useTheme();
  const parts = borrowingRouteParts(source, target);
  return (
    <Text
      numberOfLines={numberOfLines}
      style={style}
      accessibilityLabel={borrowingRouteLabel(source, target)}
    >
      {parts.source} <Ionicons name="arrow-forward" size={14} color={colors.textMuted} />{" "}
      {parts.target}
    </Text>
  );
}
