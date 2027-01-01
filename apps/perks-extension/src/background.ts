import {
  ISSUER_SYNC_CONFIG,
  detectIssuerFromUrl,
  matchCardForIssuer,
  parseAmexBridgeMessage,
  type CardMatchResult,
  type SyncIssuer,
} from "@kch/perks-sync";
import type { MobileBootstrap } from "@kch/perks-types";
import { fetchPerksBootstrap, postPerksAction } from "./api";
import {
  loadSessionCaptures,
  loadSettings,
  normalizeServerUrl,
  saveSessionCaptures,
  saveSettings,
} from "./storage";
import {
  applyBridgeCapture,
  computeCaptureFingerprint,
  computeTabBadge,
  isCaptureSynced,
} from "./tab-state";
import type {
  AuthStatus,
  ExtensionMessage,
  ExtensionResponse,
  ExtensionSettings,
  PopupState,
  TabCaptureState,
} from "./types";

const BOOTSTRAP_TTL_MS = 2 * 60 * 1000;
const AUTO_SYNC_DEBOUNCE_MS = 1_500;

let hydrated = false;
let settingsCache: ExtensionSettings | null = null;
let captures = new Map<number, TabCaptureState>();
let bootstrapCache: {
  serverUrl: string;
  fetchedAt: number;
  auth: AuthStatus;
  bootstrap: MobileBootstrap | null;
} | null = null;

const autoSyncTimers = new Map<number, ReturnType<typeof setTimeout>>();

function localTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

async function ensureHydrated(): Promise<ExtensionSettings> {
  if (!hydrated) {
    const [loadedSettings, loadedCaptures] = await Promise.all([
      loadSettings(),
      loadSessionCaptures(),
    ]);
    settingsCache = loadedSettings;
    captures = loadedCaptures;
    hydrated = true;
  }
  if (!settingsCache) {
    settingsCache = await loadSettings();
  }
  return settingsCache;
}

async function ensureBootstrap(
  serverUrl: string,
  force = false,
): Promise<{ auth: AuthStatus; bootstrap: MobileBootstrap | null }> {
  if (
    !force &&
    bootstrapCache &&
    bootstrapCache.serverUrl === serverUrl &&
    Date.now() - bootstrapCache.fetchedAt < BOOTSTRAP_TTL_MS
  ) {
    return { auth: bootstrapCache.auth, bootstrap: bootstrapCache.bootstrap };
  }

  const res = await fetchPerksBootstrap(serverUrl);
  if (res.status === "ok") {
    bootstrapCache = {
      serverUrl,
      fetchedAt: Date.now(),
      auth: { state: "signed_in", user: res.bootstrap.user },
      bootstrap: res.bootstrap,
    };
  } else if (res.status === "unauthorized") {
    bootstrapCache = {
      serverUrl,
      fetchedAt: Date.now(),
      auth: { state: "signed_out" },
      bootstrap: null,
    };
  } else {
    bootstrapCache = {
      serverUrl,
      fetchedAt: Date.now(),
      auth: { state: "error", message: res.message },
      bootstrap: null,
    };
  }
  return { auth: bootstrapCache.auth, bootstrap: bootstrapCache.bootstrap };
}

function resolveCardMatch(
  capture: TabCaptureState | null,
  bootstrap: MobileBootstrap | null,
  settings: ExtensionSettings,
): { cardMatch: CardMatchResult | null; effectiveCardId: string | null } {
  if (!capture) return { cardMatch: null, effectiveCardId: null };
  const cards = bootstrap?.cards ?? [];
  const cardMatch = matchCardForIssuer({
    issuer: capture.issuer,
    cards,
    accountToken: capture.accountToken,
    cardHint: capture.cardHint,
    rawText: capture.rawText,
    rememberedTokenMap: settings.rememberedTokenMap,
  });
  const openCardIds = new Set(cards.filter((c) => !c.closed).map((c) => c.id));
  const validManual =
    capture.manualCardId && openCardIds.has(capture.manualCardId) ? capture.manualCardId : null;
  const effectiveCardId = validManual ?? cardMatch.cardId;
  return { cardMatch, effectiveCardId };
}

