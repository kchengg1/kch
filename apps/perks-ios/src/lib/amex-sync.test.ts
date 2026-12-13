import { describe, expect, it } from "vitest";
import {
  AMEX_CAPTURE_SCRIPT,
  AMEX_SWITCH_CARD_SCRIPT,
  AMEX_WEBVIEW_BRIDGE_JS,
  classifyAmexUrl,
  classifyIssuerUrl,
  extractPointsBalancesFromJson,
  extractPointsBalancesFromText,
  mergeCapturedOffers,
  mergeDetectedPoints,
  normalizeAmexExpiry,
  offerBatchFingerprint,
  parseAmexBridgeMessage,
  parseAmexOffersPayload,
  parseIssuerOffersFromRawText,
  shortPointsProgramLabel,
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
      points: [],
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

  it("preserves rawText fallback on amex_dom messages and extracts Chase/Amex offers from page text", () => {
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
      offers: [
        {
          merchant: "lululemon",
          details: "Spend $150, get $30 back",
          valueCents: 3000,
          expiresOn: "2026-12-31",
          added: false,
        },
      ],
      points: [],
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

describe("Chase offers & points balance extraction", () => {
  it("classifies Chase hash routes accurately", () => {
    expect(
      classifyIssuerUrl(
        "https://secure.chase.com/web/auth/dashboard#/dashboard/merchantOffers/offer-hub",
        "chase",
      ),
    ).toBe("offers");
    expect(
      classifyIssuerUrl("https://secure.chase.com/web/auth/logon/logon/chaseOnline", "chase"),
    ).toBe("login");
    expect(
      classifyIssuerUrl("https://secure.chase.com/web/auth/dashboard#/dashboard/overview", "chase"),
    ).toBe("dashboard");
  });

  it("parses Chase merchantOffers JSON with percentBack and ACTIVATED status", () => {
    const payload = {
      merchantOffers: [
        {
          merchantDisplayName: "Shake Shack",
          percentBack: 10,
          offerEndDate: "2026-12-31",
          offerStatus: "ACTIVATED",
        },
      ],
    };
    expect(parseAmexOffersPayload(payload, TODAY)).toEqual([
      {
        merchant: "Shake Shack",
        details: "10% cash back",
        valueCents: null,
        expiresOn: "2026-12-31",
        added: true,
      },
    ]);
  });

  it("extracts Amex MR and Chase UR points balances from JSON while ignoring offer objects and USD", () => {
    expect(
      extractPointsBalancesFromJson(
        {
          rewardsSummary: {
            programName: "Membership Rewards",
            available_points: 270520,
          },
          statementBalance: {
            currency: "USD",
            available_points: 1200,
          },
          offers: [
            {
              merchant_name: "Delta",
              short_description: "Spend $300, earn 5,000 points",
              total_points: 5000,
            },
          ],
        },
        "amex",
      ),
    ).toEqual([
      {
        program: "American Express Membership Rewards",
        balance: 270520,
        source: "json",
      },
    ]);

    expect(
      extractPointsBalancesFromJson(
        {
          ultimateRewards: {
            availablePoints: "145,200",
          },
        },
        "chase",
      ),
    ).toEqual([
      {
        program: "Chase Ultimate Rewards",
        balance: 145200,
        source: "json",
      },
    ]);
  });

  it("extracts points from visible page text while rejecting promotional offer copy", () => {
    expect(
      extractPointsBalancesFromText(
        "Welcome back\nMembership Rewards® Points\n270,520\nSpend $500, earn 2,500 Membership Rewards points",
        "amex",
      ),
    ).toEqual([
      {
        program: "American Express Membership Rewards",
        balance: 270520,
        source: "dom",
      },
    ]);

    expect(
      extractPointsBalancesFromText(
        "Spend $4,000 and earn 60,000 Ultimate Rewards points bonus!",
        "chase",
      ),
    ).toEqual([]);

    expect(
      extractPointsBalancesFromText("Ultimate Rewards®\n145,200\nAvailable points", "chase"),
    ).toEqual([
      {
        program: "Chase Ultimate Rewards",
        balance: 145200,
        source: "dom",
      },
    ]);

    expect(shortPointsProgramLabel("American Express Membership Rewards")).toBe("Amex MR");
    expect(shortPointsProgramLabel("Chase Ultimate Rewards")).toBe("Chase UR");
  });

  it("merges detected points preferring JSON over DOM", () => {
    expect(
      mergeDetectedPoints(
        [{ program: "Chase Ultimate Rewards", balance: 140000, source: "dom" }],
        [{ program: "Chase Ultimate Rewards", balance: 145200, source: "json" }],
      ),
    ).toEqual([{ program: "Chase Ultimate Rewards", balance: 145200, source: "json" }]);
  });

  it("decodes HTML entities and filters out Amex cross-sell ads without deals or expiry", () => {
    const payload = {
      offers: [
        {
          name: "American Express&#174; Savings",
          short_description:
            "Help meet your savings goals faster with an American Express&#174; High Yield Savings Account.",
          status: "ELIGIBLE",
        },
        {
          name: "Travel More Confidently",
          short_description:
            "Help protect your trip. With American Express&#174; Travel Insurance.",
          status: "ELIGIBLE",
        },
        {
          name: "Nordstrom &amp; Nordstrom Rack",
          short_description: "Spend $100 or more, earn $20 back",
          expiry_date: "2026-12-31",
          status: "ELIGIBLE",
        },
      ],
    };
    expect(parseAmexOffersPayload(payload, TODAY)).toEqual([
      {
        merchant: "Nordstrom & Nordstrom Rack",
        details: "Spend $100 or more, earn $20 back",
        valueCents: 2000,
        expiresOn: "2026-12-31",
        added: false,
      },
    ]);
  });

  it("extracts all visible Chase Sapphire Reserve offers from mobile page text and ignores intro copy", () => {
    const rawText = `Sapphire Reserve offers
Get cash back with these VIP-level offers.
New
MYTHERESA
$100 cash back
Expiring soon
Exclusive
Hyatt: Miraval & Alila
$250 cash back
Expiring soon
Added
Starbucks
10% cash back
14d left`;

    expect(parseIssuerOffersFromRawText(rawText, TODAY)).toEqual([
      {
        merchant: "MYTHERESA",
        details: "$100 cash back",
        valueCents: 10000,
        expiresOn: null,
        added: false,
      },
      {
        merchant: "Hyatt: Miraval & Alila",
        details: "$250 cash back",
        valueCents: 25000,
        expiresOn: null,
        added: false,
      },
      {
        merchant: "Starbucks",
        details: "10% cash back",
        valueCents: null,
        expiresOn: "2026-11-25",
        added: true,
      },
    ]);
  });

  it("parses nested Chase customerOffers JSON and Capital One offers + Venture Miles", () => {
    const nestedChase = {
      offerCategories: [
        {
          offers: [
            {
              merchantDetails: { merchantName: "Hyatt: Miraval & Alila" },
              offerDetails: {
                offerText: "$250 cash back",
                expirationDate: "2026-12-31",
                offerStatus: "AVAILABLE",
              },
            },
          ],
        },
      ],
    };
    expect(parseAmexOffersPayload(nestedChase, TODAY)).toEqual([
      {
        merchant: "Hyatt: Miraval & Alila",
        details: "$250 cash back",
        valueCents: 25000,
        expiresOn: "2026-12-31",
        added: false,
      },
    ]);

    expect(classifyIssuerUrl("https://capitaloneoffers.com/", "capital-one")).toBe("offers");
    expect(
      classifyIssuerUrl("https://myaccounts.capitalone.com/accountSummary", "capital-one"),
    ).toBe("dashboard");
    expect(
      extractPointsBalancesFromJson({ rewards: { availableMiles: 128400 } }, "capital-one"),
    ).toEqual([
      {
        program: "Capital One Venture Rewards",
        balance: 128400,
        source: "json",
      },
    ]);
    expect(
      extractPointsBalancesFromText(
        "Venture X\nVenture Miles\n128,400\nEarn 75,000 bonus miles after you spend $4,000",
        "capital-one",
      ),
    ).toEqual([
      {
        program: "Capital One Venture Rewards",
        balance: 128400,
        source: "dom",
      },
    ]);
    expect(parseIssuerOffersFromRawText("Nike\n5X miles\nAdidas\nUp to 8% back", TODAY)).toEqual([
      {
        merchant: "Nike",
        details: "5X miles",
        valueCents: null,
        expiresOn: null,
        added: false,
      },
      {
        merchant: "Adidas",
        details: "Up to 8% back",
        valueCents: null,
        expiresOn: null,
        added: false,
      },
    ]);
  });

  it("parses points_json bridge messages", () => {
    const raw = JSON.stringify({
      kind: "points_json",
      pageUrl: "https://secure.chase.com/web/auth/dashboard",
      payload: { ultimateRewardsPoints: 145200 },
    });
    expect(parseAmexBridgeMessage(raw, TODAY, "chase")).toEqual({
      kind: "points",
      source: "json",
      pageUrl: "https://secure.chase.com/web/auth/dashboard",
      points: [{ program: "Chase Ultimate Rewards", balance: 145200, source: "json" }],
    });
  });
});
