import React from "react";
import { Text, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { getAndroidIconRotation, getAndroidIoniconName } from "../lib/android-icons";

export interface AndroidIconProps {
  name: string;
  size: number;
  color: string;
  fallback?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Vector icon renderer for Android (and non-iOS platforms).
 * Kept in its own platform-resolved module (`AndroidIcon.ios.tsx` is a no-op)
 * so iOS bundles never pull in `@expo/vector-icons` or `expo-font`.
 */
export const AndroidIcon = React.memo(function AndroidIcon({
  name,
  size,
  color,
  fallback,
  style,
}: AndroidIconProps) {
  const ionicon = getAndroidIoniconName(name);
  if (ionicon) {
    const rotation = getAndroidIconRotation(name);
    return (
      <Ionicons
        name={ionicon}
        size={size}
        color={color}
        style={[
          style as StyleProp<TextStyle>,
          rotation ? { transform: [{ rotate: rotation }] } : undefined,
        ]}
      />
    );
  }
  return (
    <Text
      style={[
        { fontSize: Math.round(size * 0.88), color, fontWeight: "700" },
        style as StyleProp<TextStyle>,
      ]}
    >
      {fallback ?? "•"}
    </Text>
  );
});
