import React, { useMemo, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { AppIcon, NUM_STYLE, useTheme } from "./ui";
import { formatCents, formatSignedCents } from "../lib/format";
import { tapHaptic } from "../lib/haptics";
import type { MonthlyCapturePoint, ValueCategorySlice } from "../lib/insights";

/**
 * Pure React Native circular progress ring (zero native SVG dependencies — 100% Expo OTA compatible).
 */
export const CircularProgressRing = React.memo(function CircularProgressRing({
  pct,
  size = 64,
  stroke = 6,
  done = false,
}: {
  pct: number;
  size?: number;
  stroke?: number;
  done?: boolean;
}) {
  const { colors } = useTheme();
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const half = size / 2;
  const ringColor = done ? colors.greenFill : colors.primary;
  const trackColor = colors.border;

  // Right half covers 0..50% (0..180deg), left half covers 50..100% (0..180deg).
  const rightDeg = Math.min(clamped, 50) * 3.6 - 180;
  const leftDeg = Math.max(clamped - 50, 0) * 3.6 - 180;

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      {/* Base Track */}
      <View
        style={{
          position: "absolute",
          width: size,
          height: size,
          borderRadius: half,
          borderWidth: stroke,
          borderColor: trackColor,
        }}
      />

      {/* Right half clip (0% -> 50%) */}
      <View
        style={{
          position: "absolute",
          right: 0,
          top: 0,
          width: half,
          height: size,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            position: "absolute",
            right: 0,
            top: 0,
            width: size,
            height: size,
            borderRadius: half,
            borderWidth: stroke,
            borderColor: "transparent",
            borderTopColor: clamped > 0 ? ringColor : "transparent",
            borderRightColor: clamped > 0 ? ringColor : "transparent",
            transform: [{ rotate: `${rightDeg + 45}deg` }],
          }}
        />
      </View>

      {/* Left half clip (50% -> 100%) */}
      {clamped > 50 ? (
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: half,
            height: size,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: size,
              height: size,
              borderRadius: half,
              borderWidth: stroke,
              borderColor: "transparent",
              borderBottomColor: ringColor,
              borderLeftColor: ringColor,
              transform: [{ rotate: `${leftDeg + 45}deg` }],
            }}
          />
        </View>
      ) : null}

      {/* Center Label */}
      {done ? (
        <AppIcon
          name="checkmark"
          size={size >= 60 ? 20 : 14}
          color={colors.greenFill}
          weight="bold"
          fallback="✓"
        />
      ) : (
        <Text
          style={[
            NUM_STYLE,
            {
              fontSize: size >= 60 ? 15 : 12,
              fontWeight: "800",
              color: colors.ink,
              letterSpacing: -0.3,
            },
          ]}
        >
          {clamped}%
        </Text>
      )}
    </View>
  );
});

/**
 * Compact 6-month sparkline for Today's Net Value Bento tile.
 * Uses pure React Native Views + LinearGradient for crisp anti-aliased rendering with zero native deps.
 */
export const MiniSparkline = React.memo(function MiniSparkline({
  values,
  height = 36,
}: {
  values: number[];
  height?: number;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(140);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 10 && Math.abs(w - width) > 1) setWidth(w);
  };

  const pts = useMemo(() => {
    const list = values.length >= 2 ? values : [0, values[0] ?? 0];
    const max = Math.max(1, ...list);
    const min = Math.min(...list);
    const span = Math.max(1, max - min);
    const padX = 5;
    const padTop = 6;
    const padBot = 5;
    const plotW = Math.max(20, width - padX * 2);
    const plotH = Math.max(12, height - padTop - padBot);

    return list.map((v, i) => ({
      x: padX + (i / (list.length - 1)) * plotW,
      y: padTop + plotH - ((v - min) / span) * plotH,
    }));
  }, [values, width, height]);

  const last = pts[pts.length - 1];
  const fadeTop = colors.isDark ? "rgba(77, 163, 255, 0.24)" : "rgba(37, 125, 224, 0.16)";

  return (
    <View style={{ width: "100%", height, position: "relative" }} onLayout={handleLayout}>
      {/* Soft vertical area fade slices */}
      {pts.slice(0, -1).map((p, i) => {
        const next = pts[i + 1]!;
        const segW = Math.max(1, next.x - p.x);
        const topY = (p.y + next.y) / 2;
        const barH = Math.max(2, height - topY);
        return (
          <LinearGradient
            key={`fade-${i}`}
            colors={[fadeTop, "rgba(37, 125, 224, 0)"]}
            style={{
              position: "absolute",
              left: p.x,
              top: topY,
              width: segW + 0.5,
              height: barH,
            }}
          />
        );
      })}

      {/* 2.5px connected line segments */}
      {pts.slice(0, -1).map((p, i) => {
        const next = pts[i + 1]!;
        const dx = next.x - p.x;
        const dy = next.y - p.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);
        const cx = (p.x + next.x) / 2;
        const cy = (p.y + next.y) / 2;
        return (
          <View
            key={`seg-${i}`}
            style={{
              position: "absolute",
              left: cx - len / 2,
              top: cy - 1.25,
              width: len + 0.5,
              height: 2.5,
              borderRadius: 1.25,
              backgroundColor: colors.primary,
              transform: [{ rotate: `${angle}rad` }],
            }}
          />
        );
      })}

      {/* White-ring end dot */}
      {last ? (
        <View
          style={{
            position: "absolute",
            left: last.x - 5,
            top: last.y - 5,
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: colors.primary,
            borderWidth: 2,
            borderColor: colors.card,
          }}
        />
      ) : null}
    </View>
  );
});