async function updateBadgeForTab(tabId: number): Promise<void> {
  const settings = await ensureHydrated();
  const capture = captures.get(tabId) ?? null;
  const bootstrap =
    bootstrapCache?.serverUrl === settings.serverUrl ? bootstrapCache.bootstrap : null;
  const { cardMatch, effectiveCardId } = resolveCardMatch(capture, bootstrap, settings);
  const badge = computeTabBadge({
    capture,
    autoSync: settings.autoSync,
    cardMatch,
    effectiveCardId,
  });
  try {
    await chrome.action.setBadgeText({ tabId, text: badge.text });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: badge.color });
  } catch {
    // Tab may have closed
  }
}

async function syncTabCapture(
  tabId: number,
  chosenCardId: string | null,
  isAuto: boolean,
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const settings = await ensureHydrated();
  const capture = captures.get(tabId);
  if (!capture || (capture.offers.length === 0 && capture.points.length === 0)) {
    return { ok: false, error: "No offers or points captured on this tab yet." };
  }
  if (capture.syncing) {
    return { ok: false, error: "Sync already in progress." };
  }

  const fingerprint = computeCaptureFingerprint(capture);
  if (isAuto && capture.lastSyncedFingerprint === fingerprint) {
    return { ok: true, message: capture.lastSyncMessage ?? "Already synced." };
  }

  const { auth, bootstrap } = await ensureBootstrap(settings.serverUrl, false);
  if (auth.state !== "signed_in" || !bootstrap) {
    return {
      ok: false,
      error: auth.state === "error" ? auth.message : "Sign in to Perks first.",
    };
  }

  const { cardMatch, effectiveCardId } = resolveCardMatch(capture, bootstrap, settings);
  const targetCardId = chosenCardId !== undefined ? chosenCardId : effectiveCardId;

  if (isAuto) {
    const canAutoSync =
      (Boolean(capture.manualCardId) && Boolean(targetCardId)) ||
      (Boolean(cardMatch?.confident) && Boolean(targetCardId));
    if (!canAutoSync) {
      await updateBadgeForTab(tabId);
      return { ok: false, error: "Ambiguous card match; awaiting manual confirmation." };
    }
  }

  const syncingState: TabCaptureState = { ...capture, syncing: true, error: null };
  captures.set(tabId, syncingState);
  await updateBadgeForTab(tabId);

  const payload = {
    type: "offers.syncStructured" as const,
    cardId: targetCardId ?? undefined,
    cardHint: capture.cardHint || undefined,
    offers: capture.offers,
    pointsBalances: capture.points.map(({ program, balance }) => ({ program, balance })),
    source: ISSUER_SYNC_CONFIG[capture.issuer].actionSource,
  };

  const result = await postPerksAction(settings.serverUrl, payload);
  const latest = captures.get(tabId) ?? syncingState;

  if (result.status === "ok") {
    if (result.response.bootstrap) {
      bootstrapCache = {
        serverUrl: settings.serverUrl,
        fetchedAt: Date.now(),
        auth: { state: "signed_in", user: result.response.bootstrap.user },
        bootstrap: result.response.bootstrap,
      };
    }
    const msg = result.response.message ?? "Synced to Perks.";
    captures.set(tabId, {
      ...latest,
      syncing: false,
      error: null,
      manualCardId: targetCardId,
      lastSyncedFingerprint: fingerprint,
      lastSyncedAt: Date.now(),
      lastSyncMessage: msg,
    });

    // Remember manual card selection for this accountToken going forward.
    if (!isAuto && targetCardId && latest.accountToken) {
      settings.rememberedTokenMap = {
        ...settings.rememberedTokenMap,
        [latest.accountToken]: targetCardId,
      };
      settingsCache = settings;
      await saveSettings(settings);
    }

    await saveSessionCaptures(captures);
    await updateBadgeForTab(tabId);
    return { ok: true, message: msg };
  }

  const errMsg =
    result.status === "unauthorized"
      ? "Your Perks session expired. Sign in to Perks and retry."
      : result.message;

  if (result.status === "unauthorized") {
    bootstrapCache = {
      serverUrl: settings.serverUrl,
      fetchedAt: Date.now(),
      auth: { state: "signed_out" },
      bootstrap: null,
    };
  }

  captures.set(tabId, {
    ...latest,
    syncing: false,
    error: errMsg,
  });
  await saveSessionCaptures(captures);
  await updateBadgeForTab(tabId);
  return { ok: false, error: errMsg };
}

