import { describe, expect, it } from "vitest";
import { buildCheatSheet, classify, recommendCards } from "./earn";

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
});
