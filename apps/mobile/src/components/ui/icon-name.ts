import type { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";

/** Every icon in the app comes from Ionicons; use this type for icon props. */
export type IconName = ComponentProps<typeof Ionicons>["name"];
