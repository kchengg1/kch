import { describe, expect, it } from "vitest";
import {
  buildMonthlyRecap,
  computeMonthlyStreak,
  currentHourIn,
  dayOneResetCredits,
  daysSinceLastActive,
  isInQuietHours,
  isMonthlyRecapWindow,
  isWinbackEligible,
  lastCallItems,
  previousMonthKey,
  rotatingActivationAlert,
  type EngagementUsageRow,
} from "./engagement";
import { buildStatuses, type BenefitRow, type CardRow } from "./summary";

const amexGold: CardRow = {
  id: "gold",
  name: "Amex Gold",
  issuer: "American Express",
  templateKey: "amex-gold",
  annualFeeCents: 32500,
  openedOn: "2024-06-15",
  closed: false,
};

const csr: CardRow = {
  id: "csr",
  name: "Chase Sapphire Reserve",
  issuer: "Chase",
  templateKey: "chase-sapphire-reserve",
  annualFeeCents: 79500,
  openedOn: "2025-03-01",
  closed: false,
};

const freedomFlex: CardRow = {
  id: "cff",
  name: "Chase Freedom Flex",
  issuer: "Chase",
  templateKey: "chase-freedom-flex",
  annualFeeCents: 0,
  openedOn: "2024-01-10",
  closed: false,
};

const discoverIt: CardRow = {
  id: "disc",
  name: "Discover it",
  issuer: "Discover",
  templateKey: "discover-it",
  annualFeeCents: 0,
  openedOn: "2023-05-01",
  closed: false,
};

const benefit = (over: Partial<BenefitRow>): BenefitRow => ({
  id: "b1",
  cardId: "gold",
  name: "Uber Cash",
  cadence: "monthly",
  amountCents: 1000,
  notes: "",
  enrollRequired: false,
  enrolled: false,
  tracked: true,
  endsOn: null,
  sortOrder: 0,
  ...over,
});

