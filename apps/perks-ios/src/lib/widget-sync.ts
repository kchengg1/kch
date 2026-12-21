import { NativeModules, Platform } from "react-native";
import type { MobileBootstrap } from "../types";
import { buildWidgetSnapshot, type PerksWidgetSnapshot } from "./widget-sync-helpers";

export * from "./widget-sync-helpers";

type PerksWidgetBridgeModule = {
  saveSnapshot?: (jsonString: string) => void;
};

/**
 * Writes the latest Perks widget snapshot to iOS App Group UserDefaults
 * when the native PerksWidgetBridge module is installed.
 * Safe no-op in Expo Go, Android, Web, or before native rebuild.
 */
export function syncWidgetSnapshot(
  bootstrap: MobileBootstrap,
  streakMonthsOverride?: number,
): PerksWidgetSnapshot | null {
  const snapshot = buildWidgetSnapshot(bootstrap, streakMonthsOverride);
  if (Platform.OS !== "ios") return snapshot;

  try {
    const bridge = (NativeModules as { PerksWidgetBridge?: PerksWidgetBridgeModule })
      .PerksWidgetBridge;
    if (bridge && typeof bridge.saveSnapshot === "function") {
      bridge.saveSnapshot(JSON.stringify(snapshot));
    }
  } catch {
    // Never crash JS runtime if native widget bridge is unavailable
  }

  return snapshot;
}
