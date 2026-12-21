import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type LayoutChangeEvent,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { LinearGradient } from "expo-linear-gradient";
import { SymbolView, type SFSymbol, type SymbolType, type SymbolWeight } from "expo-symbols";
import { AndroidIcon } from "./AndroidIcon";
import type { CardStyle, TabKey } from "../types";
import { tapHaptic } from "../lib/haptics";
import {
  isLightHex,
  LIGHT_COLORS,
  useTheme,
  useThemedStyles,
  type ThemeColors,
} from "../lib/theme";

export {
  isLightHex,
  useTheme,
  useThemedStyles,
  type ThemeColors,
  type ThemeMode,
} from "../lib/theme";

export type { SFSymbol };

/** Default light palette export preserved for static references; prefer `useTheme()` in components. */
export const COLORS = LIGHT_COLORS;

export const NUM_STYLE: TextStyle = {
  fontVariant: ["tabular-nums"],
};

/** Context carrying the total bottom clearance occupied by the floating Liquid Glass tab bar. */
const TabBarClearanceContext = createContext<number>(92);

export const TabBarClearanceProvider = TabBarClearanceContext.Provider;

export function useTabBarClearance(): number {
  return useContext(TabBarClearanceContext);
}

/** Bottom offset for the tab bar: iOS floats as a 270x64 pill; Android uses a full-width 80px bottom bar. */
export function getTabBarBottomOffset(bottomInset: number): number {
  return Platform.OS === "android" ? Math.max(bottomInset, 10) : Math.max(bottomInset - 6, 14);
}

let cachedLiquidGlassSupport: boolean | null = null;
function supportsLiquidGlass(): boolean {
  if (Platform.OS !== "ios") return false;
  if (cachedLiquidGlassSupport !== null) return cachedLiquidGlassSupport;
  try {
    cachedLiquidGlassSupport = Boolean(isLiquidGlassAvailable());
  } catch {
    cachedLiquidGlassSupport = false;
  }
  return cachedLiquidGlassSupport;
}

/** Native Apple SF Symbol icon with graceful fallback on non-iOS platforms. */
export const AppIcon = React.memo(function AppIcon({
  name,
  size = 18,
  color,
  weight = "semibold",
  type = "monochrome",
  fallback,
  style,
}: {
  name: SFSymbol;
  size?: number;
  color: string;
  weight?: SymbolWeight;
  type?: SymbolType;
  fallback?: string;
  style?: StyleProp<ViewStyle>;
}) {
  if (Platform.OS !== "ios") {
    return <AndroidIcon name={name} size={size} color={color} fallback={fallback} style={style} />;
  }
  return (
    <SymbolView
      name={name}
      size={size}
      tintColor={color}
      weight={weight}
      type={type}
      resizeMode="scaleAspectFit"
      style={[{ width: size, height: size }, style]}
      fallback={
        fallback ? (
          <Text style={{ fontSize: Math.round(size * 0.85), color, fontWeight: "700" }}>
            {fallback}
          </Text>
        ) : undefined
      }
    />
  );
});

