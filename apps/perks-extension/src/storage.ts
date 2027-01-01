import { DEFAULT_SERVER_URL, type ExtensionSettings, type TabCaptureState } from "./types";

const SETTINGS_KEY = "perks_ext_settings_v1";
const TAB_CAPTURES_SESSION_KEY = "perks_ext_tab_captures_v1";

export function normalizeServerUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.protocol === "http:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function defaultSettings(): ExtensionSettings {
  return {
    serverUrl: DEFAULT_SERVER_URL,
    autoSync: false,
    rememberedTokenMap: {},
  };
}

export async function loadSettings(): Promise<ExtensionSettings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  const raw = stored[SETTINGS_KEY] as Partial<ExtensionSettings> | undefined;
  const serverUrl = normalizeServerUrl(raw?.serverUrl ?? "") ?? DEFAULT_SERVER_URL;
  const autoSync = Boolean(raw?.autoSync);
  const rememberedTokenMap: Record<string, string> = {};
  if (raw?.rememberedTokenMap && typeof raw.rememberedTokenMap === "object") {
    for (const [k, v] of Object.entries(raw.rememberedTokenMap)) {
      if (typeof k === "string" && k.trim() && typeof v === "string" && v.trim()) {
        rememberedTokenMap[k.trim()] = v.trim();
      }
    }
  }
  return { serverUrl, autoSync, rememberedTokenMap };
}

export async function saveSettings(settings: ExtensionSettings): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

export async function loadSessionCaptures(): Promise<Map<number, TabCaptureState>> {
  const out = new Map<number, TabCaptureState>();
  try {
    const stored = await chrome.storage.session.get(TAB_CAPTURES_SESSION_KEY);
    const raw = stored[TAB_CAPTURES_SESSION_KEY] as Record<string, TabCaptureState> | undefined;
    if (raw && typeof raw === "object") {
      for (const [key, value] of Object.entries(raw)) {
        const tabId = Number(key);
        if (Number.isInteger(tabId) && value && typeof value === "object") {
          out.set(tabId, { ...value, syncing: false });
        }
      }
    }
  } catch {
    // chrome.storage.session may be unavailable in tests
  }
  return out;
}

export async function saveSessionCaptures(captures: Map<number, TabCaptureState>): Promise<void> {
  try {
    const serialized: Record<string, TabCaptureState> = {};
    for (const [tabId, capture] of captures.entries()) {
      // Keep rawText bounded so session storage stays well below quota.
      serialized[String(tabId)] = {
        ...capture,
        rawText: capture.rawText.slice(0, 20_000),
      };
    }
    await chrome.storage.session.set({ [TAB_CAPTURES_SESSION_KEY]: serialized });
  } catch {
    // Ignore session storage errors
  }
}
