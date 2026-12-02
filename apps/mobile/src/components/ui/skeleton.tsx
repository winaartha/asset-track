import { useEffect, useRef } from "react";
import {
  Animated,
  Platform,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { radii } from "@/theme/tokens";

type Props = {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Shimmer placeholder used by `LoadingState`.
 *
 * React Native has no CSS gradients, so the shimmer is an opacity pulse on the
 * `surfaceAlt` block. Sizes default to the list-row shape from the style guide
 * to avoid layout shift once data arrives.
 */
export function Skeleton({ width = "100%", height = 14, radius = radii.xs, style }: Props) {
  const { colors } = useTheme();
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    // Native driver is unavailable on web; the animation runs on the JS thread
    // there, which is fine for an opacity-only loop.
    const useNativeDriver = Platform.OS !== "web";
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 750, useNativeDriver }),
        Animated.timing(opacity, { toValue: 0.45, duration: 750, useNativeDriver }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      testID="skeleton"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { width, height, borderRadius: radius, backgroundColor: colors.surfaceAlt, opacity },
        style,
      ]}
    />
  );
}
