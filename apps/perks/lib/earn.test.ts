import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import {
  EARN,
  analyzeWalletSpend,
  buildCheatSheet,
  classify,
  getRotatingQuarterInfo,
  matchLiveOffers,
  matchUnusedCredits,
  rankCards,
  recommendCards,
} from "./earn";
import { defaultCentsPerPoint } from "./points";
import { SPEND_TARGETS, spentThisYear } from "./spend-targets";

const card = (templateKey: string, over: object = {}) => ({
  id: templateKey,
  name: CATALOG.find((t) => t.key === templateKey)?.name ?? templateKey,
  templateKey,
  issuer: CATALOG.find((t) => t.key === templateKey)?.issuer ?? "",
  closed: false,
  ...over,
});
const names = (picks: { cardId: string }[]) => picks.map((p) => p.cardId);

describe("earn data", () => {
  it("covers every card in the catalog", () => {
    for (const t of CATALOG) expect(EARN[t.key], t.key).toBeDefined();
    for (const key of Object.keys(SPEND_TARGETS))
      expect(CATALOG.some((t) => t.key === key)).toBe(true);
  });
});

describe("classify", () => {
  it("maps merchants and category words", () => {
    expect(classify("Starbucks")).toEqual({ category: "dining" });
    expect(classify("Whole Foods")).toEqual({ category: "groceries" });
    expect(classify("Park Hyatt Tokyo")).toEqual({ category: "hotels", chain: "hyatt" });
    expect(classify("Costco")).toEqual({ category: "wholesale", chain: "costco" });
    expect(classify("Lyft")).toEqual({ category: "transit", chain: "lyft" });
    expect(classify("gas")).toEqual({ category: "gas" });
    expect(classify("Dining")).toEqual({ category: "dining" });
    expect(classify("Best Buy")).toEqual({ category: "other" });
  });
});

describe("rankCards", () => {
  const wallet = [
    card("amex-gold"),
    card("chase-sapphire-reserve"),
    card("capital-one-venture-x"),
    card("chase-hyatt"),
    card("amex-business-platinum"),
    card("discover-it"),
    card("amex-platinum", { closed: true }),
  ];
  const value = (p: string) => defaultCentsPerPoint(p);

  it("puts Amex Gold first for dining and groceries", () => {
    const dining = rankCards(wallet, { category: "dining" }, value);
    expect(dining[0]).toMatchObject({ cardId: "amex-gold", x: 4, returnPct: 6 });
    expect(names(dining)).not.toContain("amex-platinum");
  });

  it("prefers the hotel's own card at that chain", () => {
    const hyatt = rankCards(wallet, classify("Hyatt Regency"), value);
    expect(hyatt[0]).toMatchObject({ cardId: "chase-sapphire-reserve", x: 4 });
    expect(hyatt.find((p) => p.cardId === "chase-hyatt")).toMatchObject({ x: 4, returnPct: 6 });
    // Not a Hyatt, so the Hyatt card's 4x does not apply.
    expect(
      rankCards(wallet, classify("Marriott"), value).find((p) => p.cardId === "chase-hyatt")?.x,
    ).toBe(1);
  });

  it("uses Venture X's 2x for everyday spending and keeps portal rates as tips", () => {
    const other = rankCards(wallet, { category: "other" }, value);
    expect(other[0]).toMatchObject({ cardId: "capital-one-venture-x", x: 2, returnPct: 2.9 });
    expect(other[0]?.portal).toMatch(/Capital One Travel/);
    expect(other.find((p) => p.cardId === "discover-it")?.rotating).toBe(true);
  });

  it("values Freedom points as cash unless a Sapphire is open", () => {
    const alone = rankCards([card("chase-freedom-unlimited")], { category: "dining" }, value);
    expect(alone[0]).toMatchObject({ x: 3, currency: "Cash back", returnPct: 3 });
    const pooled = rankCards(
      [card("chase-freedom-unlimited"), card("chase-sapphire-preferred")],
      { category: "drugstores" },
      value,
    );
    expect(pooled[0]).toMatchObject({ cardId: "chase-freedom-unlimited", returnPct: 4.5 });
  });

  it("uses the owner's own point values", () => {
    const cheap = rankCards(wallet, { category: "dining" }, (p) =>
      p.includes("Membership") ? 0.5 : 2,
    );
    expect(cheap[0]?.cardId).toBe("chase-sapphire-reserve");
  });
});