describe("computeMonthlyStreak", () => {
  const uber = benefit({ id: "uber", cardId: "gold", name: "Uber Cash", amountCents: 1000 });
  const dining = benefit({
    id: "dining",
    cardId: "gold",
    name: "Dining Credit",
    amountCents: 1000,
  });
  const untracked = benefit({
    id: "dunkin",
    cardId: "gold",
    name: "Dunkin'",
    amountCents: 700,
    tracked: false,
  });

  it("counts consecutive past months plus current month when complete", () => {
    const usage: EngagementUsageRow[] = [
      // Aug 2026: complete
      { benefitId: "uber", periodKey: "2026-08", usedCents: 1000 },
      { benefitId: "dining", periodKey: "2026-08", usedCents: 1000 },
      // Sep 2026: complete (one skipped, one used)
      { benefitId: "uber", periodKey: "2026-09", usedCents: 1000 },
      { benefitId: "dining", periodKey: "2026-09", usedCents: 0, skipped: true },
      // Oct 2026: complete
      { benefitId: "uber", periodKey: "2026-10", usedCents: 1000 },
      { benefitId: "dining", periodKey: "2026-10", usedCents: 1000 },
      // Nov 2026 (current): 1 of 2 done
      { benefitId: "uber", periodKey: "2026-11", usedCents: 1000 },
    ];

    const midMonth = computeMonthlyStreak(
      [amexGold],
      [uber, dining, untracked],
      usage,
      "2026-11-15",
    );
    expect(midMonth.currentMonthlyStreak).toBe(3);
    expect(midMonth.bestMonthlyStreak).toBe(3);
    expect(midMonth.thisMonthCapturedCount).toBe(1);
    expect(midMonth.thisMonthTotalCount).toBe(2);
    expect(midMonth.thisMonthComplete).toBe(false);
    expect(midMonth.inCloseoutWindow).toBe(false);
    expect(midMonth.closeoutDaysLeft).toBe(15);
    expect(midMonth.closeoutRemainingCents).toBe(1000);
    expect(midMonth.closeoutCredits).toHaveLength(1);
    expect(midMonth.closeoutCredits[0]).toMatchObject({
      benefitId: "dining",
      periodKey: "2026-11",
      remainingCents: 1000,
      amountCents: 1000,
    });

    // Once dining is skipped in Nov, current month completes and streak increments to 4.
    const completed = computeMonthlyStreak(
      [amexGold],
      [uber, dining, untracked],
      [...usage, { benefitId: "dining", periodKey: "2026-11", usedCents: 0, skipped: true }],
      "2026-11-28",
    );
    expect(completed.currentMonthlyStreak).toBe(4);
    expect(completed.bestMonthlyStreak).toBe(4);
    expect(completed.thisMonthComplete).toBe(true);
    expect(completed.inCloseoutWindow).toBe(true);
    expect(completed.closeoutDaysLeft).toBe(2);
    expect(completed.closeoutRemainingCents).toBe(0);
    expect(completed.closeoutCredits).toEqual([]);
  });

  it("tracks bestMonthlyStreak separately when a gap broke an older run", () => {
    const usage: EngagementUsageRow[] = [
      // Jan, Feb, Mar 2026: 3-month streak
      { benefitId: "uber", periodKey: "2026-01", usedCents: 1000 },
      { benefitId: "uber", periodKey: "2026-02", usedCents: 1000 },
      { benefitId: "uber", periodKey: "2026-03", usedCents: 1000 },
      // Apr 2026: missed (partial only, not skipped)
      { benefitId: "uber", periodKey: "2026-04", usedCents: 400 },
      // May 2026: complete
      { benefitId: "uber", periodKey: "2026-05", usedCents: 1000 },
    ];

    const res = computeMonthlyStreak([amexGold], [uber], usage, "2026-06-10");
    expect(res.currentMonthlyStreak).toBe(1);
    expect(res.bestMonthlyStreak).toBe(3);
  });

  it("activates closeout window during the last 5 calendar days of the month", () => {
    // November has 30 days -> last 5 days are Nov 26, 27, 28, 29, 30
    expect(computeMonthlyStreak([amexGold], [uber], [], "2026-11-25").inCloseoutWindow).toBe(false);
    expect(computeMonthlyStreak([amexGold], [uber], [], "2026-11-26").inCloseoutWindow).toBe(true);
    expect(computeMonthlyStreak([amexGold], [uber], [], "2026-11-30")).toMatchObject({
      inCloseoutWindow: true,
      closeoutDaysLeft: 0,
    });
    // February (non-leap 2026, 28 days) -> last 5 days are Feb 24–28
    expect(computeMonthlyStreak([amexGold], [uber], [], "2026-02-23").inCloseoutWindow).toBe(false);
    expect(computeMonthlyStreak([amexGold], [uber], [], "2026-02-24").inCloseoutWindow).toBe(true);
  });

  it("does not penalize past months for a card opened in the current month", () => {
    const newCard: CardRow = { ...csr, openedOn: "2026-11-05" };
    const lyft = benefit({ id: "lyft", cardId: "csr", name: "Lyft", amountCents: 1000 });
    const usage: EngagementUsageRow[] = [
      { benefitId: "uber", periodKey: "2026-10", usedCents: 1000 },
    ];
    const res = computeMonthlyStreak([amexGold, newCard], [uber, lyft], usage, "2026-11-10");
    expect(res.currentMonthlyStreak).toBe(1);
    expect(res.thisMonthTotalCount).toBe(2);
  });

  it("handles zero tracked monthly credits gracefully", () => {
    const annual = benefit({ id: "a", cadence: "annual", amountCents: 30000 });
    const res = computeMonthlyStreak([amexGold], [annual], [], "2026-11-29");
    expect(res).toMatchObject({
      currentMonthlyStreak: 0,
      bestMonthlyStreak: 0,
      thisMonthCapturedCount: 0,
      thisMonthTotalCount: 0,
      thisMonthComplete: false,
      inCloseoutWindow: true,
      closeoutRemainingCents: 0,
      closeoutCredits: [],
    });
  });

  it("does not count logged 0-cent non-skipped usage as settled for dollar credits", () => {
    const usage: EngagementUsageRow[] = [
      { benefitId: "uber", periodKey: "2026-11", usedCents: 0, skipped: false },
    ];
    const res = computeMonthlyStreak([amexGold], [uber], usage, "2026-11-28");
    expect(res.thisMonthCapturedCount).toBe(0);
    expect(res.closeoutCredits).toHaveLength(1);
    expect(res.closeoutRemainingCents).toBe(1000);
  });
});

