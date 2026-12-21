import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { useTheme } from "../lib/theme";
import {
  buildParticles,
  getSeasonalTheme,
  type ParticleSpec,
  type SeasonalTheme,
} from "../lib/seasonal";

/** Returns the active holiday theme for `today`, or null when out of season or disabled in Settings. */
export function useSeasonalTheme(today: string): SeasonalTheme | null {
  const { holidayEffects } = useTheme();
  return useMemo(() => (holidayEffects ? getSeasonalTheme(today) : null), [holidayEffects, today]);
}

function useReduceMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (mounted) setReduced(value);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

const FallingParticle = React.memo(function FallingParticle({
  spec,
  width,
  height,
  still,
}: {
  spec: ParticleSpec;
  width: number;
  height: number;
  still: boolean;
}) {
  const progress = useRef(new Animated.Value(still ? spec.delay / 6000 : 0)).current;

  useEffect(() => {
    if (still) return;
    progress.setValue(0);
    const anim = Animated.sequence([
      Animated.delay(spec.delay),
      Animated.loop(
        Animated.timing(progress, {
          toValue: 1,
          duration: spec.duration,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ),
    ]);
    anim.start();
    return () => anim.stop();
  }, [progress, spec.delay, spec.duration, still]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-spec.size - 4, height + 4],
  });
  const translateX = progress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, spec.sway, 0, -spec.sway, 0],
  });
  const opacity = still
    ? spec.opacity
    : progress.interpolate({
        inputRange: [0, 0.08, 0.85, 1],
        outputRange: [0, spec.opacity, spec.opacity, 0],
      });

  return (
    <Animated.Text
      style={[
        styles.particle,
        {
          left: spec.x * width,
          fontSize: spec.size,
          lineHeight: spec.size + 2,
          color: spec.color,
          opacity,
          transform: [{ translateX }, { translateY }],
        },
      ]}
    >
      {spec.glyph}
    </Animated.Text>
  );
});

/**
 * Gentle snowfall (Christmas) or drifting sparkles (New Year) clipped to its parent.
 * Purely decorative: ignores touches, hidden from VoiceOver, and stays still with Reduce Motion.
 */
export const SeasonalParticles = React.memo(function SeasonalParticles({
  theme,
  count = 12,
  borderRadius = 16,
}: {
  theme: SeasonalTheme;
  count?: number;
  borderRadius?: number;
}) {
  const { isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const specs = useMemo(() => buildParticles(theme, count, isDark), [theme, count, isDark]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((prev) =>
      prev && prev.width === width && prev.height === height ? prev : { width, height },
    );
  };

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={onLayout}
      style={[StyleSheet.absoluteFill, styles.clip, { borderRadius }]}
    >
      {size
        ? specs.map((spec, i) => (
            <FallingParticle
              key={`${theme.kind}-${i}`}
              spec={spec}
              width={size.width}
              height={size.height}
              still={reduceMotion}
            />
          ))
        : null}
    </View>
  );
});

/** Small festive pill shown under the Overview large title. */
export const SeasonalGreeting = React.memo(function SeasonalGreeting({
  theme,
}: {
  theme: SeasonalTheme;
}) {
  const { isDark } = useTheme();
  const tint = isDark ? theme.pill.dark : theme.pill.light;
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={theme.greeting}
      style={[styles.pill, { backgroundColor: tint.bg, borderColor: tint.border }]}
    >
      <Text style={styles.pillEmoji}>{theme.emoji}</Text>
      <Text style={[styles.pillText, { color: tint.ink }]} numberOfLines={1}>
        {theme.greeting}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  clip: {
    overflow: "hidden",
  },
  particle: {
    position: "absolute",
    top: 0,
    fontWeight: "600",
  },
  pill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth * 2,
    marginTop: -8,
  },
  pillEmoji: {
    fontSize: 14,
  },
  pillText: {
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
});