function scheduleAutoSync(tabId: number) {
  const existing = autoSyncTimers.get(tabId);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    autoSyncTimers.delete(tabId);
    void (async () => {
      const settings = await ensureHydrated();
      if (!settings.autoSync) return;
      const capture = captures.get(tabId);
      if (!capture || isCaptureSynced(capture)) return;
      const { auth, bootstrap } = await ensureBootstrap(settings.serverUrl, false);
      if (auth.state !== "signed_in" || !bootstrap) return;
      const { cardMatch, effectiveCardId } = resolveCardMatch(capture, bootstrap, settings);
      if ((capture.manualCardId || cardMatch?.confident) && effectiveCardId) {
        await syncTabCapture(tabId, effectiveCardId, true);
      } else {
        await updateBadgeForTab(tabId);
      }
    })();
  }, AUTO_SYNC_DEBOUNCE_MS);
  autoSyncTimers.set(tabId, timer);
}

async function handleBridgeEvent(tabId: number, tabUrl: string, rawJson: string) {
  const settings = await ensureHydrated();
  const issuer: SyncIssuer | null = detectIssuerFromUrl(tabUrl);
  if (!issuer) return;

  const today =
    bootstrapCache?.serverUrl === settings.serverUrl && bootstrapCache.bootstrap?.today
      ? bootstrapCache.bootstrap.today
      : localTodayIso();

  const parsed = parseAmexBridgeMessage(rawJson, today, issuer);
  if (!parsed) return;

  const prev = captures.get(tabId) ?? null;
  const next = applyBridgeCapture(prev, tabId, issuer, parsed);
  if (!next) return;

  captures.set(tabId, next);
  await saveSessionCaptures(captures);

  // Ensure we have cards loaded so badge & auto-sync know whether the card match is confident.
  if (settings.autoSync) {
    await ensureBootstrap(settings.serverUrl, false);
  }

  await updateBadgeForTab(tabId);

  if (settings.autoSync && !isCaptureSynced(next)) {
    scheduleAutoSync(tabId);
  }
}

async function buildPopupState(tabIdOverride?: number, forceRefresh = false): Promise<PopupState> {
  const settings = await ensureHydrated();
  const { auth, bootstrap } = await ensureBootstrap(settings.serverUrl, forceRefresh);

  let activeTabId: number | null = tabIdOverride ?? null;
  let activeTabUrl = "";

  if (activeTabId !== null) {
    try {
      const tab = await chrome.tabs.get(activeTabId);
      activeTabUrl = tab.url ?? "";
    } catch {
      activeTabId = null;
    }
  } else {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (active?.id !== undefined) {
      activeTabId = active.id;
      activeTabUrl = active.url ?? "";
    }
  }

  const activeIssuer = activeTabUrl ? detectIssuerFromUrl(activeTabUrl) : null;
  const capture = activeTabId !== null && activeIssuer ? (captures.get(activeTabId) ?? null) : null;
  const { cardMatch, effectiveCardId } = resolveCardMatch(capture, bootstrap, settings);

  if (activeTabId !== null && capture) {
    await updateBadgeForTab(activeTabId);
  }

  return {
    settings,
    auth,
    bootstrap,
    activeTabId,
    activeTabUrl,
    activeIssuer,
    capture,
    cardMatch,
    effectiveCardId,
    isCurrentBatchSynced: isCaptureSynced(capture),
  };
}

