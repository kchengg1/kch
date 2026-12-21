import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import * as SystemUI from "expo-system-ui";
import {
  getStoredHolidayEffects,
  getStoredThemeMode,
  setStoredHolidayEffects,
  setStoredThemeMode,
  type StoredThemeMode,
} from "./storage";
import { getCachedThemedStyles } from "./theme-cache";

export type ThemeMode = StoredThemeMode;

export type ThemeColors = {
  isDark: boolean;
  bg: string;
  card: string;
  subtle: string;
  border: string;
  borderStrong: string;
  hairline: string;
  shadow: string;
  glassTint: string;
  glassFallbackBg: string;
  glassBorder: string;
  ink: string;
  muted: string;
  faint: string;
  primary: string;
  primaryInk: string;
  primarySoft: string;
  accent: string;
  accentSoft: string;
  heroBg: string;
  heroAccentBg: string;
  heroGradStart: string;
  heroGradMid: string;
  heroGradEnd: string;
  heroSurface: string;
  heroInk: string;
  heroMuted: string;
  heroGold: string;
  greenBg: string;
  greenBorder: string;
  greenInk: string;
  greenFill: string;
  amberBg: string;
  amberBorder: string;
  amberInk: string;
  amberFill: string;
  redBg: string;
  redBorder: string;
  redInk: string;
  redFill: string;
};

/** Apple HIG System Palette — Light (True iOS grouped canvas, borderless white cards, System Blue). */
export const LIGHT_COLORS: ThemeColors = {
  isDark: false,
  bg: "#F2F2F7",
  card: "#FFFFFF",
  subtle: "rgba(118, 118, 128, 0.12)",
  border: "rgba(60, 60, 67, 0.08)",
  borderStrong: "rgba(60, 60, 67, 0.18)",
  hairline: "rgba(60, 60, 67, 0.16)",
  shadow: "#000000",
  glassTint: "rgba(255, 255, 255, 0.72)",
  glassFallbackBg: "rgba(249, 249, 251, 0.92)",
  glassBorder: "rgba(255, 255, 255, 0.78)",
  ink: "#000000",
  muted: "rgba(60, 60, 67, 0.62)",
  faint: "rgba(60, 60, 67, 0.36)",
  primary: "#007AFF",
  primaryInk: "#FFFFFF",
  primarySoft: "rgba(0, 122, 255, 0.12)",
  accent: "#FF9500",
  accentSoft: "rgba(255, 149, 0, 0.14)",
  heroBg: "#1C1C1E",
  heroAccentBg: "#007AFF",
  heroGradStart: "#1C1C1E",
  heroGradMid: "#2C2C2E",
  heroGradEnd: "#1C1C1E",
  heroSurface: "rgba(255, 255, 255, 0.14)",
  heroInk: "#FFFFFF",
  heroMuted: "rgba(235, 235, 245, 0.72)",
  heroGold: "#FFD60A",
  greenBg: "rgba(52, 199, 89, 0.14)",
  greenBorder: "rgba(52, 199, 89, 0.28)",
  greenInk: "#1B8A3A",
  greenFill: "#34C759",
  amberBg: "rgba(255, 149, 0, 0.14)",
  amberBorder: "rgba(255, 149, 0, 0.28)",
  amberInk: "#B25E00",
  amberFill: "#FF9500",
  redBg: "rgba(255, 59, 48, 0.12)",
  redBorder: "rgba(255, 59, 48, 0.26)",
  redInk: "#D70015",
  redFill: "#FF3B30",
};

/** Apple HIG System Palette — Dark (True OLED black canvas, #1C1C1E elevated cards, System Blue). */
export const DARK_COLORS: ThemeColors = {
  isDark: true,
  bg: "#000000",
  card: "#1C1C1E",
  subtle: "rgba(118, 118, 128, 0.24)",
  border: "rgba(255, 255, 255, 0.08)",
  borderStrong: "rgba(255, 255, 255, 0.16)",
  hairline: "rgba(84, 84, 88, 0.65)",
  shadow: "#000000",
  glassTint: "rgba(28, 28, 30, 0.72)",
  glassFallbackBg: "rgba(28, 28, 30, 0.92)",
  glassBorder: "rgba(255, 255, 255, 0.14)",
  ink: "#FFFFFF",
  muted: "rgba(235, 235, 245, 0.60)",
  faint: "rgba(235, 235, 245, 0.34)",
  primary: "#0A84FF",
  primaryInk: "#FFFFFF",
  primarySoft: "rgba(10, 132, 255, 0.20)",
  accent: "#FF9F0A",
  accentSoft: "rgba(255, 159, 10, 0.18)",
  heroBg: "#1C1C1E",
  heroAccentBg: "#0A84FF",
  heroGradStart: "#1C1C1E",
  heroGradMid: "#2C2C2E",
  heroGradEnd: "#1C1C1E",
  heroSurface: "rgba(255, 255, 255, 0.10)",
  heroInk: "#FFFFFF",
  heroMuted: "rgba(235, 235, 245, 0.68)",
  heroGold: "#FFD60A",
  greenBg: "rgba(48, 209, 88, 0.16)",
  greenBorder: "rgba(48, 209, 88, 0.30)",
  greenInk: "#30D158",
  greenFill: "#30D158",
  amberBg: "rgba(255, 159, 10, 0.16)",
  amberBorder: "rgba(255, 159, 10, 0.30)",
  amberInk: "#FFD60A",
  amberFill: "#FF9F0A",
  redBg: "rgba(255, 69, 58, 0.16)",
  redBorder: "rgba(255, 69, 58, 0.30)",
  redInk: "#FF6961",
  redFill: "#FF453A",
};

export function isLightHex(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

type ThemeContextValue = {
  mode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  setMode: (mode: ThemeMode) => void;
  /** Seasonal holiday decorations on Overview (Christmas / New Year). */
  holidayEffects: boolean;
  setHolidayEffects: (enabled: boolean) => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  mode: "system",
  isDark: false,
  colors: LIGHT_COLORS,
  setMode: () => undefined,
  holidayEffects: true,
  setHolidayEffects: () => undefined,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>("system");
  const [holidayEffects, setHolidayEffectsState] = useState(true);

  useEffect(() => {
    let mounted = true;
    void getStoredThemeMode().then((saved) => {
      if (mounted) setModeState(saved);
    });
    void getStoredHolidayEffects().then((saved) => {
      if (mounted) setHolidayEffectsState(saved);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void setStoredThemeMode(next);
  }, []);

  const setHolidayEffects = useCallback((enabled: boolean) => {
    setHolidayEffectsState(enabled);
    void setStoredHolidayEffects(enabled);
  }, []);

  const isDark = mode === "dark" || (mode === "system" && systemScheme === "dark");
  const colors = isDark ? DARK_COLORS : LIGHT_COLORS;

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
  }, [colors.bg]);

  const value = useMemo(
    () => ({ mode, isDark, colors, setMode, holidayEffects, setHolidayEffects }),
    [mode, isDark, colors, setMode, holidayEffects, setHolidayEffects],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

export function useThemedStyles<T>(factory: (colors: ThemeColors) => T): T {
  const { colors } = useTheme();
  return getCachedThemedStyles(colors, factory);
}