describe("spentThisYear", () => {
  it("only counts this year's total", () => {
    expect(spentThisYear({ spentCents: 500000, periodKey: "2026" }, "2026-11-15")).toBe(500000);
    expect(spentThisYear({ spentCents: 500000, periodKey: "2025" }, "2026-11-15")).toBe(0);
  });
});

describe("wallet-aware recommendations", () => {
  const wallet = [
    card("amex-gold"),
    card("amex-platinum"),
    card("chase-sapphire-reserve"),
    card("capital-one-venture-x"),
    card("chase-freedom-unlimited"),
  ];
  const value = (p: string) => defaultCentsPerPoint(p);

  it("classifies Uber Eats as dining instead of transit", () => {
    expect(classify("Uber Eats")).toEqual({ category: "dining" });
    expect(classify("Uber")).toEqual({ category: "transit" });
    expect(classify("Dunkin")).toEqual({ category: "dining" });
  });

  it("builds a cheat sheet of everyday categories", () => {
    const sheet = buildCheatSheet(wallet, value);
    expect(sheet.length).toBe(8);
    expect(sheet.find((s) => s.category === "dining")?.pick?.cardId).toBe("amex-gold");
    expect(sheet.find((s) => s.category === "flights")?.pick?.cardId).toBe("amex-platinum");
    expect(sheet.find((s) => s.category === "other")?.pick?.cardId).toBe("capital-one-venture-x");
  });

  it("matches unused credits accurately for merchants without false positives", () => {
    const credits = [
      {
        benefitId: "b1",
        benefitName: "Uber Cash",
        cardId: "amex-platinum",
        cardName: "Amex Platinum",
        remainingCents: 1500,
        daysLeft: 5,
        deadline: "2026-12-31",
      },
      {
        benefitId: "b2",
        benefitName: "Dunkin' credit",
        cardId: "amex-gold",
        cardName: "Amex Gold",
        remainingCents: 700,
        daysLeft: 10,
        deadline: "2026-12-31",
      },
      {
        benefitId: "b3",
        benefitName: "Resy dining credit",
        cardId: "amex-platinum",
        cardName: "Amex Platinum",
        remainingCents: 10000,
        daysLeft: 25,
        deadline: "2026-12-31",
      },
    ];

    // Starbucks should NOT match Dunkin' or Resy credits.
    expect(matchUnusedCredits("Starbucks", classify("Starbucks"), credits)).toEqual([]);

    // Uber Eats matches Uber Cash as an exact hit (100% back).
    const uberHits = matchUnusedCredits("Uber Eats", classify("Uber Eats"), credits);
    expect(uberHits).toHaveLength(1);
    expect(uberHits[0]).toMatchObject({ benefitId: "b1", exact: true });

    // Browsing "Dining" surfaces all dining-related credits as helpful reminders.
    const diningHits = matchUnusedCredits("Dining", classify("Dining"), credits);
    expect(diningHits.map((c) => c.benefitId)).toEqual(["b2", "b3"]);
    expect(diningHits.every((c) => !c.exact)).toBe(true);
  });

  it("matches live offers and ignores expired or category-word queries", () => {
    const offers = [
      {
        id: "o1",
        cardId: "chase-freedom-unlimited",
        merchant: "Starbucks",
        details: "10% back up to $5",
        status: "added",
        expiresOn: "2026-12-31",
        rate: 0.1,
        maxCents: 500,
      },
      {
        id: "o2",
        cardId: "amex-gold",
        merchant: "Starbucks",
        details: "5% back",
        status: "available",
        expiresOn: "2026-11-01",
        rate: 0.05,
        maxCents: 500,
      },
    ];
    expect(matchLiveOffers("Dining", offers, "2026-12-06")).toEqual([]);
    const hits = matchLiveOffers("Starbucks", offers, "2026-12-06");
    expect(hits.map((o) => o.id)).toEqual(["o1"]);
  });

  it("ranks direct unused credit first, boosts offer+earn, and supports SUB priority", () => {
    const credits = [
      {
        benefitId: "b-uber",
        benefitName: "Uber Cash",
        cardId: "amex-platinum",
        cardName: "Amex Platinum",
        remainingCents: 1500,
        daysLeft: 4,
        deadline: "2026-12-31",
      },
    ];
    const offers = [
      {
        id: "o-sbux",
        cardId: "chase-freedom-unlimited",
        merchant: "Starbucks",
        details: "10% back up to $5",
        status: "added",
        expiresOn: "2026-12-31",
        rate: 0.1,
        maxCents: 500,
      },
    ];
    const activeBonuses = [
      {
        cardId: "capital-one-venture-x",
        cardName: "Capital One Venture X",
        leftCents: 250000,
        targetCents: 400000,
        spentCents: 150000,
        daysLeft: 30,
        bonusText: "75,000 miles",
      },
    ];

    // 1. Direct unused credit wins at Uber (100% back).
    const uberRec = recommendCards({
      cards: wallet,
      query: "Uber",
      valueOf: value,
      credits,
      offers,
      activeBonuses,
      today: "2026-12-06",
    });
    expect(uberRec.picks[0]).toMatchObject({ cardId: "amex-platinum", reason: "credit" });

    // 2. Offer + earn boosts Freedom Unlimited (4.5% + 10% = 14.5%) over Amex Gold (6%).
    const sbuxRec = recommendCards({
      cards: wallet,
      query: "Starbucks",
      valueOf: value,
      credits,
      offers,
      activeBonuses,
      today: "2026-12-06",
    });
    expect(sbuxRec.picks[0]).toMatchObject({
      cardId: "chase-freedom-unlimited",
      reason: "offer",
      offerBoostPct: 10,
      effectiveReturnPct: 14.5,
    });

    // 3. Prioritizing sign-up bonus elevates Venture X to #1 for dining.
    const subRec = recommendCards({
      cards: wallet,
      query: "Dining",
      valueOf: value,
      credits,
      offers,
      activeBonuses,
      today: "2026-12-06",
      prioritizeBonus: true,
    });
    expect(subRec.picks[0]).toMatchObject({
      cardId: "capital-one-venture-x",
      reason: "bonus",
    });
  });

  it("boosts activated 5% rotating quarterly categories into #1", () => {
    const rotWallet = [
      card("chase-freedom-flex"),
      card("chase-sapphire-preferred"),
      card("amex-gold"),
    ];
    const q4Info = getRotatingQuarterInfo("chase-freedom-flex", "2026-12-06");
    expect(q4Info).toMatchObject({
      quarterKey: "2026-Q4",
      activationKey: "chase-freedom-flex:2026-Q4",
    });

    const inactive = rankCards(rotWallet, { category: "drugstores" }, value, {
      today: "2026-12-06",
      activations: {},
    });
    expect(inactive[0]).toMatchObject({ cardId: "chase-freedom-flex", x: 3, returnPct: 4.5 });

    const active = rankCards(rotWallet, { category: "drugstores" }, value, {
      today: "2026-12-06",
      activations: { "chase-freedom-flex:2026-Q4": true },
    });
    expect(active[0]).toMatchObject({ cardId: "chase-freedom-flex", x: 5, returnPct: 7.5 });
  });

  it("computes annual wallet spend return and top missing catalog recommendations", () => {
    const simpleWallet = [card("citi-double-cash")];
    const analysis = analyzeWalletSpend({
      cards: simpleWallet,
      catalogCandidates: CATALOG.map((c) => ({
        key: c.key,
        name: c.name,
        issuer: c.issuer,
        annualFeeCents: Math.round(c.annualFee * 100),
      })),
      spendProfile: {
        dining: 800,
        groceries: 800,
        flights: 100,
        hotels: 100,
        transit: 50,
        gas: 100,
        other: 500,
      },
      valueOf: value,
    });

    // $2,450/mo = $29,400/yr at flat 2% = $588/yr
    expect(analysis.annualSpendCents).toBe(2940000);
    expect(analysis.annualRewardsCents).toBe(58800);
    expect(analysis.blendedReturnPct).toBe(2);
    expect(analysis.recommendations.length).toBeGreaterThan(0);
    // High dining + grocery spend should recommend Amex Gold or Citi Strata Premier near the top!
    expect(analysis.recommendations[0]!.netAnnualGainCents).toBeGreaterThan(0);
    expect(analysis.recommendations[0]!.improvedCategories).toContain("Dining");
  });
});
