import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import * as SystemUI from "expo-system-ui";
import { getStoredThemeMode, setStoredThemeMode, type StoredThemeMode } from "./storage";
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

/** Sapphire Concierge — Light (Crisp ceramic canvas, elevated white cards, deep sapphire navy). */
export const LIGHT_COLORS: ThemeColors = {
  isDark: false,
  bg: "#f2f4f8",
  card: "#ffffff",
  subtle: "#eaf0f7",
  border: "rgba(15, 31, 61, 0.08)",
  borderStrong: "rgba(15, 31, 61, 0.15)",
  hairline: "rgba(15, 31, 61, 0.09)",
  shadow: "#0f1f3d",
  glassTint: "rgba(255, 255, 255, 0.65)",
  glassFallbackBg: "rgba(255, 255, 255, 0.86)",
  glassBorder: "rgba(255, 255, 255, 0.72)",
  ink: "#0b1730",
  muted: "#536582",
  faint: "#8999b2",
  primary: "#1e3a8a",
  primaryInk: "#f8faff",
  primarySoft: "rgba(30, 58, 138, 0.10)",
  accent: "#d97706",
  accentSoft: "rgba(217, 119, 6, 0.12)",
  heroBg: "#13295c",
  heroAccentBg: "#1e3a8a",
  heroGradStart: "#0f2252",
  heroGradMid: "#193579",
  heroGradEnd: "#1e4096",
  heroSurface: "rgba(255, 255, 255, 0.13)",
  heroInk: "#f8faff",
  heroMuted: "rgba(248, 250, 255, 0.74)",
  heroGold: "#fcd34d",
  greenBg: "rgba(13, 148, 136, 0.11)",
  greenBorder: "rgba(13, 148, 136, 0.24)",
  greenInk: "#0f766e",
  greenFill: "#0d9488",
  amberBg: "rgba(217, 119, 6, 0.11)",
  amberBorder: "rgba(217, 119, 6, 0.26)",
  amberInk: "#92400e",
  amberFill: "#d97706",
  redBg: "rgba(225, 29, 72, 0.10)",
  redBorder: "rgba(225, 29, 72, 0.24)",
  redInk: "#be123c",
  redFill: "#e11d48",
};

/** Sapphire Concierge — Dark (Deep midnight obsidian-navy, luminous elevated surfaces, sky & teal). */
export const DARK_COLORS: ThemeColors = {
  isDark: true,
  bg: "#080d1a",
  card: "#111a30",
  subtle: "#1a2644",
  border: "rgba(148, 179, 232, 0.13)",
  borderStrong: "rgba(148, 179, 232, 0.24)",
  hairline: "rgba(148, 179, 232, 0.12)",
  shadow: "#000000",
  glassTint: "rgba(17, 26, 48, 0.58)",
  glassFallbackBg: "rgba(17, 26, 48, 0.86)",
  glassBorder: "rgba(255, 255, 255, 0.14)",
  ink: "#f2f6ff",
  muted: "#95a8ce",
  faint: "#63779e",
  primary: "#60a5fa",
  primaryInk: "#061024",
  primarySoft: "rgba(96, 165, 250, 0.16)",
  accent: "#fbbf24",
  accentSoft: "rgba(251, 191, 36, 0.15)",
  heroBg: "#11224a",
  heroAccentBg: "#1b3670",
  heroGradStart: "#0e1d42",
  heroGradMid: "#162e66",
  heroGradEnd: "#1f428a",
  heroSurface: "rgba(255, 255, 255, 0.10)",
  heroInk: "#f2f6ff",
  heroMuted: "rgba(242, 246, 255, 0.72)",
  heroGold: "#fcd34d",
  greenBg: "rgba(45, 212, 191, 0.14)",
  greenBorder: "rgba(45, 212, 191, 0.30)",
  greenInk: "#5eead4",
  greenFill: "#2dd4bf",
  amberBg: "rgba(251, 191, 36, 0.14)",
  amberBorder: "rgba(251, 191, 36, 0.30)",
  amberInk: "#fde68a",
  amberFill: "#fbbf24",
  redBg: "rgba(251, 113, 133, 0.15)",
  redBorder: "rgba(251, 113, 133, 0.30)",
  redInk: "#fda4af",
  redFill: "#fb7185",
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
};

const ThemeContext = createContext<ThemeContextValue>({
  mode: "system",
  isDark: false,
  colors: LIGHT_COLORS,
  setMode: () => undefined,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>("system");

  useEffect(() => {
    let mounted = true;
    void getStoredThemeMode().then((saved) => {
      if (mounted) setModeState(saved);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void setStoredThemeMode(next);
  }, []);

  const isDark = mode === "dark" || (mode === "system" && systemScheme === "dark");
  const colors = isDark ? DARK_COLORS : LIGHT_COLORS;

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
  }, [colors.bg]);

  const value = useMemo(() => ({ mode, isDark, colors, setMode }), [mode, isDark, colors, setMode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

export function useThemedStyles<T>(factory: (colors: ThemeColors) => T): T {
  const { colors } = useTheme();
  return getCachedThemedStyles(colors, factory);
}