describe("buildMonthlyRecap", () => {
  const uber = benefit({ id: "uber", cardId: "gold", name: "Uber Cash", amountCents: 1000 });
  const dining = benefit({
    id: "dining",
    cardId: "gold",
    name: "Dining Credit",
    amountCents: 1000,
  });
  const lyft = benefit({ id: "lyft", cardId: "csr", name: "Lyft Credit", amountCents: 1000 });
  const qCredit = benefit({
    id: "q4",
    cardId: "csr",
    name: "Quarterly Credit",
    cadence: "quarterly",
    amountCents: 5000,
  });

  it("builds prior-month summary with capture %, top card, and group rank", () => {
    const recap = buildMonthlyRecap({
      cards: [amexGold, csr],
      benefits: [uber, dining, lyft, qCredit],
      usage: [
        { benefitId: "uber", periodKey: "2026-10", usedCents: 1000 },
        { benefitId: "dining", periodKey: "2026-10", usedCents: 600 },
        // Skipped credit does not inflate capturedCents or creditsUsedCount
        { benefitId: "lyft", periodKey: "2026-10", usedCents: 0, skipped: true },
      ],
      today: "2026-11-03",
      groupRank: 2,
      groupSize: 5,
    });

    expect(recap).toEqual({
      monthKey: "2026-10",
      monthLabel: "October 2026",
      capturedCents: 1600,
      availableCents: 3000,
      capturePct: 53,
      creditsUsedCount: 2,
      groupRank: 2,
      groupSize: 5,
      topCardName: "Amex Gold",
      topCardCents: 1600,
    });
  });

  it("rolls year boundaries cleanly and includes Q4/H2/Annual credits ending in December", () => {
    const annual = benefit({
      id: "ann",
      cardId: "csr",
      name: "Annual Credit",
      cadence: "annual",
      amountCents: 20000,
    });
    const recap = buildMonthlyRecap({
      cards: [amexGold, csr],
      benefits: [uber, qCredit, annual],
      usage: [
        { benefitId: "uber", periodKey: "2026-12", usedCents: 1000 },
        { benefitId: "q4", periodKey: "2026-Q4", usedCents: 5000 },
        { benefitId: "ann", periodKey: "2026", usedCents: 20000 },
      ],
      today: "2027-01-02",
    });

    expect(recap).toMatchObject({
      monthKey: "2026-12",
      monthLabel: "December 2026",
      capturedCents: 26000,
      availableCents: 26000,
      capturePct: 100,
      creditsUsedCount: 3,
      topCardName: "Chase Sapphire Reserve",
      topCardCents: 25000,
    });
  });

  it("returns null when no credits or usage exist for the target month", () => {
    expect(
      buildMonthlyRecap({
        cards: [amexGold],
        benefits: [],
        usage: [],
        today: "2026-11-02",
      }),
    ).toBeNull();
  });

  it("identifies the 7-day featured recap window and previous month key", () => {
    expect(isMonthlyRecapWindow("2026-11-01")).toBe(true);
    expect(isMonthlyRecapWindow("2026-11-07")).toBe(true);
    expect(isMonthlyRecapWindow("2026-11-08")).toBe(false);
    expect(previousMonthKey("2026-01-05")).toBe("2025-12");
    expect(previousMonthKey("2026-11-05")).toBe("2026-10");
  });
});

