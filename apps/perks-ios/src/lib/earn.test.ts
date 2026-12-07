import { describe, expect, it } from "vitest";
import { analyzeWalletSpend, buildCheatSheet, classify, rankCards, recommendCards } from "./earn";

const wallet = [
  {
    id: "amex-gold",
    name: "Amex Gold",
    templateKey: "amex-gold",
    issuer: "Amex",
    closed: false,
  },
  {
    id: "amex-platinum",
    name: "Amex Platinum",
    templateKey: "amex-platinum",
    issuer: "Amex",
    closed: false,
  },
  {
    id: "chase-sapphire-reserve",
    name: "Chase Sapphire Reserve",
    templateKey: "chase-sapphire-reserve",
    issuer: "Chase",
    closed: false,
  },
  {
    id: "chase-freedom-unlimited",
    name: "Chase Freedom Unlimited",
    templateKey: "chase-freedom-unlimited",
    issuer: "Chase",
    closed: false,
  },
];

const valueOf = (program: string) => {
  if (program.includes("Membership") || program.includes("Ultimate")) return 1.5;
  return 1;
};

describe("iOS earn mirror", () => {
  it("builds the 8-tile wallet cheat sheet", () => {
    const sheet = buildCheatSheet(wallet, valueOf);
    expect(sheet).toHaveLength(8);
    expect(sheet[0]).toMatchObject({ category: "dining", shortLabel: "Dining" });
    expect(sheet[0]?.pick?.cardId).toBe("amex-gold");
  });

  it("ranks direct unused credits and offer+earn boosts above base multipliers", () => {
    expect(classify("Uber Eats")).toEqual({ category: "dining" });

    const uber = recommendCards({
      cards: wallet,
      query: "Uber",
      valueOf,
      credits: [
        {
          benefitId: "b1",
          benefitName: "Uber Cash",
          cardId: "amex-platinum",
          cardName: "Amex Platinum",
          remainingCents: 1500,
          daysLeft: 3,
          deadline: "2026-12-31",
        },
      ],
      today: "2026-12-06",
    });
    expect(uber.picks[0]).toMatchObject({ cardId: "amex-platinum", reason: "credit" });

    const starbucks = recommendCards({
      cards: wallet,
      query: "Starbucks",
      valueOf,
      offers: [
        {
          id: "o1",
          cardId: "chase-freedom-unlimited",
          merchant: "Starbucks",
          details: "10% back",
          status: "added",
          expiresOn: "2026-12-31",
          rate: 0.1,
          maxCents: 500,
        },
      ],
      today: "2026-12-06",
    });
    expect(starbucks.picks[0]).toMatchObject({
      cardId: "chase-freedom-unlimited",
      reason: "offer",
      effectiveReturnPct: 14.5,
    });
  });

  it("supports rotating 5% activations and monthly spend gap analysis", () => {
    const rot = rankCards(
      [
        {
          id: "cff",
          name: "Chase Freedom Flex",
          templateKey: "chase-freedom-flex",
          issuer: "Chase",
          closed: false,
        },
        {
          id: "csp",
          name: "Chase Sapphire Preferred",
          templateKey: "chase-sapphire-preferred",
          issuer: "Chase",
          closed: false,
        },
      ],
      { category: "drugstores" },
      valueOf,
      { today: "2026-12-06", activations: { "chase-freedom-flex:2026-Q4": true } },
    );
    expect(rot[0]).toMatchObject({ cardId: "cff", x: 5, returnPct: 7.5 });

    const analysis = analyzeWalletSpend({
      cards: [
        {
          id: "dc",
          name: "Citi Double Cash",
          templateKey: "citi-double-cash",
          issuer: "Citi",
          closed: false,
        },
      ],
      catalogCandidates: [
        { key: "amex-gold", name: "Amex Gold", issuer: "Amex", annualFeeCents: 32500 },
        {
          key: "capital-one-savor",
          name: "Capital One Savor",
          issuer: "Capital One",
          annualFeeCents: 0,
        },
      ],
      spendProfile: {
        dining: 600,
        groceries: 600,
        flights: 100,
        hotels: 100,
        transit: 50,
        gas: 100,
        other: 500,
      },
      valueOf,
    });
    expect(analysis.blendedReturnPct).toBe(2);
    expect(analysis.recommendations[0]?.templateKey).toBe("amex-gold");
  });
});
