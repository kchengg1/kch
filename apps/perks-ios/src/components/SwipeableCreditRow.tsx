import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { AppIcon, Button, CardSwatch, NUM_STYLE } from "./ui";
import { centsToInputDollars, dueLabel, formatCents } from "../lib/format";
import { successHaptic, tapHaptic } from "../lib/haptics";
import { useTheme, useThemedStyles, type ThemeColors } from "../lib/theme";
import type { BenefitStatus, MobileActionPayload } from "../types";

/**
 * Apple Reminders-inspired single-row credit cell:
 * - Tap the circular checkmark on the left OR swipe right to mark used in one motion.
 * - Tap the row body to expand inline partial-amount logging & card shortcut.
 */
export const SwipeableCreditRow = React.memo(function SwipeableCreditRow({
  item,
  busyKey,
  onAction,
  onOpenCard,
  onSwipeActiveChange,
}: {
  item: BenefitStatus;
  busyKey: string | null;
  onAction: (payload: MobileActionPayload, key: string) => Promise<void>;
  onOpenCard: (cardId: string) => void;
  onSwipeActiveChange?: (active: boolean) => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [expanded, setExpanded] = useState(false);
  const [backdropVisible, setBackdropVisible] = useState(false);
  const [partialText, setPartialText] = useState(
    item.usedCents > 0 ? centsToInputDollars(item.usedCents) : "",
  );

  const periodKey = item.period?.key ?? "";
  const actionKey = `${item.benefit.id}:${periodKey}`;
  const isBusy = busyKey === actionKey;
  const isCritical = item.daysLeft !== null && item.daysLeft <= 3;
  const isUrgent = item.daysLeft !== null && item.daysLeft <= 7;
  const isSoon = !isUrgent && item.daysLeft !== null && item.daysLeft <= 14;
  const due = dueLabel(item.daysLeft);
  const canMarkUsed = Boolean(periodKey);

  const translateX = useRef(new Animated.Value(0)).current;
  const rowWidthRef = useRef(360);
  const crossedRef = useRef(false);
  const swipingRef = useRef(false);

  const propsRef = useRef({
    canMarkUsed,
    isBusy,
    benefitId: item.benefit.id,
    periodKey,
    actionKey,
    onAction,
    onSwipeActiveChange,
  });
  propsRef.current = {
    canMarkUsed,
    isBusy,
    benefitId: item.benefit.id,
    periodKey,
    actionKey,
    onAction,
    onSwipeActiveChange,
  };

  useEffect(() => {
    translateX.setValue(0);
    crossedRef.current = false;
    setBackdropVisible(false);
  }, [actionKey, translateX]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          propsRef.current.canMarkUsed &&
          !propsRef.current.isBusy &&
          g.dx > 14 &&
          Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onMoveShouldSetPanResponderCapture: (_, g) =>
          propsRef.current.canMarkUsed &&
          !propsRef.current.isBusy &&
          g.dx > 14 &&
          Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderGrant: () => {
          if (!swipingRef.current) {
            swipingRef.current = true;
            setBackdropVisible(true);
            propsRef.current.onSwipeActiveChange?.(true);
          }
          crossedRef.current = false;
          translateX.stopAnimation();
        },
        onPanResponderMove: (_, g) => {
          const clamped = Math.max(0, Math.min(g.dx, rowWidthRef.current * 0.55));
          translateX.setValue(clamped);
          const threshold = Math.max(88, rowWidthRef.current * 0.28);
          if (clamped >= threshold && !crossedRef.current) {
            crossedRef.current = true;
            tapHaptic();
          } else if (clamped < threshold && crossedRef.current) {
            crossedRef.current = false;
          }
        },
        onPanResponderRelease: (_, g) => {
          if (swipingRef.current) {
            swipingRef.current = false;
            propsRef.current.onSwipeActiveChange?.(false);
          }
          const threshold = Math.max(88, rowWidthRef.current * 0.28);
          if (g.dx >= threshold || (g.dx > 50 && g.vx > 0.7)) {
            successHaptic();
            Animated.timing(translateX, {
              toValue: rowWidthRef.current * 0.35,
              duration: 140,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }).start(() => {
              void propsRef.current
                .onAction(
                  {
                    type: "usage.markUsed",
                    benefitId: propsRef.current.benefitId,
                    periodKey: propsRef.current.periodKey,
                  },
                  propsRef.current.actionKey,
                )
                .finally(() => {
                  Animated.spring(translateX, {
                    toValue: 0,
                    useNativeDriver: true,
                    tension: 180,
                    friction: 22,
                  }).start(() => {
                    if (!swipingRef.current) setBackdropVisible(false);
                  });
                });
            });
          } else {
            crossedRef.current = false;
            Animated.spring(translateX, {
              toValue: 0,
              useNativeDriver: true,
              tension: 180,
              friction: 22,
            }).start(() => {
              if (!swipingRef.current) setBackdropVisible(false);
            });
          }
        },
        onPanResponderTerminate: () => {
          if (swipingRef.current) {
            swipingRef.current = false;
            propsRef.current.onSwipeActiveChange?.(false);
          }
          crossedRef.current = false;
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
            tension: 180,
            friction: 22,
          }).start(() => {
            if (!swipingRef.current) setBackdropVisible(false);
          });
        },
      }),
    [translateX],
  );

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    if (w > 0) rowWidthRef.current = w;
  }, []);

  const revealOpacity = useMemo(
    () =>
      translateX.interpolate({
        inputRange: [0, 18, 92],
        outputRange: [0, 0.3, 1],
        extrapolate: "clamp",
      }),
    [translateX],
  );

  const dueColor = isCritical
    ? colors.amberInk
    : isUrgent
      ? colors.redInk
      : isSoon
        ? colors.amberInk
        : colors.muted;

  return (
    <View style={[styles.wrap, isCritical && styles.criticalWrap]} onLayout={handleLayout}>
      {canMarkUsed && backdropVisible ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.swipeBackdrop,
            { backgroundColor: colors.greenFill, opacity: revealOpacity },
          ]}
        >
          <AppIcon name="checkmark.circle.fill" size={18} color="#FFFFFF" weight="semibold" />
          <Text style={styles.swipeLabel}>Used</Text>
        </Animated.View>
      ) : null}

      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.foreground,
          isCritical && styles.criticalForeground,
          { transform: [{ translateX }] },
        ]}
      >
        <View style={styles.rowMain}>
          <CardSwatch style={item.cardStyle} />

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              tapHaptic();
              setExpanded((v) => !v);
            }}
            style={styles.bodyPress}
          >
            <View style={styles.titleBlock}>
              <View style={styles.titleLine}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.benefit.name}
                </Text>
                {isCritical && due ? (
                  <View style={styles.criticalPill}>
                    <AppIcon name="clock" size={10} color={colors.amberInk} weight="semibold" />
                    <Text style={[styles.criticalPillText, NUM_STYLE]}>{due}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.metaText} numberOfLines={1}>
                {item.card.name}
                {!isCritical && due ? (
                  <Text style={[styles.dueText, { color: dueColor }]}> · {due}</Text>
                ) : null}
                {item.usedCents > 0 ? ` · ${formatCents(item.usedCents)} logged` : ""}
              </Text>
            </View>

            <View style={styles.rightCluster}>
              {item.benefit.amountCents > 0 ? (
                <Text style={[styles.amount, NUM_STYLE]} numberOfLines={1}>
                  {formatCents(item.remainingCents)}
                </Text>
              ) : null}
            </View>
          </Pressable>

          {canMarkUsed ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Mark ${item.benefit.name} used`}
              disabled={isBusy}
              hitSlop={8}
              onPress={() => {
                successHaptic();
                void onAction(
                  { type: "usage.markUsed", benefitId: item.benefit.id, periodKey },
                  actionKey,
                );
              }}
              style={({ pressed }) => [
                styles.checkCircle,
                isCritical && { borderColor: colors.amberInk },
                !isCritical && isUrgent && { borderColor: colors.redFill },
                pressed && { opacity: 0.6 },
              ]}
            >
              {isBusy ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <AppIcon name="checkmark" size={12} color={colors.faint} weight="bold" />
              )}
            </Pressable>
          ) : null}
        </View>

        {expanded ? (
          <View style={styles.expandedTray}>
            {item.benefit.enrollRequired && !item.benefit.enrolled ? (
              <View style={styles.enrollRow}>
                <AppIcon name="exclamationmark.circle.fill" size={14} color={colors.amberFill} />
                <Text style={styles.enrollText}>Requires enrollment in issuer app</Text>
              </View>
            ) : null}
            {item.benefit.notes ? <Text style={styles.noteText}>{item.benefit.notes}</Text> : null}
            {periodKey && item.benefit.amountCents > 0 ? (
              <View style={styles.partialRow}>
                <TextInput
                  value={partialText}
                  onChangeText={setPartialText}
                  placeholder="Partial used ($)"
                  placeholderTextColor={colors.faint}
                  keyboardType="decimal-pad"
                  style={styles.partialInput}
                />
                <Button
                  label="Log"
                  size="sm"
                  loading={busyKey === `${actionKey}:part`}
                  onPress={() =>
                    void onAction(
                      {
                        type: "usage.logAmount",
                        benefitId: item.benefit.id,
                        periodKey,
                        amount: partialText || "0",
                      },
                      `${actionKey}:part`,
                    ).then(() => setExpanded(false))
                  }
                />
              </View>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                tapHaptic();
                onOpenCard(item.card.id);
              }}
              style={styles.openCardLink}
            >
              <Text style={styles.openCardText}>Open {item.card.name}</Text>
              <AppIcon name="chevron.right" size={12} color={colors.primary} weight="semibold" />
            </Pressable>
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
});

const makeStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    wrap: {
      position: "relative",
      overflow: "hidden",
    },
    criticalWrap: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: COLORS.amberBorder,
      marginVertical: 4,
    },
    swipeBackdrop: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 18,
    },
    swipeLabel: {
      color: "#FFFFFF",
      fontSize: 14,
      fontWeight: "700",
    },
    foreground: {
      backgroundColor: COLORS.card,
    },
    criticalForeground: {
      backgroundColor: COLORS.amberBg,
    },
    rowMain: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 10,
      paddingVertical: 7,
      gap: 10,
      minHeight: 48,
    },
    checkCircle: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 1.8,
      borderColor: COLORS.borderStrong,
      backgroundColor: COLORS.card,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    bodyPress: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    titleBlock: {
      flex: 1,
      gap: 1.5,
    },
    titleLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    title: {
      fontSize: 14.5,
      fontWeight: "700",
      color: COLORS.ink,
      letterSpacing: -0.2,
      flexShrink: 1,
    },
    criticalPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: COLORS.card,
    },
    criticalPillText: {
      fontSize: 11,
      fontWeight: "700",
      color: COLORS.amberInk,
    },
    metaText: {
      fontSize: 12.5,
      fontWeight: "500",
      color: COLORS.muted,
    },
    dueText: {
      fontWeight: "600",
    },
    rightCluster: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      flexShrink: 0,
    },
    amount: {
      fontSize: 15,
      fontWeight: "800",
      color: COLORS.ink,
      letterSpacing: -0.2,
    },
    expandedTray: {
      paddingLeft: 52,
      paddingRight: 12,
      paddingBottom: 11,
      gap: 9,
    },
    enrollRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    enrollText: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.amberInk,
    },
    noteText: {
      fontSize: 13,
      lineHeight: 18,
      color: COLORS.muted,
    },
    partialRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    partialInput: {
      flex: 1,
      minHeight: 38,
      borderRadius: 10,
      backgroundColor: COLORS.subtle,
      paddingHorizontal: 12,
      fontSize: 15,
      color: COLORS.ink,
    },
    openCardLink: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      alignSelf: "flex-start",
      paddingVertical: 2,
    },
    openCardText: {
      fontSize: 14,
      fontWeight: "600",
      color: COLORS.primary,
    },
  });
