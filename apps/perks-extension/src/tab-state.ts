import {
  mergeCapturedOffers,
  mergeDetectedPoints,
  offerBatchFingerprint,
  type AmexBridgeCapture,
  type CardMatchResult,
  type SyncIssuer,
} from "@kch/perks-sync";
import type { TabCaptureState } from "./types";

export function computeCaptureFingerprint(capture: TabCaptureState): string {
  const offersFp = offerBatchFingerprint(capture.offers, capture.accountToken);
  const pointsFp = [...capture.points]
    .sort((a, b) => a.program.localeCompare(b.program))
    .map((p) => `${p.program}:${p.balance}`)
    .join(",");
  return `${capture.issuer}|${offersFp}|${pointsFp}`;
}

export function isCaptureSynced(capture: TabCaptureState | null): boolean {
  if (!capture) return false;
  if (capture.offers.length === 0 && capture.points.length === 0) return false;
  return capture.lastSyncedFingerprint === computeCaptureFingerprint(capture);
}

/**
 * Pure reducer that merges an incoming bridge capture into the current tab's state.
 * Automatically resets accumulated offers whenever the user switches to a different
 * card (`accountToken` changes) or navigates to a different issuer in the same tab.
 */
export function applyBridgeCapture(
  prev: TabCaptureState | null,
  tabId: number,
  issuer: SyncIssuer,
  capture: AmexBridgeCapture,
  now = Date.now(),
): TabCaptureState | null {
  if (capture.kind === "switcher_result") return prev;

  const base: TabCaptureState =
    prev && prev.issuer === issuer
      ? prev
      : {
          tabId,
          issuer,
          pageUrl: capture.pageUrl,
          offers: [],
          points: [],
          rawText: "",
          accountToken: "",
          cardHint: "",
          lastCaptureAt: now,
          manualCardId: null,
          lastSyncedFingerprint: null,
          lastSyncedAt: null,
          lastSyncMessage: null,
          syncing: false,
          error: null,
        };

  if (capture.kind === "points") {
    return {
      ...base,
      pageUrl: capture.pageUrl || base.pageUrl,
      points: mergeDetectedPoints(base.points, capture.points),
      lastCaptureAt: now,
      error: null,
    };
  }

  if (capture.kind === "card_hint") {
    const tokenChanged = Boolean(
      capture.accountToken && base.accountToken && capture.accountToken !== base.accountToken,
    );
    return {
      ...base,
      pageUrl: capture.pageUrl || base.pageUrl,
      offers: tokenChanged ? [] : base.offers,
      rawText: tokenChanged ? "" : base.rawText,
      accountToken: capture.accountToken || base.accountToken,
      cardHint: capture.cardHint || (tokenChanged ? "" : base.cardHint),
      manualCardId: tokenChanged ? null : base.manualCardId,
      lastSyncedFingerprint: tokenChanged ? null : base.lastSyncedFingerprint,
      lastSyncMessage: tokenChanged ? null : base.lastSyncMessage,
      lastCaptureAt: now,
    };
  }

  // capture.kind === "offers"
  const tokenChanged = Boolean(
    capture.accountToken && base.accountToken && capture.accountToken !== base.accountToken,
  );
  const nextOffers = tokenChanged
    ? mergeCapturedOffers([], capture.offers)
    : mergeCapturedOffers(base.offers, capture.offers);
  const nextPoints = mergeDetectedPoints(base.points, capture.points);
  const nextRawText = capture.rawText || (tokenChanged ? "" : base.rawText);
  const nextToken = capture.accountToken || base.accountToken;
  const nextHint = capture.cardHint || (tokenChanged ? "" : base.cardHint);

  return {
    ...base,
    pageUrl: capture.pageUrl || base.pageUrl,
    offers: nextOffers,
    points: nextPoints,
    rawText: nextRawText,
    accountToken: nextToken,
    cardHint: nextHint,
    manualCardId: tokenChanged ? null : base.manualCardId,
    lastSyncedFingerprint: tokenChanged ? null : base.lastSyncedFingerprint,
    lastSyncMessage: tokenChanged ? null : base.lastSyncMessage,
    lastCaptureAt: now,
    error: null,
  };
}

export type BadgeDisplay = {
  text: string;
  color: string;
};

export function computeTabBadge(input: {
  capture: TabCaptureState | null;
  autoSync: boolean;
  cardMatch: CardMatchResult | null;
  effectiveCardId: string | null;
}): BadgeDisplay {
  const { capture, autoSync, cardMatch, effectiveCardId } = input;
  if (!capture || (capture.offers.length === 0 && capture.points.length === 0)) {
    return { text: "", color: "#2563eb" };
  }
  if (capture.syncing) {
    return { text: "...", color: "#2563eb" };
  }
  if (capture.error) {
    return { text: "!", color: "#dc2626" };
  }
  if (isCaptureSynced(capture)) {
    return { text: "✓", color: "#16a34a" };
  }
  const needsCardConfirm =
    autoSync && !capture.manualCardId && (!cardMatch?.confident || !effectiveCardId);
  const color = needsCardConfirm ? "#d97706" : "#2563eb";
  if (capture.offers.length > 0) {
    return {
      text: capture.offers.length > 999 ? "999+" : String(capture.offers.length),
      color,
    };
  }
  return { text: "pts", color };
}
