import { describe, expect, it } from "vitest";
import {
  buildCategoryBreakdown,
  buildMonthlyCaptureSeries,
  classifyBenefitCategory,
  getCardVerdict,
  sortWalletCards,
} from "./insights";
import type { MobileBootstrap, MobileCard } from "../types";

function makeCard(overrides: Partial<MobileCard>): MobileCard {
  return {
    id: "c1",
    name: "Amex Platinum",
    issuer: "American Express",
    templateKey: "amex-platinum",
    style: { from: "#d5dce6", to: "#b4c0d1", chip: "gold", label: "Silver" },
    business: false,
    annualFeeCents: 69500,
    openedOn: "2023-08-18",
    closedOn: null,
    closed: false,
    msrCents: null,
    msrDeadline: null,
    msrSpentCents: 0,
    bonusText: "",
    bonusReceivedOn: null,
    offersCheckedOn: null,
    availableCents: 125500,
    capturedCents: 115000,
    nextFeeOn: "2027-08-18",
    msr: null,
    worth: { advertisedCents: 125500, worthCents: 115000, netCents: 45500 },
    breakEven: { pct: 165, expectedPct: 97, remainingCents: 0, netCents: 45500, state: "covered" },
    renewal: null,
    retentionOffers: [],
    catalogUpdates: { count: 0, added: [], changed: [], removed: [] },
    standings: [],
    benefits: [],
    ...overrides,
  };
}

function makeBootstrap(cards: MobileCard[]): MobileBootstrap {
  return {
    user: { id: "u1", name: "Kevin", email: "kevin@example.com" },
    today: "2026-12-21",
    catalogReviewed: "2026-12-17",
    catalog: [],
    news: {
      latestDate: null,
      totalChanges: 0,
      myCardsChangeCount: 0,
      latestMyCardsCount: 0,
      releases: [],
    },
    overview: {
      expiringThisMonthCents: 13500,
      expiringThisMonthCount: 5,
      capturedCents: 115000,
      availableCents: 128500,
      annualFeesCents: 69500,
      breakEven: {
        pct: 165,
        expectedPct: 97,
        remainingCents: 0,
        netCents: 45500,
        state: "covered",
      },
      pnl: {
        year: "2026",
        creditsCents: 115000,
        offersCents: 2000,
        certificatesCents: 0,
        bonusesCents: 0,
        retentionCents: 0,
        totalValueCents: 117000,
        annualFeesCents: 69500,
        netProfitCents: 47500,
        roiPct: 68,
      },
      soon: [],
      later: [],
      activeBonuses: [],
      spendTargets: [],
      untrackedSpendTargets: [],
      catalogUpdateCards: [],
      expiringOffers: [],
      expiringCertificates: [],
      feesDue: [],
    },
    cards,
    offers: {
      strongValueCents: 1000,
      weakRateThreshold: 0.05,
      strong: [],
      weak: [],
      past: [],
      hiddenMerchants: [],
      cardChecks: [],
    },
    points: {
      totalPoints: 0,
      totalValueCents: 0,
      valuationSource: { name: "Default", label: "Default", url: "", reviewed: "2026-12-01" },
      balances: [],
      redemptions: [],
      programs: [],
      certificates: { active: [], past: [], activeValueCents: 0, expiringSoonCount: 0 },
    },
    bonuses: { asOf: "2026-12-21", fiveTwentyFour: 2, rules: [], offers: [] },
    referrals: { mine: [], others: [], shareableCards: [] },
    people: {
      leaderboard: [],
      others: [],
      invites: [],
      emailConfigured: false,
      testflightUrl: null,
    },
    yearEnd: {
      inWindow: true,
      daysLeft: 10,
      expiringCount: 0,
      expiringCents: 0,
      expiring: [],
      goneForGoodNames: [],
      renewingCount: 0,
      renewingCents: 0,
      renewing: [],
      jan1Preview: {
        nextYear: "2027",
        resetDate: "2027-01-01",
        daysUntilReset: 11,
        totalUnlockingCents: 0,
        fullYearCents: 0,
        byCadence: {
          annual: { count: 0, cents: 0 },
          semiannual: { count: 0, cents: 0 },
          quarterly: { count: 0, cents: 0 },
          monthly: { count: 0, cents: 0 },
        },
        credits: [],
        retiring: [],
        anniversaryNotResetting: [],
        upcomingNotes: [],
      },
      cardNotes: [],
      applyNow: [],
      applyLater: [],
      hasAmex: true,
      hasChase: false,
      source: { title: "", url: "" },
    },
    notifications: {
      unreadCount: 0,
      items: [],
      mobilePushRegistered: false,
    },
    engagement: {
      streak: {
        currentMonthlyStreak: 0,
        bestMonthlyStreak: 0,
        thisMonthCapturedCount: 0,
        thisMonthTotalCount: 0,
        thisMonthComplete: false,
        inCloseoutWindow: false,
        closeoutDaysLeft: 10,
        closeoutRemainingCents: 0,
        closeoutCredits: [],
      },
      monthlyRecap: null,
      winbackSuggested: false,
      daysSinceActive: 0,
      nudgedTodayUserIds: [],
    },
    settings: {
      digestEnabled: false,
      lastDigestOn: null,
      shareRankings: false,
      lastActiveAt: null,
      spendProfile: {},
      rotatingActivations: {},
      notificationPrefs: {
        notifyExpiring: true,
        notifyResets: true,
        notifyGroup: true,
        notifyCardNews: true,
        notifyHourEt: 9,
        quietStartHour: 22,
        quietEndHour: 8,
      },
    },
  };
}