describe("rotatingActivationAlert", () => {
  it("alerts on the 15th+ of Mar/Jun/Sep/Dec for the upcoming quarter when unactivated", () => {
    expect(rotatingActivationAlert([freedomFlex, discoverIt], {}, "2026-03-14")).toEqual([]);

    const mar15 = rotatingActivationAlert([freedomFlex, discoverIt], {}, "2026-03-15");
    expect(mar15).toHaveLength(2);
    expect(mar15[0]).toMatchObject({
      templateKey: "chase-freedom-flex",
      quarterKey: "2026-Q2",
      activationKey: "chase-freedom-flex:2026-Q2",
      phase: "upcoming",
    });
    expect(mar15[1]).toMatchObject({
      templateKey: "discover-it",
      quarterKey: "2026-Q2",
      activationKey: "discover-it:2026-Q2",
      phase: "upcoming",
    });

    // December 15+ targets next year's Q1
    const dec20 = rotatingActivationAlert(
      [freedomFlex, discoverIt],
      { "chase-freedom-flex:2027-Q1": true },
      "2026-12-20",
    );
    expect(dec20).toHaveLength(1);
    expect(dec20[0]).toMatchObject({
      templateKey: "discover-it",
      quarterKey: "2027-Q1",
      activationKey: "discover-it:2027-Q1",
      phase: "upcoming",
    });
  });

  it("alerts on days 1–7 of Jan/Apr/Jul/Oct if current quarter is still unactivated", () => {
    const oct1 = rotatingActivationAlert([freedomFlex, amexGold], {}, "2026-10-01");
    expect(oct1).toHaveLength(1);
    expect(oct1[0]).toMatchObject({
      templateKey: "chase-freedom-flex",
      quarterKey: "2026-Q4",
      activationKey: "chase-freedom-flex:2026-Q4",
      phase: "started",
    });

    expect(
      rotatingActivationAlert([freedomFlex], new Set(["chase-freedom-flex:2026-Q4"]), "2026-10-03"),
    ).toEqual([]);

    expect(rotatingActivationAlert([freedomFlex], {}, "2026-10-08")).toEqual([]);
  });

  it("ignores closed rotating cards", () => {
    expect(rotatingActivationAlert([{ ...freedomFlex, closed: true }], {}, "2026-04-02")).toEqual(
      [],
    );
  });
});

describe("winback & inactivity", () => {
  it("computes daysSinceLastActive and eligibility at >= 14 days with actionable items", () => {
    expect(daysSinceLastActive(null, "2026-11-20")).toBeNull();
    expect(daysSinceLastActive("2026-11-06", "2026-11-20")).toBe(14);
    expect(daysSinceLastActive(new Date("2026-11-05T15:00:00Z"), "2026-11-20")).toBe(15);

    expect(isWinbackEligible("2026-11-07", "2026-11-20", 3, 1)).toBe(false); // 13 days
    expect(isWinbackEligible("2026-11-06", "2026-11-20", 0, 0)).toBe(false); // no value
    expect(isWinbackEligible("2026-11-06", "2026-11-20", 2, 0)).toBe(true);
    expect(isWinbackEligible("2026-11-01", "2026-11-20", 0, 1)).toBe(true);
    expect(isWinbackEligible(null, "2026-11-20", 5, 5)).toBe(false);
  });
});

describe("quiet hours", () => {
  it("handles overnight quiet windows (e.g. 22 -> 8) cleanly", () => {
    expect(isInQuietHours(21, 22, 8)).toBe(false);
    expect(isInQuietHours(22, 22, 8)).toBe(true);
    expect(isInQuietHours(23, 22, 8)).toBe(true);
    expect(isInQuietHours(0, 22, 8)).toBe(true);
    expect(isInQuietHours(7, 22, 8)).toBe(true);
    expect(isInQuietHours(8, 22, 8)).toBe(false);
    expect(isInQuietHours(14, 22, 8)).toBe(false);
  });

  it("handles daytime windows and disabled windows (start === end)", () => {
    expect(isInQuietHours(9, 9, 17)).toBe(true);
    expect(isInQuietHours(16, 9, 17)).toBe(true);
    expect(isInQuietHours(17, 9, 17)).toBe(false);
    expect(isInQuietHours(23, 22, 22)).toBe(false);
    expect(isInQuietHours(0, 0, 0)).toBe(false);
  });

  it("extracts currentHourIn a timezone cleanly", () => {
    // 2026-01-15T14:30:00Z is 09:30 EST (UTC-5)
    expect(currentHourIn("America/New_York", new Date("2026-01-15T14:30:00Z"))).toBe(9);
    // 2026-07-15T04:15:00Z is 00:15 EDT (UTC-4)
    expect(currentHourIn("America/New_York", new Date("2026-07-15T04:15:00Z"))).toBe(0);
  });
});

