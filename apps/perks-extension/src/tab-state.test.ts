import { describe, expect, it } from "vitest";
import type { AmexBridgeCapture, CardMatchResult } from "@kch/perks-sync";
import {
  applyBridgeCapture,
  computeCaptureFingerprint,
  computeTabBadge,
  isCaptureSynced,
} from "./tab-state";

const OFFER_A = {
  merchant: "Lululemon",
  details: "Spend $150 or more, get $30 back",
  valueCents: 3000,
  expiresOn: "2027-03-15",
  added: false,
};

const OFFER_B = {
  merchant: "Delta Air Lines",
  details: "Spend $300, get $60 back",
  valueCents: 6000,
  expiresOn: "2027-04-01",
  added: true,
};

describe("applyBridgeCapture", () => {
  it("merges offers and points from the same card accountToken", () => {
    const first: AmexBridgeCapture = {
      kind: "offers",
      source: "json",
      offers: [OFFER_A],
      points: [],
      rawText: "",
      cardHint: "Amex PRG (-10001)",
      accountToken: "tok_prg",
      pageUrl: "https://global.americanexpress.com/offers/eligible",
    };
    const s1 = applyBridgeCapture(null, 1, "amex", first, 1000);
    expect(s1?.offers).toHaveLength(1);
    expect(s1?.accountToken).toBe("tok_prg");

    const second: AmexBridgeCapture = {
      kind: "offers",
      source: "dom",
      offers: [OFFER_B],
      points: [
        {
          program: "American Express Membership Rewards",
          balance: 145000,
          source: "dom",
        },
      ],
      rawText: "Amex Offers",
      cardHint: "",
      accountToken: "tok_prg",
      pageUrl: "https://global.americanexpress.com/offers/eligible",
    };
    const s2 = applyBridgeCapture(s1, 1, "amex", second, 2000);
    expect(s2?.offers).toHaveLength(2);
    expect(s2?.points).toEqual([
      {
        program: "American Express Membership Rewards",
        balance: 145000,
        source: "dom",
      },
    ]);
    expect(s2?.cardHint).toBe("Amex PRG (-10001)");
  });

  it("resets offers and manualCardId when switching to a different accountToken on the same tab", () => {
    const card1 = applyBridgeCapture(
      null,
      1,
      "amex",
      {
        kind: "offers",
        source: "json",
        offers: [OFFER_A],
        points: [],
        rawText: "",
        cardHint: "Amex PRG (-10001)",
        accountToken: "tok_prg",
        pageUrl: "https://global.americanexpress.com/offers/eligible",
      },
      1000,
    )!;
    const syncedCard1 = {
      ...card1,
      manualCardId: "prg",
      lastSyncedFingerprint: computeCaptureFingerprint(card1),
      lastSyncMessage: "Saved 1 offer to Amex PRG.",
    };
    expect(isCaptureSynced(syncedCard1)).toBe(true);

    const card2 = applyBridgeCapture(
      syncedCard1,
      1,
      "amex",
      {
        kind: "offers",
        source: "json",
        offers: [OFFER_B],
        points: [],
        rawText: "",
        cardHint: "Amex Blue Business Plus (-20002)",
        accountToken: "tok_bbp",
        pageUrl: "https://global.americanexpress.com/offers/eligible",
      },
      2000,
    )!;

    expect(card2.offers).toEqual([OFFER_B]);
    expect(card2.accountToken).toBe("tok_bbp");
    expect(card2.manualCardId).toBeNull();
    expect(card2.lastSyncedFingerprint).toBeNull();
    expect(isCaptureSynced(card2)).toBe(false);
  });
});

describe("computeTabBadge", () => {
  const baseCapture = applyBridgeCapture(
    null,
    1,
    "chase",
    {
      kind: "offers",
      source: "json",
      offers: [OFFER_A, OFFER_B],
      points: [],
      rawText: "",
      cardHint: "",
      accountToken: "tok_chase",
      pageUrl: "https://secure.chase.com/web/auth/dashboard#/dashboard/merchantOffers/offer-hub",
    },
    1000,
  )!;

  it("shows blue offer count when unsynced with autoSync OFF", () => {
    expect(
      computeTabBadge({
        capture: baseCapture,
        autoSync: false,
        cardMatch: null,
        effectiveCardId: null,
      }),
    ).toEqual({ text: "2", color: "#2563eb" });
  });

  it("shows amber badge when autoSync is ON but card match is ambiguous", () => {
    const lowMatch: CardMatchResult = {
      cardId: "hyatt",
      confident: false,
      confidence: "low",
      reason: "Ambiguous",
    };
    expect(
      computeTabBadge({
        capture: baseCapture,
        autoSync: true,
        cardMatch: lowMatch,
        effectiveCardId: "hyatt",
      }),
    ).toEqual({ text: "2", color: "#d97706" });
  });

  it("shows green checkmark once current batch is synced", () => {
    const synced = {
      ...baseCapture,
      lastSyncedFingerprint: computeCaptureFingerprint(baseCapture),
    };
    expect(
      computeTabBadge({
        capture: synced,
        autoSync: false,
        cardMatch: null,
        effectiveCardId: "csr",
      }),
    ).toEqual({ text: "✓", color: "#16a34a" });
  });
});