describe("insights helpers", () => {
  it("classifies credit names into the four Perks categories", () => {
    expect(classifyBenefitCategory("Airline Fee Credit")).toBe("Travel");
    expect(classifyBenefitCategory("Resy Dining Credit")).toBe("Dining");
    expect(classifyBenefitCategory("Digital Entertainment")).toBe("Entertainment");
    expect(classifyBenefitCategory("Saks Fifth Avenue")).toBe("Shopping");
  });

  it("builds cumulative 12-month series and detects break-even month", () => {
    const plat = makeCard({
      benefits: [
        {
          id: "b1",
          cardId: "c1",
          name: "Airline Fee Credit",
          cadence: "annual",
          cadenceLabel: "Annual",
          amountCents: 20000,
          notes: "",
          enrollRequired: false,
          enrolled: true,
          myValueCents: null,
          tracked: true,
          endsOn: null,
          sortOrder: 0,
          expired: false,
          inApp: true,
          faceYearlyCents: 20000,
          effectiveWorthCents: 20000,
          openPastCount: 0,
          periods: [
            {
              key: "2026",
              label: "2026",
              shortLabel: "2026",
              start: "2026-03-01",
              end: "2026-12-31",
              logged: true,
              usedCents: 75000,
              full: true,
              partial: false,
              future: false,
              current: true,
            },
          ],
        },
        {
          id: "b2",
          cardId: "c1",
          name: "Saks Credit",
          cadence: "semiannual",
          cadenceLabel: "Semiannual",
          amountCents: 5000,
          notes: "",
          enrollRequired: false,
          enrolled: true,
          myValueCents: null,
          tracked: true,
          endsOn: null,
          sortOrder: 1,
          expired: false,
          inApp: true,
          faceYearlyCents: 10000,
          effectiveWorthCents: 10000,
          openPastCount: 0,
          periods: [
            {
              key: "2026-H2",
              label: "H2",
              shortLabel: "H2",
              start: "2026-07-01",
              end: "2026-12-31",
              logged: true,
              usedCents: 40000,
              full: true,
              partial: false,
              future: false,
              current: true,
            },
          ],
        },
      ],
    });

    const series = buildMonthlyCaptureSeries(makeBootstrap([plat]));
    expect(series.points).toHaveLength(12);
    expect(series.points[11]?.valueCents).toBe(117000);
    expect(series.projectedPoints[11]?.valueCents).toBe(130500);
    expect(series.breakEvenMonth).toBe("Mar");
  });

  it("builds category breakdown in canonical Travel, Dining, Entertainment, Shopping order", () => {
    const plat = makeCard({
      benefits: [
        {
          id: "b1",
          cardId: "c1",
          name: "Uber Cash",
          cadence: "monthly",
          cadenceLabel: "Monthly",
          amountCents: 1500,
          notes: "",
          enrollRequired: false,
          enrolled: true,
          myValueCents: null,
          tracked: true,
          endsOn: null,
          sortOrder: 0,
          expired: false,
          inApp: true,
          faceYearlyCents: 18000,
          effectiveWorthCents: 18000,
          openPastCount: 0,
          periods: [
            {
              key: "2026-01",
              label: "Jan",
              shortLabel: "Jan",
              start: "2026-01-01",
              end: "2026-01-31",
              logged: true,
              usedCents: 10000,
              full: true,
              partial: false,
              future: false,
              current: false,
            },
          ],
        },
      ],
    });

    const breakdown = buildCategoryBreakdown(makeBootstrap([plat]));
    expect(breakdown.map((b) => b.key)).toEqual(["Travel", "Dining", "Entertainment", "Shopping"]);
    expect(breakdown[0]?.amountCents).toBe(10000);
    expect(breakdown[0]?.topCardName).toBe("Amex Platinum");
    expect(breakdown[3]?.amountCents).toBe(2000); // offersCents folded into Shopping
  });

  it("sorts wallet cards by net, fee, and renewal and computes verdict", () => {
    const plat = makeCard({
      id: "plat",
      annualFeeCents: 69500,
      capturedCents: 115000,
      nextFeeOn: "2027-08-18",
    });
    const aspire = makeCard({
      id: "aspire",
      name: "Hilton Aspire",
      annualFeeCents: 55000,
      capturedCents: 81200,
      nextFeeOn: "2027-01-14",
      renewal: {
        verdict: "keep",
        headline: "Keep",
        daysUntilFee: 24,
        inRenewalWindow: true,
        creditsBasisCents: 81200,
        usedOffersCents: 0,
        usedCertificatesCents: 0,
        retentionCents: 0,
        totalValueCents: 81200,
        annualFeeCents: 55000,
        netCents: 26200,
        downgradeOptions: [],
        downgradeNote: "",
      },
    });
    const vx = makeCard({
      id: "vx",
      name: "Venture X",
      annualFeeCents: 39500,
      capturedCents: 39500,
      nextFeeOn: "2027-11-04",
    });

    expect(sortWalletCards([vx, aspire, plat], "net").map((c) => c.id)).toEqual([
      "plat",
      "aspire",
      "vx",
    ]);
    expect(sortWalletCards([vx, aspire, plat], "fee").map((c) => c.id)).toEqual([
      "plat",
      "aspire",
      "vx",
    ]);
    expect(sortWalletCards([vx, aspire, plat], "renewal").map((c) => c.id)).toEqual([
      "aspire",
      "plat",
      "vx",
    ]);

    expect(getCardVerdict(plat).label).toBe("Keep");
    expect(getCardVerdict(vx).label).toBe("Even");
  });
});