/** Native iOS 26 Liquid Glass surface with seamless UIVisualEffectView blur fallback on older iOS. */
export function GlassSurface({
  children,
  style,
  interactive = false,
  glassStyle = "regular",
  intensity = 78,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  interactive?: boolean;
  glassStyle?: "regular" | "clear";
  intensity?: number;
}) {
  const { isDark, colors } = useTheme();

  if (supportsLiquidGlass()) {
    return (
      <GlassView
        glassEffectStyle={glassStyle}
        isInteractive={interactive}
        colorScheme={isDark ? "dark" : "light"}
        style={style}
      >
        {children}
      </GlassView>
    );
  }

  if (Platform.OS === "ios") {
    return (
      <BlurView
        tint={isDark ? "systemChromeMaterialDark" : "systemChromeMaterialLight"}
        intensity={intensity}
        style={[
          {
            overflow: "hidden",
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.glassBorder,
          },
          style,
        ]}
      >
        {children}
      </BlurView>
    );
  }

  return (
    <View
      style={[
        {
          backgroundColor: colors.glassFallbackBg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.borderStrong,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Spring-scaled Pressable for tactile Apple-native tap physics on the UI thread. */
export function ScalePressable({
  children,
  onPress,
  disabled = false,
  scaleTo = 0.975,
  haptic = false,
  style,
  accessibilityRole = "button",
  accessibilityLabel,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  scaleTo?: number;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityRole?: "button" | "tab" | "link";
  accessibilityLabel?: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      speed: 44,
      bounciness: 4,
    }).start();
  };

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPressIn={() => {
        if (!disabled) animateTo(scaleTo);
      }}
      onPressOut={() => animateTo(1)}
      onPress={() => {
        if (disabled) return;
        if (haptic) tapHaptic();
        onPress?.();
      }}
      style={[style, { transform: [{ scale }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Compact circular SF Symbol action button for navigation headers and sheets. */
export const IconButton = React.memo(function IconButton({
  icon,
  label,
  onPress,
  tone = "surface",
  size = 36,
  iconSize = 16,
  disabled = false,
}: {
  icon: SFSymbol;
  label: string;
  onPress: () => void;
  tone?: "surface" | "primary" | "subtle";
  size?: number;
  iconSize?: number;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const iconColor =
    tone === "primary" ? colors.primaryInk : tone === "subtle" ? colors.muted : colors.ink;

  return (
    <ScalePressable
      accessibilityLabel={label}
      disabled={disabled}
      haptic
      scaleTo={0.92}
      onPress={onPress}
      style={[
        styles.iconButtonBase,
        { width: size, height: size, borderRadius: size / 2 },
        tone === "primary" && styles.iconButtonPrimary,
        tone === "subtle" && styles.iconButtonSubtle,
        disabled && styles.buttonDisabled,
      ]}
    >
      <AppIcon name={icon} size={iconSize} color={iconColor} weight="semibold" />
    </ScalePressable>
  );
});

/** Native iOS modal sheet top bar with grabber pill, crisp title, and close button. */
export function ModalSheetHeader({
  title,
  subtitle,
  leading,
  onClose,
  closeLabel = "Done",
}: {
  title: string;
  subtitle?: string;
  leading?: React.ReactNode;
  onClose: () => void;
  closeLabel?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.sheetHeaderWrap}>
      {Platform.OS === "ios" ? <View style={styles.sheetGrabber} /> : null}
      <View style={styles.sheetTopBar}>
        <View style={styles.sheetIdentity}>
          {leading}
          <View style={styles.sheetTitleBlock}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={[styles.sheetSub, NUM_STYLE]} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
        <ScalePressable
          haptic
          scaleTo={0.94}
          onPress={onClose}
          accessibilityLabel={closeLabel}
          style={styles.sheetDonePill}
        >
          <Text style={styles.sheetDoneText}>{closeLabel}</Text>
        </ScalePressable>
      </View>
    </View>
  );
}

/** Realistic miniature credit card swatch rendered with native CAGradientLayer + metallic sheen. */
export const CardSwatch = React.memo(function CardSwatch({
  style: cardStyle,
  size = "sm",
}: {
  style: CardStyle;
  size?: "sm" | "md";
}) {
  const width = size === "md" ? 46 : 34;
  const height = size === "md" ? 30 : 22;
  const chipColor = cardStyle.chip.startsWith("#")
    ? cardStyle.chip
    : cardStyle.chip === "gold"
      ? "#ebd080"
      : "#dce0e6";

  return (
    <View style={[staticStyles.swatchOuter, { width, height }]}>
      <LinearGradient
        colors={[cardStyle.from, cardStyle.to]}
        start={{ x: 0.05, y: 0 }}
        end={{ x: 0.95, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={["rgba(255,255,255,0.28)", "rgba(255,255,255,0.03)", "rgba(0,0,0,0.16)"]}
        locations={[0, 0.45, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={staticStyles.swatchRim} />
      <View
        style={[
          staticStyles.swatchChip,
          {
            backgroundColor: chipColor,
            width: size === "md" ? 9 : 7,
            height: size === "md" ? 7 : 5,
            left: size === "md" ? 6 : 4,
            top: size === "md" ? 8 : 6,
          },
        ]}
      />
    </View>
  );
});

/** Tactile Apple Wallet-inspired metallic credit card header with native diagonal gradient & sheen. */
export const CardWalletHeader = React.memo(function CardWalletHeader({
  cardStyle,
  issuer,
  name,
  feeLabel,
  closed = false,
  compact = false,
}: {
  cardStyle: CardStyle;
  issuer: string;
  name: string;
  feeLabel: string;
  closed?: boolean;
  compact?: boolean;
}) {
  const lightFace = isLightHex(cardStyle.from);
  const ink = lightFace ? "#0f172a" : "#f8fafc";
  const subInk = lightFace ? "rgba(15, 23, 42, 0.66)" : "rgba(248, 250, 252, 0.74)";
  const chipColor = cardStyle.chip.startsWith("#")
    ? cardStyle.chip
    : cardStyle.chip === "gold"
      ? "#ebd080"
      : "#dce0e6";

  return (
    <View
      style={[
        staticStyles.walletFace,
        compact && staticStyles.walletFaceCompact,
        { opacity: closed ? 0.56 : 1 },
      ]}
    >
      <LinearGradient
        colors={[cardStyle.from, cardStyle.to]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={["rgba(255,255,255,0.24)", "rgba(255,255,255,0.02)", "rgba(0,0,0,0.18)"]}
        locations={[0, 0.42, 1]}
        start={{ x: 0.05, y: 0 }}
        end={{ x: 0.95, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={staticStyles.walletFaceSpecular} />
      <View style={staticStyles.walletFaceTop}>
        <View style={staticStyles.walletIdentity}>
          <View style={[staticStyles.walletChip, { backgroundColor: chipColor }]}>
            <View style={staticStyles.walletChipLineH} />
            <View style={staticStyles.walletChipLineV} />
          </View>
          <View style={staticStyles.walletTextBlock}>
            <Text style={[staticStyles.walletIssuer, { color: subInk }]} numberOfLines={1}>
              {issuer.toUpperCase()}
            </Text>
            <Text style={[staticStyles.walletName, { color: ink }]} numberOfLines={1}>
              {name}
            </Text>
          </View>
        </View>
        <View
          style={[
            staticStyles.walletFeePill,
            lightFace ? staticStyles.walletFeePillLight : staticStyles.walletFeePillDark,
          ]}
        >
          <Text
            style={[
              staticStyles.walletFeeText,
              { color: lightFace ? "#0f172a" : "#ffffff" },
              NUM_STYLE,
            ]}
          >
            {feeLabel}
          </Text>
        </View>
      </View>
    </View>
  );
});

export const Badge = React.memo(function Badge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "green" | "amber" | "red";
}) {
  const { colors } = useTheme();
  const palette =
    tone === "green"
      ? { bg: colors.greenBg, border: colors.greenBorder, ink: colors.greenInk }
      : tone === "amber"
        ? { bg: colors.amberBg, border: colors.amberBorder, ink: colors.amberInk }
        : tone === "red"
          ? { bg: colors.redBg, border: colors.redBorder, ink: colors.redInk }
          : { bg: colors.subtle, border: "transparent", ink: colors.muted };

  return (
    <View
      style={[staticStyles.badge, { backgroundColor: palette.bg, borderColor: palette.border }]}
    >
      <Text style={[staticStyles.badgeText, { color: palette.ink }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
});

export function Button({
  label,
  onPress,
  variant = "primary",
  size = "md",
  icon,
  disabled = false,
  loading = false,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  icon?: SFSymbol;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const isDisabled = disabled || loading;
  const scale = useRef(new Animated.Value(1)).current;

  const textColor =
    variant === "primary"
      ? colors.primaryInk
      : variant === "danger"
        ? colors.redInk
        : variant === "ghost"
          ? colors.muted
          : colors.ink;

  const animateScale = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      speed: 48,
      bounciness: 4,
    }).start();
  };

  return (
    <AnimatedPressable
      accessibilityRole="button"
      disabled={isDisabled}
      onPressIn={() => {
        if (!isDisabled) animateScale(0.965);
      }}
      onPressOut={() => animateScale(1)}
      onPress={() => {
        if (isDisabled) return;
        tapHaptic();
        onPress();
      }}
      style={[
        styles.buttonBase,
        size === "sm" ? styles.buttonSm : styles.buttonMd,
        variant === "primary" && styles.buttonPrimary,
        variant === "secondary" && styles.buttonSecondary,
        variant === "ghost" && styles.buttonGhost,
        variant === "danger" && styles.buttonDanger,
        isDisabled && styles.buttonDisabled,
        { transform: [{ scale }] },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <>
          {icon ? (
            <AppIcon
              name={icon}
              size={size === "sm" ? 13 : 15}
              color={textColor}
              weight="semibold"
            />
          ) : null}
          <Text
            style={[
              styles.buttonText,
              size === "sm" && styles.buttonTextSm,
              variant === "primary" && styles.buttonTextPrimary,
              variant === "secondary" && styles.buttonTextSecondary,
              variant === "ghost" && styles.buttonTextGhost,
              variant === "danger" && styles.buttonTextDanger,
            ]}
          >
            {label}
          </Text>
        </>
      )}
    </AnimatedPressable>
  );
}

export const Meter = React.memo(function Meter({
  value,
  max,
  marker,
  tone = "dark",
}: {
  value: number;
  max: number;
  /** Optional threshold position (e.g. annual fee in cents) drawn as a vertical tick. */
  marker?: number;
  tone?: "dark" | "green" | "amber";
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const markerPct =
    marker !== undefined && marker > 0 && max > 0 && marker <= max
      ? Math.min(99, Math.max(1, Math.round((marker / max) * 100)))
      : null;
  const fill =
    tone === "green" ? colors.greenFill : tone === "amber" ? colors.amberFill : colors.primary;
  return (
    <View style={styles.meterTrack}>
      <View
        style={[styles.meterFill, { width: `${Math.round(ratio * 100)}%`, backgroundColor: fill }]}
      />
      {markerPct !== null ? (
        <View
          pointerEvents="none"
          style={[styles.meterMarker, { left: `${markerPct}%`, backgroundColor: colors.ink }]}
        />
      ) : null}
    </View>
  );
});

export function SectionCard({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useThemedStyles(makeStyles);
  return <View style={[styles.sectionCard, style]}>{children}</View>;
}

/** Borderless Apple HIG inset-grouped container for list rows (zero outer padding). */
export function GroupedCard({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useThemedStyles(makeStyles);
  return <View style={[styles.groupedCard, style]}>{children}</View>;
}

/** Authentic iOS Large Title header (34pt Bold) with optional date eyebrow and right icon cluster. */
export function LargeTitleHeader({
  title,
  eyebrow,
  right,
}: {
  title: string;
  eyebrow?: string;
  right?: React.ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.largeHeaderWrap}>
      <View style={styles.largeHeaderLeft}>
        {eyebrow ? (
          <Text style={styles.largeHeaderEyebrow} numberOfLines={1}>
            {eyebrow.toUpperCase()}
          </Text>
        ) : null}
        <Text style={styles.largeHeaderTitle} numberOfLines={1}>
          {title}
        </Text>
      </View>
      {right ? <View style={styles.largeHeaderRight}>{right}</View> : null}
    </View>
  );
}

/** iOS inset-grouped section header (13pt uppercase secondary label outside the card). */
export function SectionHeader({
  title,
  trailing,
  onTrailingPress,
}: {
  title: string;
  trailing?: string;
  onTrailingPress?: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.sectionHeaderWrap}>
      <Text style={styles.sectionHeaderLabel} numberOfLines={1}>
        {title.toUpperCase()}
      </Text>
      {trailing ? (
        onTrailingPress ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              tapHaptic();
              onTrailingPress();
            }}
          >
            <Text style={styles.sectionHeaderAction}>{trailing}</Text>
          </Pressable>
        ) : (
          <Text style={[styles.sectionHeaderTrailing, NUM_STYLE]}>{trailing}</Text>
        )
      ) : null}
    </View>
  );
}

/** True iOS hairline row divider with optional left inset (default 16pt). */
export function HairlineDivider({ inset = 16 }: { inset?: number }) {
  const styles = useThemedStyles(makeStyles);
  return <View style={[styles.hairlineDivider, inset > 0 && { marginLeft: inset }]} />;
}

/** Standard iOS disclosure indicator chevron. */
export const DisclosureChevron = React.memo(function DisclosureChevron() {
  const { colors } = useTheme();
  return (
    <AppIcon name="chevron.right" size={13} color={colors.faint} weight="semibold" fallback="›" />
  );
});

export function CollapsibleSection({
  title,
  countLabel,
  defaultOpen = false,
  children,
}: {
  title: string;
  countLabel?: string;
  defaultOpen?: boolean;
  children: React.ReactNode | (() => React.ReactNode);
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(defaultOpen);
  const spin = useRef(new Animated.Value(defaultOpen ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(spin, {
      toValue: open ? 1 : 0,
      useNativeDriver: true,
      speed: 24,
      bounciness: 4,
    }).start();
  }, [open, spin]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "180deg"],
  });

  return (
    <View style={styles.collapsibleWrap}>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          tapHaptic();
          setOpen((v) => !v);
        }}
        style={({ pressed }) => [styles.collapsibleHeader, pressed && styles.rowPressed]}
      >
        <Text style={styles.collapsibleTitle}>{title}</Text>
        <View style={styles.collapsibleRight}>
          {countLabel ? (
            <View style={styles.collapsibleCountPill}>
              <Text style={styles.collapsibleCount}>{countLabel}</Text>
            </View>
          ) : null}
          <Animated.View style={{ transform: [{ rotate }] }}>
            <AppIcon
              name="chevron.down"
              size={13}
              color={colors.muted}
              weight="bold"
              fallback="⌄"
            />
          </Animated.View>
        </View>
      </Pressable>
      {open ? (
        <View style={styles.collapsibleBody}>
          {typeof children === "function" ? children() : children}
        </View>
      ) : null}
    </View>
  );
}

export function FieldInput({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoCapitalize = "sentences",
  secureTextEntry = false,
  multiline = false,
  textContentType,
  autoComplete,
  hint,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  secureTextEntry?: boolean;
  multiline?: boolean;
  textContentType?: TextInputProps["textContentType"];
  autoComplete?: TextInputProps["autoComplete"];
  hint?: string;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        placeholderTextColor={colors.faint}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        secureTextEntry={secureTextEntry}
        multiline={multiline}
        textContentType={textContentType}
        autoComplete={autoComplete}
        style={[styles.input, multiline && styles.inputMultiline, focused && styles.inputFocused]}
      />
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

/** Native iOS-style pill search input with SF Symbol magnifying glass and clear button. */
export function SearchInput({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (next: string) => void;
  placeholder: string;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [focused, setFocused] = useState(false);

  return (
    <View style={[styles.searchBox, focused && styles.searchBoxFocused]}>
      <AppIcon name="magnifyingglass" size={15} color={colors.faint} weight="medium" fallback="⌕" />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        placeholderTextColor={colors.faint}
        returnKeyType="search"
        style={styles.searchTextInput}
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={8}
          onPress={() => {
            tapHaptic();
            onChangeText("");
          }}
        >
          <AppIcon
            name="xmark.circle.fill"
            size={16}
            color={colors.faint}
            weight="medium"
            fallback="✕"
          />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Native iOS UISegmentedControl-inspired bar with spring-sliding elevated thumb. */
export function SegmentedBar<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (next: K) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const [trackWidth, setTrackWidth] = useState(0);
  const [optimisticValue, setOptimisticValue] = useState<K>(value);
  useEffect(() => {
    setOptimisticValue(value);
  }, [value]);

  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.key === optimisticValue),
  );
  const thumbX = useRef(new Animated.Value(0)).current;
  const initializedRef = useRef(false);

  const segmentWidth = trackWidth > 6 && options.length > 0 ? (trackWidth - 6) / options.length : 0;

  useEffect(() => {
    if (segmentWidth <= 0) return;
    const target = activeIdx * segmentWidth;
    if (!initializedRef.current) {
      initializedRef.current = true;
      thumbX.setValue(target);
      return;
    }
    Animated.spring(thumbX, {
      toValue: target,
      useNativeDriver: true,
      speed: 32,
      bounciness: 5,
    }).start();
  }, [activeIdx, segmentWidth, thumbX]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - trackWidth) > 0.5) {
      setTrackWidth(nextWidth);
    }
  };

  return (
    <View style={styles.segmentWrap} onLayout={handleLayout}>
      {segmentWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.segmentThumb,
            {
              width: segmentWidth,
              transform: [{ translateX: thumbX }],
            },
          ]}
        />
      ) : null}
      {options.map((opt) => {
        const active = opt.key === optimisticValue;
        const activate = () => {
          if (!active) {
            tapHaptic();
            setOptimisticValue(opt.key);
            onChange(opt.key);
          }
        };
        return (
          <Pressable
            key={opt.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={activate}
            style={styles.segmentBtn}
          >
            <Text
              style={[styles.segmentLabel, active && styles.segmentLabelActive]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Crisp Apple SF Symbol Face ID icon. */
export function FaceIdIcon({ size = 26, color }: { size?: number; color: string }) {
  return <AppIcon name="faceid" size={size} color={color} weight="medium" fallback="◉" />;
}

export type ToastBanner = {
  text: string;
  tone: "info" | "error";
  actionLabel?: string;
  onAction?: () => void;
};

/** Floating toast pill with optional Undo action that animates smoothly without shifting layout. */
export function FloatingToast({
  banner,
  topOffset,
  onDismiss,
}: {
  banner: ToastBanner | null;
  topOffset: number;
  onDismiss: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const translateY = useRef(new Animated.Value(-24)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!banner) return;
    translateY.setValue(-24);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        speed: 26,
        bounciness: 6,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start();
  }, [banner, opacity, translateY]);

  if (!banner) return null;

  const isError = banner.tone === "error";

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.toastWrap, { top: topOffset + 8, opacity, transform: [{ translateY }] }]}
    >
      <View style={styles.toastCapsuleSolid}>
        <Pressable
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss notice"
          style={styles.toastMainPress}
        >
          <AppIcon
            name={isError ? "exclamationmark.triangle.fill" : "checkmark.circle.fill"}
            size={16}
            color={isError ? colors.redFill : colors.greenFill}
            weight="semibold"
            fallback={isError ? "!" : "✓"}
          />
          <Text style={[styles.toastText, isError && { color: colors.redInk }]} numberOfLines={2}>
            {banner.text}
          </Text>
        </Pressable>
        {banner.actionLabel && banner.onAction ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={banner.actionLabel}
            hitSlop={8}
            onPress={() => {
              tapHaptic();
              banner.onAction?.();
            }}
            style={({ pressed }) => [styles.toastActionBtn, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.toastActionText}>{banner.actionLabel}</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={onDismiss}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <AppIcon
              name="xmark"
              size={11}
              color={colors.isDark ? colors.ink : "#C5CBD6"}
              weight="bold"
              fallback="✕"
            />
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

const TABS: {
  key: TabKey;
  label: string;
  icon: SFSymbol;
  activeIcon: SFSymbol;
  fallback: string;
}[] = [
  {
    key: "today",
    label: "Today",
    icon: "sun.max",
    activeIcon: "sun.max.fill",
    fallback: "☀",
  },
  {
    key: "wallet",
    label: "Wallet",
    icon: "creditcard",
    activeIcon: "creditcard.fill",
    fallback: "▭",
  },
  {
    key: "insights",
    label: "Insights",
    icon: "chart.xyaxis.line",
    activeIcon: "chart.line.uptrend.xyaxis",
    fallback: "↗",
  },
];

/**
 * Perks 3-Tab Navigation:
 * - iOS: Floating 270x64 translucent pill bar with a dark #101828 active tab capsule.
 * - Android: Full-width 80px bottom bar with Material 3 64x32 dark active pill indicator.
 */
export const TabBar = React.memo(function TabBar({
  active,
  onChange,
  bottomInset,
}: {
  active: TabKey;
  onChange: (tab: TabKey) => void;
  bottomInset: number;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [barWidth, setBarWidth] = useState(0);
  const [optimisticActive, setOptimisticActive] = useState<TabKey>(active);
  useEffect(() => {
    setOptimisticActive(active);
  }, [active]);

  const activeIdx = Math.max(
    0,
    TABS.findIndex((t) => t.key === optimisticActive),
  );
  const pillX = useRef(new Animated.Value(0)).current;
  const initializedRef = useRef(false);

  const itemWidth = barWidth > 12 ? (barWidth - 12) / TABS.length : 0;

  useEffect(() => {
    if (Platform.OS === "android" || itemWidth <= 0) return;
    const target = activeIdx * itemWidth;
    if (!initializedRef.current) {
      initializedRef.current = true;
      pillX.setValue(target);
      return;
    }
    Animated.spring(pillX, {
      toValue: target,
      useNativeDriver: true,
      speed: 30,
      bounciness: 5,
    }).start();
  }, [activeIdx, itemWidth, pillX]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - barWidth) > 0.5) {
      setBarWidth(w);
    }
  };

  const activePillFg = colors.isDark ? "#101828" : "#FFFFFF";

  if (Platform.OS === "android") {
    return (
      <View style={[styles.androidBar, { paddingBottom: Math.max(bottomInset, 10) }]}>
        {TABS.map((t) => {
          const selected = t.key === optimisticActive;
          const activate = () => {
            if (!selected) {
              tapHaptic();
              setOptimisticActive(t.key);
              onChange(t.key);
            }
          };
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              android_ripple={{ color: colors.subtle, borderless: true }}
              onPress={activate}
              style={styles.androidTabItem}
            >
              <View style={[styles.androidPillInd, selected && styles.androidPillIndActive]}>
                <AppIcon
                  name={selected ? t.activeIcon : t.icon}
                  size={20}
                  color={selected ? activePillFg : colors.muted}
                  weight={selected ? "semibold" : "medium"}
                  fallback={t.fallback}
                />
              </View>
              <Text
                style={[styles.androidTabLabel, selected && styles.androidTabLabelSelected]}
                numberOfLines={1}
              >
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }

  return (
    <View
      pointerEvents="box-none"
      style={[styles.tabBarFloatingWrap, { bottom: getTabBarBottomOffset(bottomInset) }]}
    >
      <View style={styles.tabBarShadow}>
        <GlassSurface style={styles.tabBarGlass} interactive intensity={86}>
          <View style={styles.tabBarInner} onLayout={handleLayout}>
            {itemWidth > 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.tabActivePill,
                  {
                    width: itemWidth,
                    transform: [{ translateX: pillX }],
                  },
                ]}
              />
            ) : null}
            {TABS.map((t) => {
              const selected = t.key === optimisticActive;
              const color = selected ? activePillFg : colors.muted;
              const activate = () => {
                if (!selected) {
                  tapHaptic();
                  setOptimisticActive(t.key);
                  onChange(t.key);
                }
              };
              return (
                <Pressable
                  key={t.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={activate}
                  style={styles.tabItem}
                >
                  <AppIcon
                    name={selected ? t.activeIcon : t.icon}
                    size={19}
                    color={color}
                    weight={selected ? "semibold" : "medium"}
                    fallback={t.fallback}
                  />
                  <Text
                    style={[
                      styles.tabLabel,
                      selected && { color: activePillFg, fontWeight: "700" },
                    ]}
                    numberOfLines={1}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </GlassSurface>
      </View>
    </View>
  );
});

const staticStyles = StyleSheet.create({
  swatchOuter: {
    borderRadius: 6,
    overflow: "hidden",
    position: "relative",
    flexShrink: 0,
    shadowColor: "#000000",
    shadowOpacity: 0.14,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1.5 },
    elevation: 2,
  },
  swatchRim: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.28)",
  },
  swatchChip: {
    position: "absolute",
    borderRadius: 1.5,
    borderWidth: 0.5,
    borderColor: "rgba(0,0,0,0.18)",
  },
  walletFace: {
    paddingHorizontal: 16,
    paddingVertical: 15,
    position: "relative",
    overflow: "hidden",
  },
  walletFaceCompact: {
    paddingVertical: 13,
  },
  walletFaceSpecular: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.28)",
  },
  walletFaceTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  walletIdentity: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    flex: 1,
  },
  walletChip: {
    width: 30,
    height: 21,
    borderRadius: 4.5,
    borderWidth: 0.5,
    borderColor: "rgba(0,0,0,0.25)",
    flexShrink: 0,
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
  },
  walletChipLineH: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 0.5,
    backgroundColor: "rgba(0,0,0,0.22)",
  },
  walletChipLineV: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 0.5,
    backgroundColor: "rgba(0,0,0,0.22)",
  },
  walletTextBlock: {
    flex: 1,
  },
  walletIssuer: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.9,
  },
  walletName: {
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: -0.2,
    marginTop: 1.5,
  },
  walletFeePill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 0,
    borderWidth: StyleSheet.hairlineWidth,
  },
  walletFeePillDark: {
    backgroundColor: "rgba(0, 0, 0, 0.26)",
    borderColor: "rgba(255, 255, 255, 0.16)",
  },
  walletFeePillLight: {
    backgroundColor: "rgba(255, 255, 255, 0.45)",
    borderColor: "rgba(15, 23, 42, 0.12)",
  },
  walletFeeText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  badge: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8.5,
    paddingVertical: 3,
    alignSelf: "flex-start",
  },
  badgeText: {
    fontSize: 11.5,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
});

const makeStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    buttonBase: {
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row",
      gap: 6,
    },
    buttonSm: {
      minHeight: 36,
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: 10,
    },
    buttonMd: {
      minHeight: 46,
      paddingHorizontal: 18,
      paddingVertical: 11,
      borderRadius: 13,
    },
    buttonPrimary: {
      backgroundColor: COLORS.primary,
      shadowColor: COLORS.primary,
      shadowOpacity: COLORS.isDark ? 0.28 : 0.22,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 3 },
      elevation: 2,
    },
    buttonSecondary: {
      backgroundColor: COLORS.subtle,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: COLORS.borderStrong,
    },
    buttonGhost: {
      backgroundColor: "transparent",
    },
    buttonDanger: {
      backgroundColor: COLORS.redBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: COLORS.redBorder,
    },
    buttonDisabled: {
      opacity: 0.45,
    },
    buttonText: {
      fontSize: 14.5,
      fontWeight: "600",
      letterSpacing: -0.1,
    },
    buttonTextSm: {
      fontSize: 13,
    },
    buttonTextPrimary: {
      color: COLORS.primaryInk,
    },
    buttonTextSecondary: {
      color: COLORS.ink,
    },
    buttonTextGhost: {
      color: COLORS.muted,
    },
    buttonTextDanger: {
      color: COLORS.redInk,
    },
    iconButtonBase: {
      backgroundColor: COLORS.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: COLORS.border,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: COLORS.shadow,
      shadowOpacity: COLORS.isDark ? 0.28 : 0.06,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
      elevation: 2,
    },
    iconButtonPrimary: {
      backgroundColor: COLORS.primary,
      borderColor: COLORS.primary,
    },
    iconButtonSubtle: {
      backgroundColor: COLORS.subtle,
      borderColor: "transparent",
      shadowOpacity: 0,
      elevation: 0,
    },
    sheetHeaderWrap: {
      backgroundColor: COLORS.bg,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: COLORS.hairline,
      paddingTop: 6,
    },
    sheetGrabber: {
      alignSelf: "center",
      width: 36,
      height: 5,
      borderRadius: 99,
      backgroundColor: COLORS.borderStrong,
      marginBottom: 8,
    },
    sheetTopBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingBottom: 12,
      gap: 12,
    },
    sheetIdentity: {
      flexDirection: "row",
      alignItems: "center",
      gap: 11,
      flex: 1,
    },
    sheetTitleBlock: {
      flex: 1,
    },
    sheetTitle: {
      fontSize: 19,
      fontWeight: "700",
      color: COLORS.ink,
      letterSpacing: -0.35,
    },
    sheetSub: {
      fontSize: 12.5,
      color: COLORS.muted,
      marginTop: 1,
    },
    sheetDonePill: {
      backgroundColor: COLORS.subtle,
      borderRadius: 999,
      paddingHorizontal: 14,
      minHeight: 34,
      alignItems: "center",
      justifyContent: "center",
    },
    sheetDoneText: {
      fontSize: 14,
      fontWeight: "600",
      color: COLORS.primary,
    },
    meterTrack: {
      position: "relative",
      height: 7,
      borderRadius: 999,
      backgroundColor: COLORS.subtle,
      overflow: "hidden",
    },
    meterFill: {
      height: "100%",
      borderRadius: 999,
    },
    meterMarker: {
      position: "absolute",
      top: 0,
      bottom: 0,
      width: 2,
      opacity: 0.6,
      marginLeft: -1,
    },
    sectionCard: {
      backgroundColor: COLORS.card,
      borderRadius: 24,
      padding: 18,
      shadowColor: COLORS.shadow,
      shadowOpacity: COLORS.isDark ? 0.3 : 0.055,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      elevation: 2,
    },
    groupedCard: {
      backgroundColor: COLORS.card,
      borderRadius: 24,
      overflow: "hidden",
      shadowColor: COLORS.shadow,
      shadowOpacity: COLORS.isDark ? 0.3 : 0.055,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      elevation: 2,
    },
    largeHeaderWrap: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingTop: 4,
      paddingBottom: 2,
    },
    largeHeaderLeft: {
      flex: 1,
      gap: 2,
    },
    largeHeaderEyebrow: {
      fontSize: 12.5,
      fontWeight: "600",
      letterSpacing: 0.2,
      color: COLORS.muted,
    },
    largeHeaderTitle: {
      fontSize: 28,
      fontWeight: "800",
      letterSpacing: -0.6,
      color: COLORS.ink,
      lineHeight: 33,
    },
    largeHeaderRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    sectionHeaderWrap: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 6,
      paddingTop: 4,
      paddingBottom: 6,
      gap: 8,
    },
    sectionHeaderLabel: {
      fontSize: 12.5,
      fontWeight: "600",
      letterSpacing: 0.45,
      color: COLORS.muted,
      flexShrink: 1,
    },
    sectionHeaderAction: {
      fontSize: 14,
      fontWeight: "600",
      color: COLORS.primary,
    },
    sectionHeaderTrailing: {
      fontSize: 12.5,
      fontWeight: "500",
      color: COLORS.muted,
    },
    hairlineDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: COLORS.hairline,
    },
    collapsibleWrap: {
      borderRadius: 16,
      backgroundColor: COLORS.card,
      overflow: "hidden",
    },
    collapsibleHeader: {
      minHeight: 48,
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    rowPressed: {
      opacity: 0.65,
    },
    collapsibleTitle: {
      fontSize: 16,
      fontWeight: "600",
      color: COLORS.ink,
      letterSpacing: -0.25,
      flex: 1,
    },
    collapsibleRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    collapsibleCountPill: {
      backgroundColor: COLORS.subtle,
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    collapsibleCount: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.muted,
      fontVariant: ["tabular-nums"],
    },
    collapsibleBody: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: COLORS.hairline,
      padding: 16,
      gap: 12,
    },
    fieldWrap: {
      gap: 6,
    },
    fieldLabel: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.muted,
      letterSpacing: -0.05,
    },
    input: {
      minHeight: 44,
      borderWidth: 1,
      borderColor: "transparent",
      borderRadius: 12,
      backgroundColor: COLORS.subtle,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: 16,
      color: COLORS.ink,
    },
    inputFocused: {
      backgroundColor: COLORS.card,
      borderColor: COLORS.primary,
    },
    inputMultiline: {
      minHeight: 110,
      textAlignVertical: "top",
    },
    fieldHint: {
      fontSize: 12.5,
      color: COLORS.muted,
    },
    searchBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 40,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: COLORS.subtle,
      borderWidth: 1,
      borderColor: "transparent",
    },
    searchBoxFocused: {
      backgroundColor: COLORS.card,
      borderColor: COLORS.primary,
    },
    searchTextInput: {
      flex: 1,
      fontSize: 16,
      color: COLORS.ink,
      paddingVertical: 7,
    },
    segmentWrap: {
      position: "relative",
      flexDirection: "row",
      backgroundColor: COLORS.subtle,
      borderRadius: 10,
      padding: 2.5,
    },
    segmentThumb: {
      position: "absolute",
      top: 2.5,
      bottom: 2.5,
      left: 2.5,
      borderRadius: 8,
      backgroundColor: COLORS.isDark ? "#3A3A3C" : "#FFFFFF",
      shadowColor: "#000000",
      shadowOpacity: COLORS.isDark ? 0.35 : 0.12,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 1 },
      elevation: 2,
    },
    segmentBtn: {
      flex: 1,
      minHeight: 33,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 8,
      paddingHorizontal: 8,
      zIndex: 1,
    },
    segmentLabel: {
      fontSize: 13.5,
      fontWeight: "500",
      color: COLORS.muted,
      letterSpacing: -0.1,
    },
    segmentLabelActive: {
      color: COLORS.ink,
      fontWeight: "600",
    },
    toastWrap: {
      position: "absolute",
      left: 16,
      right: 16,
      zIndex: 50,
      alignItems: "center",
    },
    toastCapsuleSolid: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      borderRadius: 18,
      paddingHorizontal: 15,
      paddingVertical: 11,
      maxWidth: "100%",
      minWidth: 220,
      backgroundColor: COLORS.isDark ? "#F4F6FA" : "#101828",
      shadowColor: "#000000",
      shadowOpacity: 0.22,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
      elevation: 10,
    },
    toastMainPress: {
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
      flexShrink: 1,
    },
    toastText: {
      fontSize: 13.5,
      fontWeight: "600",
      color: COLORS.isDark ? "#101828" : "#FFFFFF",
      flexShrink: 1,
    },
    toastActionBtn: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 8,
    },
    toastActionText: {
      fontSize: 13.5,
      fontWeight: "800",
      color: COLORS.isDark ? "#257de0" : "#60A5FA",
    },
    tabBarFloatingWrap: {
      position: "absolute",
      left: 0,
      right: 0,
      alignItems: "center",
      zIndex: 30,
    },
    tabBarShadow: {
      width: 274,
      borderRadius: 32,
      shadowColor: COLORS.shadow,
      shadowOpacity: COLORS.isDark ? 0.52 : 0.16,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 10 },
      elevation: 10,
    },
    tabBarGlass: {
      borderRadius: 32,
      overflow: "hidden",
    },
    tabBarInner: {
      position: "relative",
      flexDirection: "row",
      padding: 6,
      height: 64,
      alignItems: "center",
    },
    tabActivePill: {
      position: "absolute",
      top: 6,
      bottom: 6,
      left: 6,
      borderRadius: 26,
      backgroundColor: COLORS.isDark ? "#F4F6FA" : "#101828",
    },
    tabItem: {
      flex: 1,
      height: 52,
      borderRadius: 26,
      alignItems: "center",
      justifyContent: "center",
      gap: 2,
      zIndex: 1,
    },
    tabLabel: {
      fontSize: 11.5,
      fontWeight: "700",
      color: COLORS.muted,
      letterSpacing: -0.1,
    },
    androidBar: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      minHeight: 80,
      paddingTop: 8,
      paddingHorizontal: 12,
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.card,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: COLORS.border,
      elevation: 8,
      zIndex: 30,
    },
    androidTabItem: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
    },
    androidPillInd: {
      width: 64,
      height: 32,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
    },
    androidPillIndActive: {
      backgroundColor: COLORS.isDark ? "#F4F6FA" : "#101828",
    },
    androidTabLabel: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.muted,
    },
    androidTabLabelSelected: {
      color: COLORS.ink,
      fontWeight: "700",
    },
  });
