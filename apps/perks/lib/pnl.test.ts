import { describe, expect, it } from "vitest";
import { buildPortfolioPnl, buildRenewalScorecard, estimateBonusValueCents } from "./pnl";
import { defaultCentsPerPoint } from "./points";

describe("estimateBonusValueCents", () => {
  it("parses cash bonuses and points/miles text accurately", () => {
    expect(estimateBonusValueCents("$500 cash back", null)).toBe(50000);
    expect(estimateBonusValueCents("100,000 points", "amex-platinum", defaultCentsPerPoint)).toBe(
      150000,
    );
    expect(
      estimateBonusValueCents("75k miles", "capital-one-venture-x", defaultCentsPerPoint),
    ).toBe(108750);
    expect(estimateBonusValueCents("", "amex-gold")).toBe(0);
  });
});

describe("buildPortfolioPnl", () => {
  it("combines credits, used offers, used certs, bonuses, and retention minus annual fees", () => {
    const pnl = buildPortfolioPnl({
      today: "2026-12-06",
      creditsCents: 120000,
      annualFeesCents: 100000,
      cards: [
        {
          id: "c1",
          templateKey: "chase-sapphire-reserve",
          bonusText: "60,000 points",
          bonusReceivedOn: "2026-04-10",
        },
        {
          id: "c2",
          templateKey: "amex-gold",
          bonusText: "90,000 points",
          bonusReceivedOn: "2025-05-01", // prior year -> excluded
        },
      ],
      offers: [
        {
          cardId: "c1",
          details: "Spend $50, earn $15 back",
          valueCents: 1500,
          status: "used",
          expiresOn: "2026-08-31",
        },
        {
          cardId: "c1",
          details: "Spend $100, earn $20 back",
          valueCents: 2000,
          status: "added",
          expiresOn: "2026-12-31",
        },
      ],
      certificates: [
        { cardId: "c1", valueCents: 35000, usedOn: "2026-07-04" },
        { cardId: "c1", valueCents: 25000, usedOn: null },
      ],
      retentionOffers: [
        {
          id: "r1",
          cardId: "c1",
          receivedOn: "2026-09-01",
          valueCents: 20000,
          description: "$200 statement credit",
        },
      ],
      valueOf: defaultCentsPerPoint,
    });

    expect(pnl).toMatchObject({
      year: "2026",
      creditsCents: 120000,
      offersCents: 1500,
      certificatesCents: 35000,
      bonusesCents: 90000,
      retentionCents: 20000,
      totalValueCents: 266500,
      annualFeesCents: 100000,
      netProfitCents: 166500,
      roiPct: 167,
    });
  });
});

describe("buildRenewalScorecard", () => {
  it("classifies keep, retention, and downgrade verdicts with renewal window detection", () => {
    const keep = buildRenewalScorecard({
      card: {
        id: "csr",
        templateKey: "chase-sapphire-reserve",
        issuer: "Chase",
        annualFeeCents: 55000,
        closed: false,
      },
      today: "2026-12-06",
      capturedCents: 40000,
      worthCents: 50000,
      nextFeeOn: "2027-01-10",
      offers: [],
      certificates: [],
      retentionOffers: [
        {
          id: "r1",
          cardId: "csr",
          receivedOn: "2026-06-01",
          valueCents: 15000,
          description: "$150 credit",
        },
      ],
    });
    expect(keep).toMatchObject({
      verdict: "keep",
      inRenewalWindow: true,
      daysUntilFee: 35,
      netCents: 10000,
    });
    expect(keep?.downgradeOptions[0]).toContain("Freedom");

    const retention = buildRenewalScorecard({
      card: {
        id: "gold",
        templateKey: "amex-gold",
        issuer: "Amex",
        annualFeeCents: 32500,
        closed: false,
      },
      today: "2026-12-06",
      capturedCents: 24000,
      worthCents: 24000,
      nextFeeOn: "2027-06-01",
      offers: [],
      certificates: [],
      retentionOffers: [],
    });
    expect(retention).toMatchObject({
      verdict: "retention",
      inRenewalWindow: false,
      netCents: -8500,
    });

    const downgrade = buildRenewalScorecard({
      card: {
        id: "plat",
        templateKey: "amex-platinum",
        issuer: "Amex",
        annualFeeCents: 69500,
        closed: false,
      },
      today: "2026-12-06",
      capturedCents: 20000,
      worthCents: 20000,
      nextFeeOn: "2027-01-01",
      offers: [],
      certificates: [],
      retentionOffers: [],
    });
    expect(downgrade).toMatchObject({
      verdict: "downgrade",
      inRenewalWindow: true,
      netCents: -49500,
    });
  });
});
