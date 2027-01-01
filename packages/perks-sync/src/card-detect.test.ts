import { describe, expect, it } from "vitest";
import { cardMatchesIssuer, detectCardFromOffersText, matchCardForIssuer } from "./card-detect";
import { detectIssuerFromUrl } from "./issuer-sync";

const SAMPLE_CARDS = [
  { id: "bbp", name: "Amex Blue Business Plus", issuer: "American Express", closed: false },
  { id: "ed", name: "Amex Everyday", issuer: "American Express", closed: false },
  { id: "prg", name: "Amex PRG", issuer: "American Express", closed: false },
  { id: "vx", name: "Capital One Venture X", issuer: "Capital One", closed: false },
  { id: "csr", name: "Chase Sapphire Reserve", issuer: "Chase", closed: false },
  { id: "hyatt", name: "Chase World of Hyatt", issuer: "Chase", closed: false },
  { id: "hyatt-biz", name: "Chase World of Hyatt Business", issuer: "Chase", closed: false },
  { id: "old-amex", name: "Amex Gold", issuer: "American Express", closed: true },
];

describe("detectIssuerFromUrl", () => {
  it("recognizes Amex, Chase, and Capital One hosts", () => {
    expect(detectIssuerFromUrl("https://global.americanexpress.com/offers/eligible")).toBe("amex");
    expect(
      detectIssuerFromUrl(
        "https://secure.chase.com/web/auth/dashboard#/dashboard/merchantOffers/offer-hub",
      ),
    ).toBe("chase");
    expect(detectIssuerFromUrl("https://capitaloneoffers.com/")).toBe("capital-one");
    expect(detectIssuerFromUrl("https://myaccounts.capitalone.com/accountSummary")).toBe(
      "capital-one",
    );
    expect(detectIssuerFromUrl("https://kch-six.vercel.app/dashboard/offers")).toBeNull();
  });
});

describe("cardMatchesIssuer", () => {
  it("matches issuer names cleanly", () => {
    expect(cardMatchesIssuer("American Express", "amex")).toBe(true);
    expect(cardMatchesIssuer("Amex", "amex")).toBe(true);
    expect(cardMatchesIssuer("Chase", "chase")).toBe(true);
    expect(cardMatchesIssuer("Capital One", "capital-one")).toBe(true);
    expect(cardMatchesIssuer("Chase", "amex")).toBe(false);
  });
});

describe("matchCardForIssuer", () => {
  it("prefers a remembered accountToken mapping over heuristics", () => {
    const res = matchCardForIssuer({
      issuer: "chase",
      cards: SAMPLE_CARDS,
      accountToken: "acct_hyatt_biz_999",
      cardHint: "Chase World of Hyatt",
      rememberedTokenMap: { acct_hyatt_biz_999: "hyatt-biz" },
    });
    expect(res).toEqual({
      cardId: "hyatt-biz",
      confident: true,
      confidence: "remembered",
      reason: "Remembered from previous card selection",
    });
  });

  it("ignores remembered token pointing to a closed or missing card", () => {
    const res = matchCardForIssuer({
      issuer: "amex",
      cards: SAMPLE_CARDS,
      accountToken: "tok_old",
      cardHint: "American Express Blue Business Plus (-10004)",
      rememberedTokenMap: { tok_old: "old-amex" },
    });
    expect(res.cardId).toBe("bbp");
    expect(res.confident).toBe(true);
    expect(res.confidence).toBe("high");
  });

  it("distinguishes World of Hyatt vs World of Hyatt Business from active cardHint", () => {
    const biz = matchCardForIssuer({
      issuer: "chase",
      cards: SAMPLE_CARDS,
      cardHint: "World of Hyatt Business Credit Card (-4321)",
    });
    expect(biz.cardId).toBe("hyatt-biz");
    expect(biz.confident).toBe(true);

    const personal = matchCardForIssuer({
      issuer: "chase",
      cards: SAMPLE_CARDS,
      cardHint: "World of Hyatt Credit Card (-1234)",
    });
    expect(personal.cardId).toBe("hyatt");
    expect(personal.confident).toBe(true);
  });

  it("confidently selects the sole open card for an issuer (e.g. Venture X)", () => {
    const res = matchCardForIssuer({
      issuer: "capital-one",
      cards: SAMPLE_CARDS,
      cardHint: "",
    });
    expect(res.cardId).toBe("vx");
    expect(res.confident).toBe(true);
    expect(res.confidence).toBe("high");
  });

  it("marks raw-text-only matches as low confidence so auto-sync waits for user confirmation", () => {
    const res = matchCardForIssuer({
      issuer: "chase",
      cards: SAMPLE_CARDS,
      cardHint: "",
      rawText: "Welcome back\nChase Sapphire Reserve (...5555)\nOffers",
    });
    expect(res.cardId).toBe("csr");
    expect(res.confident).toBe(false);
    expect(res.confidence).toBe("low");
  });

  it("returns none when ambiguous across multiple cards of the issuer", () => {
    const res = matchCardForIssuer({
      issuer: "amex",
      cards: SAMPLE_CARDS,
      cardHint: "",
      rawText: "Amex Offers\nLululemon\nSpend $100, get $20 back",
    });
    expect(res.cardId).toBeNull();
    expect(res.confident).toBe(false);
    expect(res.confidence).toBe("none");
  });

  it("detectCardFromOffersText still works directly", () => {
    expect(detectCardFromOffersText("Capital One Venture X (...8811)", SAMPLE_CARDS)).toBe("vx");
  });
});
