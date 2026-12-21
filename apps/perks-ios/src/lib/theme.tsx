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

/** Perks Premium Palette — Light (#F2F3F7 canvas, #FFFFFF cards, #101828 ink, #257de0 accent). */
export const LIGHT_COLORS: ThemeColors = {
  isDark: false,
  bg: "#F2F3F7",
  card: "#FFFFFF",
  subtle: "#F2F4F7",
  border: "#EAECF0",
  borderStrong: "#E4E7EC",
  hairline: "#F2F4F7",
  shadow: "#101828",
  glassTint: "rgba(255, 255, 255, 0.86)",
  glassFallbackBg: "rgba(255, 255, 255, 0.96)",
  glassBorder: "rgba(16, 24, 40, 0.08)",
  ink: "#101828",
  muted: "#5D6679",
  faint: "#98A2B3",
  primary: "#257de0",
  primaryInk: "#FFFFFF",
  primarySoft: "rgba(37, 125, 224, 0.12)",
  accent: "#f47230",
  accentSoft: "rgba(244, 114, 48, 0.14)",
  heroBg: "#101828",
  heroAccentBg: "#257de0",
  heroGradStart: "#101828",
  heroGradMid: "#1B263B",
  heroGradEnd: "#101828",
  heroSurface: "rgba(255, 255, 255, 0.12)",
  heroInk: "#FFFFFF",
  heroMuted: "#C5CBD6",
  heroGold: "#f2a600",
  greenBg: "#E8F7EE",
  greenBorder: "rgba(18, 161, 80, 0.24)",
  greenInk: "#0B6B3A",
  greenFill: "#12A150",
  amberBg: "#FFF1E6",
  amberBorder: "#FCD9BD",
  amberInk: "#B54708",
  amberFill: "#f47230",
  redBg: "#FEECEB",
  redBorder: "rgba(217, 45, 32, 0.24)",
  redInk: "#B42318",
  redFill: "#D92D20",
};

/** Perks Premium Palette — Dark (#0B0F17 canvas, #151C28 cards, #F4F6FA ink, #4DA3FF accent). */
export const DARK_COLORS: ThemeColors = {
  isDark: true,
  bg: "#0B0F17",
  card: "#151C28",
  subtle: "#1C2536",
  border: "#243044",
  borderStrong: "#2E3C54",
  hairline: "#202A3B",
  shadow: "#000000",
  glassTint: "rgba(21, 28, 40, 0.88)",
  glassFallbackBg: "rgba(19, 26, 38, 0.96)",
  glassBorder: "rgba(255, 255, 255, 0.10)",
  ink: "#F4F6FA",
  muted: "#9AA5B8",
  faint: "#66758E",
  primary: "#4DA3FF",
  primaryInk: "#FFFFFF",
  primarySoft: "rgba(77, 163, 255, 0.18)",
  accent: "#FB923C",
  accentSoft: "rgba(251, 146, 60, 0.18)",
  heroBg: "#1A2438",
  heroAccentBg: "#4DA3FF",
  heroGradStart: "#1A2438",
  heroGradMid: "#23304A",
  heroGradEnd: "#1A2438",
  heroSurface: "rgba(255, 255, 255, 0.10)",
  heroInk: "#FFFFFF",
  heroMuted: "#C5CBD6",
  heroGold: "#FACC15",
  greenBg: "#0F3524",
  greenBorder: "rgba(110, 231, 168, 0.28)",
  greenInk: "#6EE7A8",
  greenFill: "#22C55E",
  amberBg: "#3D210E",
  amberBorder: "rgba(253, 186, 116, 0.30)",
  amberInk: "#FDBA74",
  amberFill: "#FB923C",
  redBg: "rgba(239, 68, 68, 0.16)",
  redBorder: "rgba(248, 113, 113, 0.30)",
  redInk: "#FCA5A5",
  redFill: "#EF4444",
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
