import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  PanResponder,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { AppIcon } from "./ui";
import { tapHaptic } from "../lib/haptics";
import {
  hasCrossedSwipeThreshold,
  resolveSwipeOfferAction,
  shouldClaimHorizontalSwipe,
  type SwipeOfferAction,
} from "../lib/offer-swipe";
import { useTheme, useThemedStyles, type ThemeColors } from "../lib/theme";

export const SwipeableOfferRow = React.memo(function SwipeableOfferRow({
  itemKey,
  disabled = false,
  contentStyle,
  onSwipeCommit,
  onSwipeActiveChange,
  children,
}: {
  itemKey: string;
  disabled?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  onSwipeCommit: (action: SwipeOfferAction) => void;
  onSwipeActiveChange?: (active: boolean) => void;
  children: React.ReactNode;
}) {
  const { isDark, colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [backdropVisible, setBackdropVisible] = useState(false);

  const translateX = useRef(new Animated.Value(0)).current;
  const rowWidthRef = useRef(360);
  const committedRef = useRef(false);
  const crossedThresholdRef = useRef(false);
  const swipingRef = useRef(false);

  const propsRef = useRef({ disabled, onSwipeCommit, onSwipeActiveChange });
  propsRef.current = { disabled, onSwipeCommit, onSwipeActiveChange };

  useEffect(() => {
    committedRef.current = false;
    crossedThresholdRef.current = false;
    translateX.setValue(0);
    setBackdropVisible(false);
  }, [itemKey, translateX]);

  useEffect(() => {
    return () => {
      if (swipingRef.current) {
        swipingRef.current = false;
        propsRef.current.onSwipeActiveChange?.(false);
      }
    };
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          !propsRef.current.disabled &&
          !committedRef.current &&
          shouldClaimHorizontalSwipe(g.dx, g.dy),
        onMoveShouldSetPanResponderCapture: (_, g) =>
          !propsRef.current.disabled &&
          !committedRef.current &&
          shouldClaimHorizontalSwipe(g.dx, g.dy),
        onPanResponderGrant: () => {
          if (!swipingRef.current) {
            swipingRef.current = true;
            setBackdropVisible(true);
            propsRef.current.onSwipeActiveChange?.(true);
          }
          crossedThresholdRef.current = false;
          translateX.stopAnimation();
        },
        onPanResponderMove: (_, g) => {
          if (committedRef.current) return;
          translateX.setValue(g.dx);
          const crossed = hasCrossedSwipeThreshold(g.dx, rowWidthRef.current);
          if (crossed && !crossedThresholdRef.current) {
            crossedThresholdRef.current = true;
            tapHaptic();
          } else if (!crossed && crossedThresholdRef.current) {
            crossedThresholdRef.current = false;
          }
        },
        onPanResponderRelease: (_, g) => {
          if (swipingRef.current) {
            swipingRef.current = false;
            propsRef.current.onSwipeActiveChange?.(false);
          }
          if (committedRef.current) return;

          const width = rowWidthRef.current;
          const action = resolveSwipeOfferAction(g.dx, g.vx, width);
          if (!action) {
            crossedThresholdRef.current = false;
            Animated.spring(translateX, {
              toValue: 0,
              useNativeDriver: true,
              tension: 180,
              friction: 22,
            }).start(() => {
              if (!swipingRef.current) setBackdropVisible(false);
            });
            return;
          }

          committedRef.current = true;
          const targetX = action === "used" ? width + 24 : -(width + 24);
          Animated.timing(translateX, {
            toValue: targetX,
            duration: 180,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start(() => {
            propsRef.current.onSwipeCommit(action);
          });
        },
        onPanResponderTerminate: () => {
          if (swipingRef.current) {
            swipingRef.current = false;
            propsRef.current.onSwipeActiveChange?.(false);
          }
          if (committedRef.current) return;
          crossedThresholdRef.current = false;
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
            tension: 180,
            friction: 22,
          }).start(() => {
            if (!swipingRef.current) setBackdropVisible(false);
          });
        },
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
      }),
    [translateX],
  );

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0) {
      rowWidthRef.current = nextWidth;
    }
  }, []);

  const { usedOpacity, usedScale, skipOpacity, skipScale } = useMemo(
    () => ({
      usedOpacity: translateX.interpolate({
        inputRange: [0, 12, 96],
        outputRange: [0, 0.25, 1],
        extrapolate: "clamp",
      }),
      usedScale: translateX.interpolate({
        inputRange: [0, 100],
        outputRange: [0.88, 1],
        extrapolate: "clamp",
      }),
      skipOpacity: translateX.interpolate({
        inputRange: [-96, -12, 0],
        outputRange: [1, 0.25, 0],
        extrapolate: "clamp",
      }),
      skipScale: translateX.interpolate({
        inputRange: [-100, 0],
        outputRange: [1, 0.88],
        extrapolate: "clamp",
      }),
    }),
    [translateX],
  );

  const usedBg = colors.greenFill;
  const skipBg = isDark ? "#48484A" : "#8E8E93";

  return (
    <View style={styles.container} onLayout={handleLayout}>
      {backdropVisible ? (
        <>
          <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[
              styles.backdrop,
              styles.backdropUsed,
              { backgroundColor: usedBg, opacity: usedOpacity },
            ]}
          >
            <Animated.View style={[styles.backdropPill, { transform: [{ scale: usedScale }] }]}>
              <AppIcon
                name="checkmark.circle.fill"
                size={18}
                color="#ffffff"
                weight="semibold"
                fallback="✓"
              />
              <Animated.Text style={styles.backdropLabel}>Used</Animated.Text>
            </Animated.View>
          </Animated.View>

          <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[
              styles.backdrop,
              styles.backdropSkip,
              { backgroundColor: skipBg, opacity: skipOpacity },
            ]}
          >
            <Animated.View style={[styles.backdropPill, { transform: [{ scale: skipScale }] }]}>
              <Animated.Text style={styles.backdropLabel}>Skip</Animated.Text>
              <AppIcon
                name="xmark.circle.fill"
                size={18}
                color="#ffffff"
                weight="semibold"
                fallback="✕"
              />
            </Animated.View>
          </Animated.View>
        </>
      ) : null}

      <Animated.View
        {...panResponder.panHandlers}
        style={[styles.foreground, contentStyle, { transform: [{ translateX }] }]}
      >
        {children}
      </Animated.View>
    </View>
  );
});

const makeStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    container: {
      position: "relative",
      overflow: "hidden",
    },
    backdrop: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 20,
    },
    backdropUsed: {
      justifyContent: "flex-start",
    },
    backdropSkip: {
      justifyContent: "flex-end",
    },
    backdropPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    backdropLabel: {
      color: "#ffffff",
      fontSize: 15,
      fontWeight: "700",
      letterSpacing: 0.1,
    },
    foreground: {
      backgroundColor: COLORS.card,
    },
  });
