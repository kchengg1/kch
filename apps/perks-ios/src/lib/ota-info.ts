import * as Updates from "expo-updates";
import appConfig from "../../app.json";

export type OtaSnapshot = {
  appVersion: string;
  runtimeVersion: string;
  channel: string;
  otaBuild: string | null;
  updateId: string | null;
  shortUpdateId: string;
  isEmbeddedLaunch: boolean;
  isEnabled: boolean;
  createdAt: Date | null;
};

export function formatShortUpdateId(updateId: string | null | undefined): string {
  if (!updateId) return "embedded";
  return updateId.replace(/-/g, "").slice(0, 8);
}

export function formatOtaTimestamp(date: Date | null | undefined): string | null {
  if (!date || Number.isNaN(date.getTime())) return null;
  try {
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

export function formatOtaBundleLabel(
  snapshot: Pick<OtaSnapshot, "otaBuild" | "isEmbeddedLaunch" | "shortUpdateId" | "isEnabled">,
): string {
  if (snapshot.otaBuild) {
    return snapshot.isEmbeddedLaunch ? `${snapshot.otaBuild} (embedded)` : snapshot.otaBuild;
  }
  if (!snapshot.isEnabled) return "Local dev build";
  if (snapshot.isEmbeddedLaunch) return "Embedded binary";
  return `OTA ${snapshot.shortUpdateId}`;
}

export function formatOtaDebugLine(snapshot: OtaSnapshot): string {
  const parts = [`v${snapshot.runtimeVersion}`];
  if (snapshot.otaBuild) {
    parts.push(`OTA ${snapshot.otaBuild}`);
  } else if (snapshot.isEmbeddedLaunch) {
    parts.push("embedded");
  } else {
    parts.push("OTA");
  }
  if (snapshot.updateId) {
    parts.push(snapshot.shortUpdateId);
  }
  parts.push(snapshot.channel);
  return parts.join(" · ");
}

export function getOtaSnapshot(): OtaSnapshot {
  const appVersion = appConfig.expo.version ?? "0.0.0";
  const envBuild = process.env.EXPO_PUBLIC_OTA_BUILD?.trim() || null;
  const updateId = Updates.updateId ?? null;
  return {
    appVersion,
    runtimeVersion: Updates.runtimeVersion ?? appVersion,
    channel: Updates.channel ?? "local",
    otaBuild: envBuild,
    updateId,
    shortUpdateId: formatShortUpdateId(updateId),
    isEmbeddedLaunch: Boolean(Updates.isEmbeddedLaunch),
    isEnabled: Boolean(Updates.isEnabled),
    createdAt: Updates.createdAt ?? null,
  };
}

export type OtaCheckOutcome =
  | { status: "unavailable"; message: string }
  | { status: "up-to-date"; message: string }
  | { status: "ready"; message: string }
  | { status: "error"; message: string };

export async function checkAndFetchOtaUpdate(): Promise<OtaCheckOutcome> {
  if (!Updates.isEnabled) {
    return {
      status: "unavailable",
      message: "OTA checks are only available in TestFlight or APK builds.",
    };
  }
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) {
      return { status: "up-to-date", message: "Already on the latest OTA bundle." };
    }
    const fetched = await Updates.fetchUpdateAsync();
    if (fetched.isNew) {
      return { status: "ready", message: "New OTA bundle downloaded — tap Reload to apply." };
    }
    return { status: "up-to-date", message: "Already on the latest OTA bundle." };
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Could not check for updates right now.",
    };
  }
}

export async function reloadForOtaUpdate(): Promise<void> {
  await Updates.reloadAsync();
}
