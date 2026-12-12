import { describe, expect, it } from "vitest";
import {
  AMEX_CAPTURE_SCRIPT,
  AMEX_SWITCH_CARD_SCRIPT,
  AMEX_WEBVIEW_BRIDGE_JS,
  classifyAmexUrl,
  mergeCapturedOffers,
  normalizeAmexExpiry,
  offerBatchFingerprint,
  parseAmexBridgeMessage,
  parseAmexOffersPayload,
} from "./amex-sync";

const TODAY = "2026-11-11";

describe("classifyAmexUrl", () => {
  it("classifies Amex login, offers, dashboard, and external URLs", () => {
    expect(classifyAmexUrl("https://global.americanexpress.com/offers/eligible")).toBe("offers");
    expect(classifyAmexUrl("https://global.americanexpress.com/offers/enrolled")).toBe("offers");
    expect(classifyAmexUrl("https://www.americanexpress.com/en-us/account/login")).toBe("login");
    expect(classifyAmexUrl("https://global.americanexpress.com/dashboard")).toBe("dashboard");
    expect(classifyAmexUrl("https://example.com/offers")).toBe("other");
    expect(classifyAmexUrl("not-a-url")).toBe("other");
  });
});

describe("normalizeAmexExpiry", () => {
  it("normalizes ISO, slash, named month, and relative dates", () => {
    expect(normalizeAmexExpiry("2026-12-31", TODAY)).toBe("2026-12-31");
    expect(normalizeAmexExpiry("12/15/26", TODAY)).toBe("2026-12-15");
    expect(normalizeAmexExpiry("Expires Jan 15, 2027", TODAY)).toBe("2027-01-15");
    expect(normalizeAmexExpiry("14d left", TODAY)).toBe("2026-11-25");
    expect(normalizeAmexExpiry("Expires tomorrow", TODAY)).toBe("2026-11-12");
    expect(normalizeAmexExpiry("invalid", TODAY)).toBeNull();
  });
});

describe("parseAmexOffersPayload", () => {
  it("parses ReadCardAccountOffersList.v1 payloads with enrolled and eligible items", () => {
    const payload = {
      offers: [
        {
          name: "lululemon",
          short_description: "Spend $150 or more, get $30 back",
          expiry_date: "2026-12-31",
          status: "ELIGIBLE",
        },
        {
          name: "Delta Air Lines",
          short_description: "Spend $300 or more, earn $75 back",
          expiry_date: "02/15/2027",
          status: "ENROLLED",
        },
        {
          name: "Expired Merchant",
          short_description: "Spend $50, get $10 back",
          expiry_date: "2026-09-01",
          status: "EXPIRED",
        },
      ],
    };

    expect(parseAmexOffersPayload(payload, TODAY)).toEqual([
      {
        merchant: "lululemon",
        details: "Spend $150 or more, get $30 back",
        valueCents: 3000,
        expiresOn: "2026-12-31",
        added: false,
      },
      {
        merchant: "Delta Air Lines",
        details: "Spend $300 or more, earn $75 back",
        valueCents: 7500,
        expiresOn: "2027-02-15",
        added: true,
      },
    ]);
  });

  it("merges multi-chunk captures and upgrades added status without duplicating", () => {
    const chunk1 = [
      {
        merchant: "lululemon",
        details: "Spend $150 or more, get $30 back",
        valueCents: 3000,
        expiresOn: "2026-12-31",
        added: false,
      },
      {
        merchant: "JetBlue",
        details: "",
        valueCents: null,
        expiresOn: "2027-01-31",
        added: true,
      },
    ];
    const chunk2 = [
      {
        merchant: "lululemon",
        details: "Spend $150 or more, get $30 back",
        valueCents: 3000,
        expiresOn: "2026-12-31",
        added: true,
      },
      {
        merchant: "JetBlue",
        details: "Spend $250 or more, get $50 back",
        valueCents: 5000,
        expiresOn: "2027-01-31",
        added: false,
      },
    ];

    expect(mergeCapturedOffers(chunk1, chunk2)).toEqual([
      {
        merchant: "lululemon",
        details: "Spend $150 or more, get $30 back",
        valueCents: 3000,
        expiresOn: "2026-12-31",
        added: true,
      },
      {
        merchant: "JetBlue",
        details: "Spend $250 or more, get $50 back",
        valueCents: 5000,
        expiresOn: "2027-01-31",
        added: true,
      },
    ]);
  });

  it("produces stable fingerprints that distinguish different cards or changed offer statuses", () => {
    const batch = [
      {
        merchant: "lululemon",
        details: "Spend $150 or more, get $30 back",
        valueCents: 3000,
        expiresOn: "2026-12-31",
        added: false,
      },
    ];
    expect(offerBatchFingerprint(batch, "tok-bbp")).toBe(offerBatchFingerprint(batch, "tok-bbp"));
    expect(offerBatchFingerprint(batch, "tok-bbp")).not.toBe(
      offerBatchFingerprint(batch, "tok-gold"),
    );
    expect(offerBatchFingerprint(batch, "tok-bbp")).not.toBe(
      offerBatchFingerprint([{ ...batch[0]!, added: true }], "tok-bbp"),
    );
  });
});