/**
 * Interactive 12-month Cumulative Area Chart:
 * - 2.5px #257de0 line with soft gradient fade underneath
 * - Dashed annual fees reference line labelled at left
 * - Month initials underneath + 10px white-ring active dot
 * - Tap or scrub across the chart to inspect any month with a dark floating tooltip
 */
export const CumulativeAreaChart = React.memo(function CumulativeAreaChart({
  points,
  feesCents,
  height = 148,
}: {
  points: MonthlyCapturePoint[];
  feesCents: number;
  height?: number;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(310);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 40 && Math.abs(w - width) > 1) setWidth(w);
  };

  const padL = 6;
  const padR = 10;
  const padT = 26;
  const padB = 24;
  const plotW = Math.max(40, width - padL - padR);
  const plotH = Math.max(40, height - padT - padB);

  const { coords, refY, lastElapsedIdx } = useMemo(() => {
    const maxData = Math.max(10000, feesCents * 1.15, ...points.map((p) => p.valueCents));
    const maxY = maxData * 1.08;
    const xFor = (i: number) => padL + (i / Math.max(1, points.length - 1)) * plotW;
    const yFor = (v: number) => padT + plotH - (v / maxY) * plotH;

    let lastIdx = points.length - 1;
    for (let i = points.length - 1; i >= 0; i--) {
      if (!points[i]?.isFuture) {
        lastIdx = i;
        break;
      }
    }

    return {
      coords: points.map((p, i) => ({ ...p, x: xFor(i), y: yFor(p.valueCents) })),
      refY: feesCents > 0 ? yFor(feesCents) : null,
      lastElapsedIdx: lastIdx,
    };
  }, [points, feesCents, plotW, plotH]);

  const handleTouch = (event: GestureResponderEvent) => {
    const relX = Math.max(0, Math.min(plotW, event.nativeEvent.locationX - padL));
    const idx = Math.round((relX / plotW) * Math.max(1, coords.length - 1));
    if (idx !== activeIdx) {
      tapHaptic();
      setActiveIdx(idx);
    }
  };

  const selectedIdx = activeIdx ?? lastElapsedIdx;
  const activePt = coords[selectedIdx] ?? coords[coords.length - 1];
  const diffCents = activePt ? activePt.valueCents - feesCents : 0;
  const fadeTop = colors.isDark ? "rgba(77, 163, 255, 0.28)" : "rgba(37, 125, 224, 0.18)";
  const tooltipBg = colors.isDark ? "#F4F6FA" : "#101828";
  const tooltipFg = colors.isDark ? "#101828" : "#FFFFFF";
  const dashCount = Math.max(8, Math.floor(plotW / 9));

  return (
    <View style={{ width: "100%", height, position: "relative" }} onLayout={handleLayout}>
      {/* Interactive Scrub Tooltip */}
      {activeIdx !== null && activePt ? (
        <View
          pointerEvents="none"
          style={[
            chartStyles.tooltip,
            {
              backgroundColor: tooltipBg,
              left: Math.max(0, Math.min(width - 178, activePt.x - 86)),
            },
          ]}
        >
          <Text
            style={[chartStyles.tooltipText, NUM_STYLE, { color: tooltipFg }]}
            numberOfLines={1}
          >
            {activePt.label} · {formatCents(activePt.valueCents)}
            {feesCents > 0 ? ` (${formatSignedCents(diffCents)})` : ""}
          </Text>
        </View>
      ) : null}

      {/* Dashed Annual Fees Reference Line */}
      {refY !== null ? (
        <>
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: padL,
              right: padR,
              top: refY,
              flexDirection: "row",
              justifyContent: "space-between",
            }}
          >
            {Array.from({ length: dashCount }).map((_, idx) => (
              <View
                key={`dash-${idx}`}
                style={{
                  width: 4,
                  height: 1.25,
                  borderRadius: 1,
                  backgroundColor: colors.faint,
                  opacity: 0.65,
                }}
              />
            ))}
          </View>
          <Text
            pointerEvents="none"
            style={[
              chartStyles.refLabel,
              NUM_STYLE,
              {
                top: Math.max(padT - 12, refY - 15),
                left: padL,
                color: colors.muted,
              },
            ]}
          >
            {formatCents(feesCents)} fees
          </Text>
        </>
      ) : null}

      {/* Area Gradient Columns */}
      {coords.slice(0, -1).map((p, i) => {
        const next = coords[i + 1]!;
        const segW = Math.max(1, next.x - p.x);
        const topY = (p.y + next.y) / 2;
        const barH = Math.max(2, padT + plotH - topY);
        return (
          <LinearGradient
            key={`area-${i}`}
            pointerEvents="none"
            colors={[fadeTop, "rgba(37, 125, 224, 0)"]}
            style={{
              position: "absolute",
              left: p.x,
              top: topY,
              width: segW + 0.5,
              height: barH,
              opacity: next.isFuture ? 0.35 : 1,
            }}
          />
        );
      })}

      {/* 2.5px Line Segments */}
      {coords.slice(0, -1).map((p, i) => {
        const next = coords[i + 1]!;
        const dx = next.x - p.x;
        const dy = next.y - p.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);
        const cx = (p.x + next.x) / 2;
        const cy = (p.y + next.y) / 2;
        return (
          <View
            key={`line-${i}`}
            pointerEvents="none"
            style={{
              position: "absolute",
              left: cx - len / 2,
              top: cy - 1.25,
              width: len + 0.5,
              height: 2.5,
              borderRadius: 1.25,
              backgroundColor: colors.primary,
              opacity: next.isFuture ? 0.45 : 1,
              transform: [{ rotate: `${angle}rad` }],
            }}
          />
        );
      })}

      {/* Active Vertical Crosshair */}
      {activeIdx !== null && activePt ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: activePt.x - 0.75,
            top: padT,
            width: 1.5,
            height: plotH,
            backgroundColor: colors.primary,
            opacity: 0.4,
          }}
        />
      ) : null}

      {/* 11px White-Ring Active Dot */}
      {activePt ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: activePt.x - 5.5,
            top: activePt.y - 5.5,
            width: 11,
            height: 11,
            borderRadius: 5.5,
            backgroundColor: colors.primary,
            borderWidth: 2.5,
            borderColor: colors.card,
          }}
        />
      ) : null}

      {/* Month Initials */}
      {coords.map((p, i) => {
        const isSel = i === selectedIdx;
        return (
          <Text
            key={`lbl-${i}`}
            pointerEvents="none"
            style={{
              position: "absolute",
              left: p.x - 10,
              bottom: 2,
              width: 20,
              textAlign: "center",
              fontSize: 12,
              fontWeight: isSel ? "800" : "600",
              color: isSel ? colors.ink : colors.muted,
            }}
          >
            {p.initial}
          </Text>
        );
      })}

      {/* Transparent Press/Scrub Surface */}
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel="Cumulative value chart by month. Tap to inspect."
        onPress={handleTouch}
        onLongPress={handleTouch}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
});

