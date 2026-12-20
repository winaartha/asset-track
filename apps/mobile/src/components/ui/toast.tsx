import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, type ReactNode } from "react";
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "@/hooks/use-theme";
import type { ToastItem, ToastTone } from "@/lib/toast";
import { useToastStore } from "@/store/toast";
import {
  fontFamilies,
  fontSizes,
  minTouchTarget,
  radii,
  spacing,
} from "@/theme/tokens";

const useNativeDriver = Platform.OS !== "web";

/** Matches the dark `.toast` surface from `docs/design/style-guide.html`. */
const TOAST_BACKGROUND = "#0F172A";
const TOAST_TEXT = "#F8FAFC";
const TOAST_MUTED = "#CBD5E1";

const TONE_ACCENT: Record<ToastTone, string> = {
  success: "#4ADE80",
  error: "#F87171",
  info: "#38BDF8",
};

type ToastCardProps = {
  toast: ToastItem;
  onDismiss: () => void;
};

function ToastCard({ toast, onDismiss }: ToastCardProps) {
  const { colors } = useTheme();
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(-12)).current;

  useEffect(() => {
    const animation = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 180,
        useNativeDriver,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [opacity, translateY]);

  useEffect(() => {
    if (toast.duration === null) return;
    const timer = setTimeout(onDismiss, toast.duration);
    return () => clearTimeout(timer);
  }, [toast.id, toast.duration, onDismiss]);

  const isError = toast.tone === "error";
  const accent = TONE_ACCENT[toast.tone];

  return (
    <Animated.View
      testID={`toast-${toast.tone}`}
      accessibilityRole={isError ? "alert" : "text"}
      accessibilityLiveRegion={isError ? "assertive" : "polite"}
      accessibilityLabel={`${toast.title}. ${toast.message}`}
      style={[
        styles.card,
        {
          opacity,
          transform: [{ translateY }],
          borderColor: colors.borderStrong,
        },
      ]}
    >
      <View style={[styles.accent, { backgroundColor: accent }]} />

      <View style={styles.content}>
        <Text style={[styles.title, { color: accent }]}>{toast.title}</Text>
        <Text style={styles.message}>{toast.message}</Text>
      </View>

      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel={
          isError ? "Tutup pesan kesalahan" : "Tutup notifikasi"
        }
        hitSlop={8}
        style={({ pressed }) => [
          styles.closeButton,
          isError && styles.closeButtonError,
          {
            borderColor: isError ? TONE_ACCENT.error : "transparent",
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <Text
          style={[
            styles.closeLabel,
            isError && { color: TOAST_TEXT },
          ]}
        >
          {isError ? "Tutup" : <Ionicons name="close" size={16} color={TOAST_MUTED} />}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

/** Global toasts above the navigator; they float over content so layout never shifts. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      {children}
      <View
        pointerEvents="box-none"
        style={[styles.viewport, { top: insets.top + spacing.sm }]}
      >
        {toasts.map((item) => (
          <ToastCard
            key={item.id}
            toast={item}
            onDismiss={() => dismiss(item.id)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  viewport: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 1000,
    elevation: 1000,
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  card: {
    width: "100%",
    maxWidth: 480,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
    backgroundColor: TOAST_BACKGROUND,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    elevation: 12,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 16,
  },
  accent: {
    width: 4,
    alignSelf: "stretch",
    borderRadius: radii.full,
    minHeight: 32,
  },
  content: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: fontSizes.sm,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
    letterSpacing: 0.2,
  },
  message: {
    color: TOAST_TEXT,
    fontSize: fontSizes.bodySm,
    fontWeight: "500",
    lineHeight: 18,
    fontFamily: fontFamilies.bodyMedium,
  },
  closeButton: {
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
    borderRadius: radii.sm,
  },
  closeButtonError: {
    borderWidth: 1,
  },
  closeLabel: {
    color: TOAST_MUTED,
    fontSize: fontSizes.bodySm,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
});