describe("dayOneResetCredits", () => {
  const monthly = benefit({
    id: "m",
    cardId: "gold",
    name: "Uber Cash",
    cadence: "monthly",
    amountCents: 1000,
  });
  const quarterly = benefit({
    id: "q",
    cardId: "csr",
    name: "StubHub",
    cadence: "quarterly",
    amountCents: 7500,
  });
  const semiannual = benefit({
    id: "s",
    cardId: "csr",
    name: "Hotel",
    cadence: "semiannual",
    amountCents: 25000,
  });
  const annual = benefit({
    id: "a",
    cardId: "csr",
    name: "Airline Fee",
    cadence: "annual",
    amountCents: 20000,
  });
  const anniversary = benefit({
    id: "ann",
    cardId: "csr",
    name: "Travel Credit",
    cadence: "anniversary",
    amountCents: 30000,
  });
  const perk = benefit({
    id: "p",
    cardId: "csr",
    name: "Lounge Access",
    cadence: "perk",
    amountCents: 0,
  });
  const all = [monthly, quarterly, semiannual, annual, anniversary, perk];

  it("lists all calendar-resetting credits on Jan 1", () => {
    const res = dayOneResetCredits([amexGold, csr], all, "2026-01-01");
    expect(res.map((r) => r.benefitId)).toEqual(["s", "a", "q", "m"]);
  });

  it("lists monthly + quarterly + semiannual on Jul 1", () => {
    const res = dayOneResetCredits([amexGold, csr], all, "2026-07-01");
    expect(res.map((r) => r.benefitId)).toEqual(["s", "q", "m"]);
  });

  it("lists monthly + cardmember anniversary on Mar 1 (CSR opened 2025-03-01)", () => {
    const res = dayOneResetCredits([amexGold, csr], all, "2026-03-01");
    expect(res.map((r) => r.benefitId)).toEqual(["ann", "m"]);
  });

  it("returns empty on mid-month non-anniversary dates", () => {
    expect(dayOneResetCredits([amexGold, csr], all, "2026-05-12")).toEqual([]);
  });
});

describe("lastCallItems", () => {
  it("collects credits, offers, and certificates expiring within 48 hours (<= 2 days)", () => {
    const today = "2026-11-29"; // 1 day left in November
    const uber = benefit({ id: "uber", cardId: "gold", name: "Uber Cash", amountCents: 1000 });
    const dining = benefit({
      id: "dining",
      cardId: "gold",
      name: "Dining Credit",
      amountCents: 1000,
    });
    const annual = benefit({
      id: "ann",
      cardId: "csr",
      name: "Annual",
      cadence: "annual",
      amountCents: 20000,
    });

    const statuses = buildStatuses([amexGold, csr], [uber, dining, annual], [], today).map((s) =>
      s.benefit.id === "dining" ? { ...s, skipped: true } : s,
    );

    const offers = [
      {
        id: "o1",
        cardId: "gold",
        merchant: "Delta",
        details: "$50 back on $250",
        valueCents: 5000,
        expiresOn: "2026-11-29", // 0 days left (today!)
        status: "added",
      },
      {
        id: "o2",
        cardId: "gold",
        merchant: "Starbucks",
        details: "$5 back",
        valueCents: 500,
        expiresOn: "2026-12-05", // 6 days left -> excluded
        status: "available",
      },
      {
        id: "o3",
        cardId: "gold",
        merchant: "Used Merchant",
        details: "$20 back",
        valueCents: 2000,
        expiresOn: "2026-11-29",
        status: "used", // excluded
      },
    ];

    const certs = [
      {
        id: "c1",
        cardId: "csr",
        title: "Hyatt Free Night",
        valueCents: 25000,
        expiresOn: "2026-12-01", // 2 days left -> included
        usedOn: null,
      },
      {
        id: "c2",
        cardId: "csr",
        title: "Already Used Cert",
        valueCents: 20000,
        expiresOn: "2026-11-29",
        usedOn: "2026-10-01", // excluded
      },
    ];

    const items = lastCallItems(statuses, offers, certs, [amexGold, csr], today);
    expect(items.map((i) => ({ kind: i.kind, title: i.title, daysLeft: i.daysLeft }))).toEqual([
      { kind: "offer", title: "Delta", daysLeft: 0 },
      { kind: "credit", title: "Uber Cash", daysLeft: 1 },
      { kind: "certificate", title: "Hyatt Free Night", daysLeft: 2 },
    ]);
    expect(items[1]).toMatchObject({
      benefitId: "uber",
      periodKey: "2026-11",
      url: "/dashboard/cards/gold",
    });
  });
});