describe("parseAmexBridgeMessage", () => {
  it("parses intercepted amex_json messages with accountToken", () => {
    const raw = JSON.stringify({
      kind: "amex_json",
      url: "https://functions.americanexpress.com/ReadCardAccountOffersList.v1",
      accountToken: "tok-gold-10002",
      cardHint: "American Express® Gold Card (-10002)",
      pageUrl: "https://global.americanexpress.com/offers/eligible",
      payload: {
        offers: [
          {
            name: "Whole Foods",
            short_description: "Spend $75 or more, get $15 back",
            expiry_date: "2026-12-20",
            status: "ELIGIBLE",
          },
        ],
      },
    });

    expect(parseAmexBridgeMessage(raw, TODAY)).toEqual({
      kind: "offers",
      source: "json",
      accountToken: "tok-gold-10002",
      cardHint: "American Express® Gold Card (-10002)",
      pageUrl: "https://global.americanexpress.com/offers/eligible",
      rawText: "",
      offers: [
        {
          merchant: "Whole Foods",
          details: "Spend $75 or more, get $15 back",
          valueCents: 1500,
          expiresOn: "2026-12-20",
          added: false,
        },
      ],
    });
  });

  it("preserves rawText fallback on amex_dom messages when structured extraction is empty", () => {
    const raw = JSON.stringify({
      kind: "amex_dom",
      offers: [],
      accountToken: "",
      rawText: "Amex Gold\nlululemon\nSpend $150, get $30 back\nExpires 12/31/26",
      cardHint: "Amex Gold",
      pageUrl: "https://global.americanexpress.com/offers/eligible",
    });

    expect(parseAmexBridgeMessage(raw, TODAY)).toEqual({
      kind: "offers",
      source: "dom",
      accountToken: "",
      offers: [],
      rawText: "Amex Gold\nlululemon\nSpend $150, get $30 back\nExpires 12/31/26",
      cardHint: "Amex Gold",
      pageUrl: "https://global.americanexpress.com/offers/eligible",
    });
  });

  it("parses amex_switcher_result messages", () => {
    const raw = JSON.stringify({
      kind: "amex_switcher_result",
      openedInPlace: true,
      pageUrl: "https://global.americanexpress.com/offers/eligible",
    });
    expect(parseAmexBridgeMessage(raw, TODAY)).toEqual({
      kind: "switcher_result",
      openedInPlace: true,
      pageUrl: "https://global.americanexpress.com/offers/eligible",
    });
  });

  it("ignores malformed or unrecognized messages", () => {
    expect(parseAmexBridgeMessage("{not valid json", TODAY)).toBeNull();
    expect(parseAmexBridgeMessage(JSON.stringify({ kind: "other" }), TODAY)).toBeNull();
  });

  it("ships syntactically valid injected WebView bridge scripts", () => {
    expect(() => new Function(AMEX_WEBVIEW_BRIDGE_JS)).not.toThrow();
    expect(() => new Function(AMEX_CAPTURE_SCRIPT)).not.toThrow();
    expect(() => new Function(AMEX_SWITCH_CARD_SCRIPT)).not.toThrow();
  });
});