/**
 * 10px stacked category breakdown bar with 2px gaps and rounded ends.
 */
export const CategoryStackedBar = React.memo(function CategoryStackedBar({
  slices,
  selectedKey,
  onSelect,
}: {
  slices: ValueCategorySlice[];
  selectedKey: string | null;
  onSelect?: (key: ValueCategorySlice["key"]) => void;
}) {
  const { colors } = useTheme();
  const nonZero = slices.filter((s) => s.amountCents > 0);
  const total = nonZero.reduce((sum, s) => sum + s.amountCents, 0);

  if (total <= 0) {
    return (
      <View
        style={{
          height: 10,
          borderRadius: 999,
          backgroundColor: colors.border,
          width: "100%",
        }}
      />
    );
  }

  return (
    <View style={chartStyles.catBarRow}>
      {nonZero.map((s) => {
        const dimmed = selectedKey !== null && selectedKey !== s.key;
        return (
          <Pressable
            key={s.key}
            accessibilityRole="button"
            accessibilityLabel={`${s.key} ${formatCents(s.amountCents)}`}
            onPress={() => {
              tapHaptic();
              onSelect?.(s.key);
            }}
            style={{
              flex: Math.max(0.06, s.amountCents / total),
              height: 10,
              borderRadius: 999,
              backgroundColor: s.color,
              opacity: dimmed ? 0.28 : 1,
            }}
          />
        );
      })}
    </View>
  );
});

const chartStyles = StyleSheet.create({
  tooltip: {
    position: "absolute",
    top: 0,
    zIndex: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    shadowColor: "#000000",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  tooltipText: {
    fontSize: 12,
    fontWeight: "800",
  },
  refLabel: {
    position: "absolute",
    fontSize: 12,
    fontWeight: "600",
  },
  catBarRow: {
    flexDirection: "row",
    gap: 3,
    width: "100%",
    height: 10,
  },
});
