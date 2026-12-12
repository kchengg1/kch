import type React from "react";
import type { StyleProp, ViewStyle } from "react-native";

export interface AndroidIconProps {
  name: string;
  size: number;
  color: string;
  fallback?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * iOS no-op stub: iOS renders native SF Symbols via `expo-symbols`, so this file
 * ensures Metro never bundles `@expo/vector-icons` or `expo-font` into iOS OTA updates.
 */
export const AndroidIcon: React.FC<AndroidIconProps> = () => null;