chrome.tabs.onRemoved.addListener((tabId) => {
  const timer = autoSyncTimers.get(tabId);
  if (timer) {
    clearTimeout(timer);
    autoSyncTimers.delete(tabId);
  }
  if (captures.delete(tabId)) {
    void saveSessionCaptures(captures);
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (!changeInfo.url) return;
  const nextIssuer = detectIssuerFromUrl(changeInfo.url);
  const existing = captures.get(tabId);
  if (existing && nextIssuer !== existing.issuer) {
    captures.delete(tabId);
    void saveSessionCaptures(captures);
    void chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, sender, sendResponse: (res: ExtensionResponse) => void) => {
    void (async () => {
      try {
        if (message.type === "BRIDGE_EVENT") {
          const tabId = sender.tab?.id;
          const tabUrl = sender.tab?.url ?? sender.url ?? "";
          if (tabId !== undefined && tabUrl) {
            await handleBridgeEvent(tabId, tabUrl, message.rawJson);
          }
          sendResponse({ ok: true });
          return;
        }

        if (message.type === "GET_POPUP_STATE") {
          const state = await buildPopupState(message.tabId, false);
          sendResponse({ ok: true, state });
          return;
        }

        if (message.type === "REFRESH_BOOTSTRAP") {
          const state = await buildPopupState(message.tabId, true);
          sendResponse({ ok: true, state });
          return;
        }

        if (message.type === "RESCAN_TAB") {
          try {
            await chrome.tabs.sendMessage(message.tabId, { type: "REQUEST_DOM_CAPTURE" });
          } catch {
            // Content script may not be attached on non-issuer tab
          }
          // Wait briefly for DOM capture message to arrive and update state.
          await new Promise((r) => setTimeout(r, 300));
          const state = await buildPopupState(message.tabId, false);
          sendResponse({ ok: true, state });
          return;
        }

        if (message.type === "SELECT_TAB_CARD") {
          const settings = await ensureHydrated();
          const capture = captures.get(message.tabId);
          if (capture) {
            captures.set(message.tabId, {
              ...capture,
              manualCardId: message.cardId,
              lastSyncedFingerprint: null,
              error: null,
            });
            if (message.cardId && capture.accountToken) {
              settings.rememberedTokenMap = {
                ...settings.rememberedTokenMap,
                [capture.accountToken]: message.cardId,
              };
              settingsCache = settings;
              await saveSettings(settings);
            }
            await saveSessionCaptures(captures);
            await updateBadgeForTab(message.tabId);
          }
          const state = await buildPopupState(message.tabId, false);
          sendResponse({ ok: true, state });
          return;
        }

        if (message.type === "SYNC_TAB") {
          const res = await syncTabCapture(message.tabId, message.cardId, false);
          const state = await buildPopupState(message.tabId, false);
          if (res.ok) {
            sendResponse({ ok: true, state, message: res.message });
          } else {
            sendResponse({ ok: false, error: res.error ?? "Sync failed.", state });
          }
          return;
        }

        if (message.type === "MARK_CHECKED") {
          const settings = await ensureHydrated();
          const res = await postPerksAction(settings.serverUrl, {
            type: "offers.markChecked",
            cardId: message.cardId,
          });
          if (res.status === "ok") {
            if (res.response.bootstrap) {
              bootstrapCache = {
                serverUrl: settings.serverUrl,
                fetchedAt: Date.now(),
                auth: { state: "signed_in", user: res.response.bootstrap.user },
                bootstrap: res.response.bootstrap,
              };
            }
            const capture = captures.get(message.tabId);
            if (capture) {
              captures.set(message.tabId, {
                ...capture,
                manualCardId: message.cardId,
                lastSyncMessage: res.response.message ?? "Marked card checked.",
                lastSyncedAt: Date.now(),
                error: null,
              });
              await saveSessionCaptures(captures);
            }
            const state = await buildPopupState(message.tabId, false);
            sendResponse({
              ok: true,
              state,
              message: res.response.message ?? "Marked card checked.",
            });
          } else {
            const err = res.status === "unauthorized" ? "Sign in to Perks first." : res.message;
            const state = await buildPopupState(message.tabId, false);
            sendResponse({ ok: false, error: err, state });
          }
          return;
        }

        if (message.type === "SET_AUTO_SYNC") {
          const settings = await ensureHydrated();
          settings.autoSync = Boolean(message.enabled);
          settingsCache = settings;
          await saveSettings(settings);
          if (message.tabId !== undefined) {
            await updateBadgeForTab(message.tabId);
            if (settings.autoSync) {
              scheduleAutoSync(message.tabId);
            }
          }
          const state = await buildPopupState(message.tabId, false);
          sendResponse({ ok: true, state });
          return;
        }

        if (message.type === "SET_SERVER_URL") {
          const normalized = normalizeServerUrl(message.serverUrl);
          if (!normalized) {
            sendResponse({
              ok: false,
              error: "Enter a valid https:// URL (or http://localhost:3000).",
            });
            return;
          }
          const settings = await ensureHydrated();
          settings.serverUrl = normalized;
          settingsCache = settings;
          bootstrapCache = null;
          await saveSettings(settings);
          const state = await buildPopupState(message.tabId, true);
          sendResponse({ ok: true, state });
          return;
        }
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : "Unexpected extension error.",
        });
      }
    })();

    return true;
  },
);
