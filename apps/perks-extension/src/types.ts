import type { CardMatchResult, DetectedPointsBalance, SyncIssuer } from "@kch/perks-sync";
import type { MobileBootstrap, StructuredOfferInput } from "@kch/perks-types";

export const DEFAULT_SERVER_URL = "https://kch-six.vercel.app";
export const LOCAL_SERVER_URL = "http://localhost:3000";

export type ExtensionSettings = {
  serverUrl: string;
  autoSync: boolean;
  /** Maps issuer accountToken -> confirmed Perks card ID. */
  rememberedTokenMap: Record<string, string>;
};

export type TabCaptureState = {
  tabId: number;
  issuer: SyncIssuer;
  pageUrl: string;
  offers: StructuredOfferInput[];
  points: DetectedPointsBalance[];
  rawText: string;
  accountToken: string;
  cardHint: string;
  lastCaptureAt: number;
  /** Explicitly chosen card ID by the user in the popup for this tab/token. */
  manualCardId: string | null;
  lastSyncedFingerprint: string | null;
  lastSyncedAt: number | null;
  lastSyncMessage: string | null;
  syncing: boolean;
  error: string | null;
};

export type AuthStatus =
  | { state: "signed_in"; user: MobileBootstrap["user"] }
  | { state: "signed_out" }
  | { state: "error"; message: string };

export type PopupState = {
  settings: ExtensionSettings;
  auth: AuthStatus;
  bootstrap: MobileBootstrap | null;
  activeTabId: number | null;
  activeTabUrl: string;
  activeIssuer: SyncIssuer | null;
  capture: TabCaptureState | null;
  cardMatch: CardMatchResult | null;
  effectiveCardId: string | null;
  isCurrentBatchSynced: boolean;
};

export type ExtensionMessage =
  | { type: "BRIDGE_EVENT"; rawJson: string }
  | { type: "GET_POPUP_STATE"; tabId?: number }
  | { type: "REFRESH_BOOTSTRAP"; tabId?: number }
  | { type: "RESCAN_TAB"; tabId: number }
  | { type: "SELECT_TAB_CARD"; tabId: number; cardId: string | null }
  | { type: "SYNC_TAB"; tabId: number; cardId: string | null }
  | { type: "MARK_CHECKED"; tabId: number; cardId: string }
  | { type: "SET_AUTO_SYNC"; enabled: boolean; tabId?: number }
  | { type: "SET_SERVER_URL"; serverUrl: string; tabId?: number };

export type ExtensionResponse =
  | { ok: true; state?: PopupState; message?: string }
  | { ok: false; error: string; state?: PopupState };
