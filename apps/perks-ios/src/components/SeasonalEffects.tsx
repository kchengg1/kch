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
  transient,
}: {
  spec: ParticleSpec;
  width: number;
  height: number;
  still: boolean;
  transient: boolean;
}) {
  const progress = useRef(new Animated.Value(still ? spec.delay / 6000 : 0)).current;

  useEffect(() => {
    if (still) return;
    progress.setValue(0);
    const delay = transient ? Math.round(spec.delay * 0.32) : spec.delay;
    const duration = transient ? Math.round(spec.duration * 0.65) : spec.duration;
    const fall = Animated.timing(progress, {
      toValue: 1,
      duration,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    const anim = Animated.sequence([Animated.delay(delay), transient ? fall : Animated.loop(fall)]);
    anim.start();
    return () => anim.stop();
  }, [progress, spec.delay, spec.duration, still, transient]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-spec.size - 8, height + 8],
  });
  const translateX = progress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, spec.sway, 0, -spec.sway, 0],
  });
  const opacity = still
    ? spec.opacity
    : progress.interpolate({
        inputRange: [0, 0.1, 0.82, 1],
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
 * When `durationMs` is provided, plays briefly on screen entry then smoothly fades out and stops.
 * Purely decorative: ignores touches, hidden from VoiceOver, and respects Reduce Motion.
 */
export const SeasonalParticles = React.memo(function SeasonalParticles({
  theme,
  count = 12,
  borderRadius = 16,
  durationMs,
}: {
  theme: SeasonalTheme;
  count?: number;
  borderRadius?: number;
  /** Optional total duration in ms before fading out and unmounting (e.g. 5500 for a brief flurry). */
  durationMs?: number;
}) {
  const { isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [finished, setFinished] = useState(false);
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const specs = useMemo(() => buildParticles(theme, count, isDark), [theme, count, isDark]);

  useEffect(() => {
    if (!durationMs || reduceMotion) return;
    setFinished(false);
    containerOpacity.setValue(1);
    const fadeMs = Math.min(1200, Math.round(durationMs * 0.25));
    const holdMs = Math.max(400, durationMs - fadeMs);
    const timer = setTimeout(() => {
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: fadeMs,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished: done }) => {
        if (done) setFinished(true);
      });
    }, holdMs);
    return () => {
      clearTimeout(timer);
      containerOpacity.stopAnimation();
    };
  }, [containerOpacity, durationMs, reduceMotion, theme.kind]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((prev) =>
      prev && prev.width === width && prev.height === height ? prev : { width, height },
    );
  };

  if (finished || (durationMs && reduceMotion)) return null;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={onLayout}
      style={[
        StyleSheet.absoluteFill,
        styles.clip,
        { borderRadius, opacity: containerOpacity, zIndex: 20 },
      ]}
    >
      {size
        ? specs.map((spec, i) => (
            <FallingParticle
              key={`${theme.kind}-${i}`}
              spec={spec}
              width={size.width}
              height={size.height}
              still={reduceMotion}
              transient={Boolean(durationMs)}
            />
          ))
        : null}
    </Animated.View>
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
