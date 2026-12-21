import { describe, expect, it } from "vitest";
import {
  buildMobileBootstrap,
  parseMobileAction,
  type MobileBenefitInput,
  type MobileBootstrapInput,
  type MobileCardInput,
} from "./mobile-api";

const TODAY = "2026-11-15";

const card = (over: Partial<MobileCardInput> = {}): MobileCardInput => ({
  id: "gold",
  name: "Amex Gold",
  issuer: "American Express",
  templateKey: "amex-gold",
  business: false,
  annualFeeCents: 32500,
  openedOn: "2025-12-01",
  closedOn: null,
  closed: false,
  msrCents: 600000,
  msrDeadline: "2026-12-15",
  msrSpentCents: 150000,
  bonusText: "90,000 points",
  bonusReceivedOn: null,
  offersCheckedAt: new Date("2026-11-15T15:00:00Z"),
  ...over,
});

const benefit = (over: Partial<MobileBenefitInput> = {}): MobileBenefitInput => ({
  id: "uber",
  cardId: "gold",
  name: "Uber Cash",
  cadence: "monthly",
  amountCents: 1000,
  notes: "Auto-loads",
  enrollRequired: false,
  enrolled: false,
  myValueCents: null,
  tracked: true,
  endsOn: null,
  sortOrder: 0,
  ...over,
});

const baseInput = (over: Partial<MobileBootstrapInput> = {}): MobileBootstrapInput => ({
  user: { id: "u1", name: "Sam Owner", email: "owner@example.com" },
  today: TODAY,
  cards: [card()],
  benefits: [
    benefit(),
    benefit({ id: "dining", name: "Dining credit", amountCents: 1000, sortOrder: 1 }),
  ],
  usage: [
    { benefitId: "uber", periodKey: "2026-10", usedCents: 1000 },
    { benefitId: "dining", periodKey: "2026-11", usedCents: 400 },
  ],
  offers: [
    {
      id: "o1",
      cardId: "gold",
      merchant: "lululemon",
      details: "Spend $150 or more, get $30 back",
      valueCents: 3000,
      expiresOn: "2026-11-20",
      status: "available",
    },
    {
      id: "o2",
      cardId: "gold",
      merchant: "dyson.com",
      details: "Earn 2% back on purchases, up to a total of $250",
      valueCents: 25000,
      expiresOn: "2026-12-31",
      status: "available",
    },
    {
      id: "o3",
      cardId: "gold",
      merchant: "Hidden Co",
      details: "Spend $50 or more, get $20 back",
      valueCents: 2000,
      expiresOn: "2026-11-20",
      status: "available",
    },
  ],
  hiddenMerchants: [{ merchantKey: "hidden co", label: "Hidden Co" }],
  points: [
    {
      id: "p1",
      program: "American Express Membership Rewards",
      balance: 100_000,
      centsPerPointX100: 200,
    },
  ],
  redemptions: [
    {
      id: "r1",
      program: "American Express Membership Rewards",
      redeemedOn: "2026-10-01",
      points: 50_000,
      feesCents: 5000,
      cashCents: 155_000,
      note: "Tokyo flight",
    },
  ],
  settings: {
    digestEnabled: true,
    lastDigestOn: null,
    shareRankings: true,
    lastActiveAt: "2026-11-16T12:00:00.000Z",
  },
  dateOf: () => TODAY,
  ...over,
});

describe("buildMobileBootstrap", () => {
  it("computes overview credits, upcoming fees, active bonuses, and expiring offers", () => {
    const snap = buildMobileBootstrap(baseInput());
    expect(snap.overview.expiringThisMonthCents).toBe(1600);
    expect(snap.overview.expiringThisMonthCount).toBe(2);
    expect(snap.overview.capturedCents).toBe(1400);
    expect(snap.overview.availableCents).toBe(24_000);
    expect(snap.overview.annualFeesCents).toBe(32_500);
    expect(snap.overview.activeBonuses).toHaveLength(1);
    expect(snap.overview.activeBonuses[0]?.msr.leftCents).toBe(450_000);
    expect(snap.overview.expiringOffers.map((o) => o.merchant)).toEqual(["lululemon"]);
    expect(snap.overview.feesDue[0]?.nextFeeOn).toBe("2026-12-01");
    // $14 captured vs $325 fee on Nov 15 -> 4%, behind pace
    expect(snap.overview.breakEven).toMatchObject({
      pct: 4,
      remainingCents: 31_100,
      netCents: -31_100,
      state: "behind",
    });
  });

  it("computes breakEven per card and returns null for $0-fee cards", () => {
    const snap = buildMobileBootstrap(
      baseInput({
        cards: [card(), card({ id: "freedom", name: "Freedom", annualFeeCents: 0 })],
        benefits: [benefit({ id: "big", cardId: "gold", cadence: "annual", amountCents: 40_000 })],
        usage: [{ benefitId: "big", periodKey: "2026", usedCents: 40_000 }],
      }),
    );
    const gold = snap.cards.find((c) => c.id === "gold")!;
    const freedom = snap.cards.find((c) => c.id === "freedom")!;
    expect(gold.breakEven).toMatchObject({
      pct: 123,
      remainingCents: 0,
      netCents: 7_500,
      state: "covered",
    });
    expect(freedom.breakEven).toBeNull();
    expect(snap.overview.breakEven).toMatchObject({ pct: 123, state: "covered" });
  });

  it("lists all open annual-fee cards in chronological order with undated cards last", () => {
    const snap = buildMobileBootstrap(
      baseInput({
        cards: [
          card({ id: "later", name: "CSR", annualFeeCents: 79_500, openedOn: "2024-06-15" }),
          card({ id: "soon", name: "Venture X", annualFeeCents: 39_500, openedOn: "2023-12-27" }),
          card({ id: "mid", name: "Amex Plat", annualFeeCents: 69_500, openedOn: "2024-02-10" }),
          card({ id: "nodate", name: "Bilt", annualFeeCents: 9_500, openedOn: null }),
          card({ id: "free", name: "Freedom", annualFeeCents: 0, openedOn: "2024-11-20" }),
          card({
            id: "closed",
            name: "Old Gold",
            annualFeeCents: 32_500,
            openedOn: "2022-11-25",
            closed: true,
          }),
        ],
        benefits: [],
        usage: [],
      }),
    );
    expect(
      snap.overview.feesDue.map((f) => ({
        id: f.cardId,
        nextFeeOn: f.nextFeeOn,
        daysUntilFee: f.daysUntilFee,
      })),
    ).toEqual([
      { id: "soon", nextFeeOn: "2026-12-27", daysUntilFee: 42 },
      { id: "mid", nextFeeOn: "2027-02-10", daysUntilFee: 87 },
      { id: "later", nextFeeOn: "2027-06-15", daysUntilFee: 212 },
      { id: "nodate", nextFeeOn: null, daysUntilFee: null },
    ]);
  });

  it("marks in-app credits, period usage chips, and open past counts on card benefits", () => {
    const snap = buildMobileBootstrap(baseInput());
    const goldCard = snap.cards.find((c) => c.id === "gold")!;
    const uber = goldCard.benefits.find((b) => b.id === "uber")!;
    const dining = goldCard.benefits.find((b) => b.id === "dining")!;
    expect(uber.inApp).toBe(true);
    expect(dining.inApp).toBe(false);
    expect(uber.periods).toHaveLength(12);
    // Jan..Oct = 10 past months, Oct is logged -> 9 open past periods
    expect(uber.openPastCount).toBe(9);
    const nov = dining.periods.find((p) => p.key === "2026-11")!;
    expect(nov).toMatchObject({ partial: true, full: false, current: true, usedCents: 400 });
  });

  it("passes through the user's last active time, null when unrecorded", () => {
    expect(buildMobileBootstrap(baseInput()).settings.lastActiveAt).toBe(
      "2026-11-16T12:00:00.000Z",
    );
    expect(
      buildMobileBootstrap(
        baseInput({
          settings: { digestEnabled: true, lastDigestOn: null, lastActiveAt: null },
        }),
      ).settings.lastActiveAt,
    ).toBeNull();
  });

  it("separates strong and weak offers and filters hidden merchants", () => {
    const snap = buildMobileBootstrap(baseInput());
    expect(snap.offers.strong.map((o) => o.merchant)).toEqual(["lululemon"]);
    expect(snap.offers.weak.map((o) => o.merchant)).toEqual(["dyson.com"]);
    expect(snap.offers.cardChecks[0]).toMatchObject({
      cardId: "gold",
      checkedOn: TODAY,
      daysAgo: 0,
      stale: false,
    });
  });

  it("computes points portfolio totals, redemption verdicts, and 5/24 status", () => {
    // Auto-tracked row (customValue omitted/false) uses Frequent Miler RRV (1.5¢ -> $1,500)
    const snap = buildMobileBootstrap(baseInput());
    expect(snap.points.totalPoints).toBe(100_000);
    expect(snap.points.totalValueCents).toBe(150_000);
    expect(snap.points.balances[0]).toMatchObject({
      centsPerPointX100: 150,
      defaultCentsPerPointX100: 150,
      customValue: false,
    });
    expect(snap.points.valuationSource.name).toBe("Frequent Miler");
    expect(snap.points.redemptions[0]?.centsPerPoint).toBe(3);
    expect(snap.points.redemptions[0]?.check?.verdict).toBe("points");
    expect(snap.bonuses.fiveTwentyFour).toBe(1);
    expect(snap.catalog.length).toBeGreaterThan(10);

    // Custom override preserves user's value (2.0¢ -> $2,000)
    const customSnap = buildMobileBootstrap(
      baseInput({
        points: [
          {
            id: "p1",
            program: "American Express Membership Rewards",
            balance: 100_000,
            centsPerPointX100: 200,
            customValue: true,
          },
        ],
      }),
    );
    expect(customSnap.points.totalValueCents).toBe(200_000);
    expect(customSnap.points.balances[0]).toMatchObject({
      centsPerPointX100: 200,
      defaultCentsPerPointX100: 150,
      customValue: true,
    });
  });

  it("shapes People standings, honours shareRankings privacy, and flags missing offers", () => {
    const snap = buildMobileBootstrap(
      baseInput({
        groupOffers: {
          people: [
            { id: "u1", name: "Sam Owner" },
            { id: "u2", name: "Alex Friend", lastActiveAt: new Date("2026-11-16T09:30:00.000Z") },
            { id: "u3", name: "Jordan Private" },
          ],
          offers: [
            {
              id: "o1",
              userId: "u1",
              cardId: "gold",
              merchant: "lululemon",
              details: "Spend $150 or more, get $30 back",
              valueCents: 3000,
              expiresOn: "2026-11-20",
              status: "available",
            },
            {
              id: "o-alex",
              userId: "u2",
              cardId: "alex-gold",
              merchant: "Dell Technologies",
              details: "Spend $200 or more, get $50 back",
              valueCents: 5000,
              expiresOn: "2026-12-10",
              status: "available",
            },
            {
              id: "o-jordan",
              userId: "u3",
              cardId: "jordan-plat",
              merchant: "lululemon",
              details: "Spend $100, get $20 back",
              valueCents: 2000,
              expiresOn: "2026-12-05",
              status: "available",
            },
          ],
          cards: [
            {
              id: "gold",
              name: "Amex Gold",
              issuer: "American Express",
              templateKey: "amex-gold",
              userId: "u1",
              offersCheckedAt: new Date("2026-11-15T15:00:00Z"),
            },
            {
              id: "alex-gold",
              name: "Amex Gold",
              issuer: "American Express",
              templateKey: "amex-gold",
              userId: "u2",
              offersCheckedAt: new Date("2026-11-14T15:00:00Z"),
            },
            {
              id: "jordan-plat",
              name: "Amex Platinum",
              issuer: "American Express",
              templateKey: "amex-platinum",
              userId: "u3",
              offersCheckedAt: null,
            },
          ],
        },
        groupCards: {
          cards: [
            {
              id: "gold",
              userId: "u1",
              name: "Amex Gold",
              issuer: "American Express",
              templateKey: "amex-gold",
              annualFeeCents: 32500,
              openedOn: "2025-12-01",
              closed: false,
            },
            {
              id: "alex-gold",
              userId: "u2",
              name: "Amex Gold",
              issuer: "American Express",
              templateKey: "amex-gold",
              annualFeeCents: 32500,
              openedOn: "2025-06-01",
              closed: false,
            },
            {
              id: "jordan-plat",
              userId: "u3",
              name: "Amex Platinum",
              issuer: "American Express",
              templateKey: "amex-platinum",
              annualFeeCents: 69500,
              openedOn: "2025-01-01",
              closed: false,
            },
          ],
          benefits: [
            benefit(),
            benefit({ id: "alex-uber", cardId: "alex-uber-card-mismatch" }),
            benefit({ id: "alex-dining", cardId: "alex-gold", name: "Dining", amountCents: 1000 }),
            benefit({
              id: "jordan-uber",
              cardId: "jordan-plat",
              name: "Uber Cash",
              amountCents: 1500,
            }),
          ],
          usage: [
            { benefitId: "uber", periodKey: "2026-10", usedCents: 1000 },
            { benefitId: "alex-dining", periodKey: "2026-10", usedCents: 1000 },
            { benefitId: "alex-dining", periodKey: "2026-11", usedCents: 1000 },
            { benefitId: "jordan-uber", periodKey: "2026-11", usedCents: 1500 },
          ],
          // Jordan opted out of Group rankings!
          hidden: new Set(["u3"]),
        },
      }),
    );

    // Leaderboard includes Alex (2000) and Sam (1000), but NOT Jordan (hidden)
    expect(snap.people.leaderboard.map((r) => [r.firstName, r.capturedCents, r.isMe])).toEqual([
      ["Alex", 2000, false],
      ["Sam", 1000, true],
    ]);

    // Per-card standings on Sam's Amex Gold show Alex 1st and Sam 2nd
    const goldCard = snap.cards.find((c) => c.id === "gold")!;
    expect(goldCard.standings.map((s) => s.firstName)).toEqual(["Alex", "Sam"]);

    // Alex shares cards + offers; Dell offer is flagged as missingFromMine
    const alex = snap.people.others.find((p) => p.id === "u2")!;
    expect(alex.sharing).toBe(true);
    expect(alex.lastActiveAt).toBe("2026-11-16T09:30:00.000Z");
    expect(alex.cards?.[0]?.place).toEqual({ rank: 1, of: 2 });
    expect(alex.offers?.groups[0]).toMatchObject({
      merchant: "Dell Technologies",
      category: "shopping",
      missingFromMine: true,
    });

    // Jordan has sharing: false -> cards is null (private!), but pasted offers still appear
    const jordan = snap.people.others.find((p) => p.id === "u3")!;
    expect(jordan.sharing).toBe(false);
    expect(jordan.lastActiveAt).toBeNull();
    expect(jordan.cards).toBeNull();
    expect(jordan.offers?.groups[0]).toMatchObject({
      merchant: "lululemon",
      missingFromMine: false,
    });
  });

  it("computes referrals, spend goals, catalog updates, and year-end checklist", () => {
    const snap = buildMobileBootstrap(
      baseInput({
        spendTargets: [
          {
            id: "st1",
            cardId: "gold",
            name: "Annual spend bonus",
            reward: "Free night award",
            targetCents: 1_500_000,
            spentCents: 600_000,
            periodKey: "2026",
            tracked: true,
          },
          {
            id: "st-old",
            cardId: "gold",
            name: "Untracked goal",
            reward: "Lounge guest",
            targetCents: 7_500_000,
            spentCents: 900_000,
            periodKey: "2025",
            tracked: false,
          },
        ],
        referrals: [
          {
            id: "ref-friend",
            userId: "u2",
            firstName: "Alex",
            templateKey: "chase-aeroplan",
            cardName: "Chase Aeroplan",
            url: "https://www.referyourchasecard.com/210/example",
            reward: "15,000 pts",
          },
        ],
      }),
    );

    expect(snap.overview.spendTargets).toHaveLength(1);
    expect(snap.overview.spendTargets[0]?.spentCents).toBe(600_000);
    // Prior-year periodKey resets spentCents to 0
    expect(snap.overview.untrackedSpendTargets[0]?.spentCents).toBe(0);

    // Amex Gold only has 2 benefits in fixture vs full catalog -> catalog updates detected
    expect(snap.overview.catalogUpdateCards[0]?.cardId).toBe("gold");
    expect(snap.overview.catalogUpdateCards[0]?.count).toBeGreaterThan(0);

    // Referrals: Gold is shareable because Sam hasn't shared a link yet; Alex's Aeroplan link attaches to Aeroplan bonus
    expect(snap.referrals.shareableCards.map((c) => c.templateKey)).toEqual(["amex-gold"]);
    expect(snap.referrals.others).toHaveLength(1);
    const aeroplanBonus = snap.bonuses.offers.find((b) => b.offer.id === "chase-aeroplan");
    expect(aeroplanBonus?.friendReferrals.map((r) => r.firstName)).toEqual(["Alex"]);

    // November 15 is inside the Nov-Dec year-end window!
    expect(snap.yearEnd.inWindow).toBe(true);
    expect(snap.yearEnd.daysLeft).toBe(46);
    expect(snap.yearEnd.expiringCount).toBe(2);
    expect(snap.yearEnd.hasAmex).toBe(true);
    expect(snap.yearEnd.cardNotes[0]?.cardId).toBe("gold");
    expect(snap.yearEnd.jan1Preview.nextYear).toBe("2027");
    expect(snap.yearEnd.jan1Preview.resetDate).toBe("2027-01-01");
    expect(snap.yearEnd.jan1Preview.daysUntilReset).toBe(47);
    expect(snap.yearEnd.jan1Preview.credits.length).toBeGreaterThan(0);
  });

  it("shapes friend invites with personalised signup URLs and metadata", () => {
    const snap = buildMobileBootstrap(
      baseInput({
        appUrl: "https://kch-six.vercel.app",
        emailConfigured: true,
        testflightUrl: "https://testflight.apple.com/join/perks",
        invites: [
          {
            id: "inv1",
            email: "nick@example.com",
            name: "Nick Pan",
            token: "tok-nick",
            invitedByUserId: "u1",
            invitedByFirstName: "Sam",
            createdAt: new Date("2026-11-15T12:00:00.000Z"),
            acceptedAt: null,
          },
          {
            id: "inv2",
            email: "alex@example.com",
            name: "Alex",
            token: "tok-alex",
            invitedByUserId: "u2",
            invitedByFirstName: "Jordan",
            createdAt: new Date("2026-11-10T12:00:00.000Z"),
            acceptedAt: new Date("2026-11-11T09:00:00.000Z"),
          },
        ],
      }),
    );

    expect(snap.people.emailConfigured).toBe(true);
    expect(snap.people.testflightUrl).toBe("https://testflight.apple.com/join/perks");
    expect(snap.people.invites).toEqual([
      {
        id: "inv1",
        email: "nick@example.com",
        name: "Nick Pan",
        invitedByFirstName: "Sam",
        invitedByMe: true,
        inviteUrl: "https://kch-six.vercel.app/signup?invite=tok-nick",
        createdAt: "2026-11-15T12:00:00.000Z",
        acceptedAt: null,
      },
      {
        id: "inv2",
        email: "alex@example.com",
        name: "Alex",
        invitedByFirstName: "Jordan",
        invitedByMe: false,
        inviteUrl: "https://kch-six.vercel.app/signup?invite=tok-alex",
        createdAt: "2026-11-10T12:00:00.000Z",
        acceptedAt: "2026-11-11T09:00:00.000Z",
      },
    ]);
  });

  it("includes the personalized catalog news feed and flags held cards with pending sync", () => {
    const plat = card({
      id: "plat",
      name: "Amex Platinum",
      issuer: "American Express",
      templateKey: "amex-platinum",
      annualFeeCents: 69500,
    });
    const snap = buildMobileBootstrap(
      baseInput({
        cards: [card(), plat],
        benefits: [
          benefit(),
          benefit({
            id: "saks",
            cardId: "plat",
            name: "Saks Fifth Avenue credit",
            amountCents: 5000,
          }),
        ],
      }),
    );

    expect(snap.news.releases.length).toBeGreaterThan(0);
    expect(snap.news.latestDate).toBe(snap.news.releases[0]!.date);
    expect(snap.news.myCardsChangeCount).toBeGreaterThan(0);

    const platRelease = snap.news.releases.find((r) =>
      r.items.some((item) => item.cardKey === "amex-platinum"),
    );
    const latestPlatItem = platRelease?.items.find((item) => item.cardKey === "amex-platinum");
    expect(latestPlatItem).toBeDefined();
    expect(latestPlatItem!.affectsUser).toBe(true);
    expect(latestPlatItem!.userCardId).toBe("plat");
    expect(latestPlatItem!.hasPendingSync).toBe(true);
  });

  it("includes notifications, engagement streak/recap/winback, notificationPrefs, and skipped chips", () => {
    const snap = buildMobileBootstrap(
      baseInput({
        today: "2026-11-28",
        usage: [
          { benefitId: "uber", periodKey: "2026-10", usedCents: 1000 },
          { benefitId: "dining", periodKey: "2026-10", usedCents: 1000 },
          { benefitId: "uber", periodKey: "2026-11", usedCents: 0, skipped: true },
        ],
        notifications: {
          unreadCount: 1,
          mobilePushRegistered: true,
          items: [
            {
              id: "n1",
              kind: "nudge",
              title: "Alex nudged you!",
              body: "Don't forget your $10 Dining credit.",
              url: "/dashboard",
              actorFirstName: "Alex",
              readAt: null,
              createdAt: "2026-11-28T14:00:00.000Z",
            },
          ],
        },
        nudgedTodayUserIds: ["u2"],
        settings: {
          digestEnabled: true,
          lastDigestOn: null,
          shareRankings: true,
          lastActiveAt: "2026-11-01T12:00:00.000Z",
          notificationPrefs: {
            notifyExpiring: true,
            notifyResets: false,
            notifyGroup: true,
            notifyCardNews: true,
            notifyHourEt: 10,
            quietStartHour: 22,
            quietEndHour: 7,
          },
        },
      }),
    );

    expect(snap.notifications.unreadCount).toBe(1);
    expect(snap.notifications.mobilePushRegistered).toBe(true);
    expect(snap.notifications.items[0]?.id).toBe("n1");
    expect(snap.settings.notificationPrefs.notifyResets).toBe(false);
    expect(snap.settings.notificationPrefs.notifyHourEt).toBe(10);
    expect(snap.engagement.streak.currentMonthlyStreak).toBe(1);
    expect(snap.engagement.streak.inCloseoutWindow).toBe(true);
    expect(snap.engagement.streak.thisMonthCapturedCount).toBe(1);
    expect(snap.engagement.streak.closeoutCredits.map((c) => c.benefitId)).toEqual(["dining"]);
    expect(snap.engagement.monthlyRecap?.monthKey).toBe("2026-10");
    expect(snap.engagement.monthlyRecap?.capturedCents).toBe(2000);
    expect(snap.engagement.winbackSuggested).toBe(true);
    expect(snap.engagement.nudgedTodayUserIds).toEqual(["u2"]);

    const uberChip = snap.cards[0]!.benefits.find((b) => b.id === "uber")!.periods.find(
      (p) => p.key === "2026-11",
    )!;
    expect(uberChip.skipped).toBe(true);
    expect(uberChip.full).toBe(false);
    expect(uberChip.logged).toBe(true);
  });
});

describe("parseMobileAction", () => {
  it("parses dollar inputs into integer cents and normalises dates", () => {
    expect(
      parseMobileAction({
        type: "usage.logAmount",
        benefitId: "b1",
        periodKey: "2026-11",
        amount: "$6.50",
      }),
    ).toEqual({
      action: {
        type: "usage.logAmount",
        benefitId: "b1",
        periodKey: "2026-11",
        amountCents: 650,
      },
    });

    expect(
      parseMobileAction({
        type: "card.add",
        template: "amex-gold",
        openedOn: "3/15/2025",
      }),
    ).toEqual({
      action: {
        type: "card.add",
        templateKey: "amex-gold",
        name: "",
        issuer: "",
        annualFeeCents: null,
        openedOn: "2025-03-15",
        business: null,
      },
    });

    expect(
      parseMobileAction({
        type: "points.save",
        program: "Amex MR",
        balance: "270,520",
      }),
    ).toEqual({
      action: {
        type: "points.save",
        program: "American Express Membership Rewards",
        balance: 270_520,
        centsPerPointX100: 150,
        customValue: false,
      },
    });

    expect(
      parseMobileAction({
        type: "points.save",
        program: "Amex MR",
        balance: "270,520",
        cpp: "2.1",
      }),
    ).toEqual({
      action: {
        type: "points.save",
        program: "American Express Membership Rewards",
        balance: 270_520,
        centsPerPointX100: 210,
        customValue: true,
      },
    });

    expect(
      parseMobileAction({
        type: "referral.add",
        card: "amex-gold",
        url: "https://americanexpress.com/en-us/credit-cards/referral/prospect",
        reward: "15,000 MR",
      }),
    ).toEqual({
      action: {
        type: "referral.add",
        templateKey: "amex-gold",
        cardName: "Amex Gold",
        url: "https://americanexpress.com/en-us/credit-cards/referral/prospect",
        reward: "15,000 MR",
      },
    });

    expect(
      parseMobileAction({
        type: "spendTarget.setSpent",
        id: "st1",
        spent: "$12,450",
      }),
    ).toEqual({
      action: {
        type: "spendTarget.setSpent",
        id: "st1",
        spentCents: 1_245_000,
      },
    });

    expect(
      parseMobileAction({
        type: "settings.setShareRankings",
        enabled: false,
      }),
    ).toEqual({
      action: {
        type: "settings.setShareRankings",
        enabled: false,
      },
    });

    expect(
      parseMobileAction({
        type: "card.applyCatalogUpdates",
        cardId: "gold",
      }),
    ).toEqual({
      action: {
        type: "card.applyCatalogUpdates",
        cardId: "gold",
      },
    });

    expect(
      parseMobileAction({
        type: "invite.create",
        email: "  Nick@Example.com ",
        name: "  Nick Pan ",
      }),
    ).toEqual({
      action: {
        type: "invite.create",
        email: "nick@example.com",
        name: "Nick Pan",
        sendEmail: true,
      },
    });

    expect(parseMobileAction({ type: "invite.resend", id: "inv1" })).toEqual({
      action: { type: "invite.resend", id: "inv1" },
    });

    expect(parseMobileAction({ type: "invite.revoke", id: "inv1" })).toEqual({
      action: { type: "invite.revoke", id: "inv1" },
    });
  });

  it("rejects malformed payloads with clear errors", () => {
    expect(parseMobileAction(null)).toEqual({ error: "Action body must be a JSON object." });
    expect(parseMobileAction({ type: "card.add" })).toEqual({
      error: "Pick a card from the list or give it a name.",
    });
    expect(
      parseMobileAction({
        type: "benefit.add",
        cardId: "c1",
        name: "Test",
        cadence: "weekly",
      }),
    ).toEqual({ error: "Choose how often the benefit resets." });
    expect(
      parseMobileAction({
        type: "referral.add",
        card: "amex-gold",
        url: "http://insecure.example.com",
      }),
    ).toEqual({ error: "Paste the full referral link, starting with https://" });
    expect(
      parseMobileAction({
        type: "offers.markChecked",
        cardId: "c1",
      }),
    ).toEqual({
      action: { type: "offers.markChecked", cardId: "c1" },
    });
    expect(
      parseMobileAction({
        type: "offers.markChecked",
        cardId: "",
      }),
    ).toEqual({ error: "Card not found." });
    expect(
      parseMobileAction({
        type: "invite.create",
        email: "not-an-email",
      }),
    ).toEqual({ error: "Enter a valid email address." });
    expect(parseMobileAction({ type: "invite.revoke", id: "" })).toEqual({
      error: "Invite id is required.",
    });
    expect(
      parseMobileAction({
        type: "certificate.add",
        title: "Hyatt Cat 1-4 Free Night",
        value: "$350",
        expiresOn: "2027-01-15",
        cardId: "c1",
        notes: "Anniversary night",
      }),
    ).toEqual({
      action: {
        type: "certificate.add",
        title: "Hyatt Cat 1-4 Free Night",
        valueCents: 35000,
        expiresOn: "2027-01-15",
        cardId: "c1",
        notes: "Anniversary night",
      },
    });
    expect(parseMobileAction({ type: "certificate.add", title: "" })).toEqual({
      error: "Give the certificate or voucher a title.",
    });
    expect(parseMobileAction({ type: "certificate.toggleUsed", id: "cert-1", used: true })).toEqual(
      { action: { type: "certificate.toggleUsed", id: "cert-1", used: true } },
    );
    expect(parseMobileAction({ type: "certificate.delete", id: "cert-1" })).toEqual({
      action: { type: "certificate.delete", id: "cert-1" },
    });
    expect(
      parseMobileAction({
        type: "retention.add",
        cardId: "c1",
        description: "$200 statement credit",
        value: "$200",
        receivedOn: "2026-12-01",
      }),
    ).toEqual({
      action: {
        type: "retention.add",
        cardId: "c1",
        description: "$200 statement credit",
        valueCents: 20000,
        receivedOn: "2026-12-01",
      },
    });
    expect(parseMobileAction({ type: "retention.add", cardId: "c1", description: "" })).toEqual({
      error: "Describe the retention offer (e.g. $200 credit).",
    });
    expect(parseMobileAction({ type: "retention.delete", id: "ret-1" })).toEqual({
      action: { type: "retention.delete", id: "ret-1" },
    });
    expect(
      parseMobileAction({
        type: "settings.saveSpendProfile",
        spendProfile: { dining: 600.4, groceries: 500 },
      }),
    ).toEqual({
      action: {
        type: "settings.saveSpendProfile",
        spendProfile: { dining: 600, groceries: 500 },
      },
    });
    expect(
      parseMobileAction({
        type: "settings.toggleRotating",
        key: "chase-freedom-flex:2026-Q4",
        active: true,
      }),
    ).toEqual({
      action: {
        type: "settings.toggleRotating",
        key: "chase-freedom-flex:2026-Q4",
        active: true,
      },
    });
    expect(
      parseMobileAction({
        type: "offers.syncStructured",
        cardId: "gold",
        cardHint: "American Express Gold Card (-10002)",
        source: "amex-webview",
        pointsBalances: [{ program: "Amex MR", balance: 270520 }],
        offers: [
          {
            merchant: "lululemon",
            details: "Spend $150 or more, get $30 back",
            valueCents: 3000,
            expiresOn: "2026-12-31",
            added: true,
          },
          {
            merchant: "",
            details: "ignored empty merchant",
          },
        ],
      }),
    ).toEqual({
      action: {
        type: "offers.syncStructured",
        cardId: "gold",
        cardHint: "American Express Gold Card (-10002)",
        source: "amex-webview",
        pointsBalances: [{ program: "American Express Membership Rewards", balance: 270520 }],
        offers: [
          {
            merchant: "lululemon",
            details: "Spend $150 or more, get $30 back",
            valueCents: 3000,
            expiresOn: "2026-12-31",
            added: true,
          },
        ],
      },
    });
    expect(parseMobileAction({ type: "offers.syncStructured", offers: [] })).toEqual({
      error: "No offers found to sync.",
    });
    expect(
      parseMobileAction({ type: "usage.skipPeriod", benefitId: "uber", periodKey: "2026-11" }),
    ).toEqual({
      action: { type: "usage.skipPeriod", benefitId: "uber", periodKey: "2026-11" },
    });
    expect(parseMobileAction({ type: "notifications.markRead", id: "n1" })).toEqual({
      action: { type: "notifications.markRead", id: "n1", all: false },
    });
    expect(parseMobileAction({ type: "notifications.markRead", all: true })).toEqual({
      action: { type: "notifications.markRead", id: null, all: true },
    });
    expect(parseMobileAction({ type: "notifications.markRead" })).toEqual({
      error: "Notification id or all flag is required.",
    });
    expect(parseMobileAction({ type: "notifications.dismiss", id: "n1" })).toEqual({
      action: { type: "notifications.dismiss", id: "n1" },
    });
    expect(
      parseMobileAction({
        type: "notifications.registerPushToken",
        token: "ExponentPushToken[abc123]",
        platform: "ios",
        deviceName: "Kevin's iPhone",
      }),
    ).toEqual({
      action: {
        type: "notifications.registerPushToken",
        token: "ExponentPushToken[abc123]",
        platform: "ios",
        deviceName: "Kevin's iPhone",
      },
    });
    expect(
      parseMobileAction({
        type: "notifications.registerPushToken",
        token: "ExponentPushToken[abc123]",
        platform: "web",
      }),
    ).toEqual({ error: "Platform must be ios or android." });
    expect(
      parseMobileAction({
        type: "notifications.unregisterPushToken",
        token: "ExponentPushToken[abc123]",
      }),
    ).toEqual({
      action: {
        type: "notifications.unregisterPushToken",
        token: "ExponentPushToken[abc123]",
      },
    });
    expect(parseMobileAction({ type: "notifications.sendTestPush" })).toEqual({
      action: { type: "notifications.sendTestPush" },
    });
    expect(
      parseMobileAction({
        type: "settings.setNotificationPrefs",
        prefs: { notifyGroup: false, notifyHourEt: 8, quietStartHour: 22, quietEndHour: 7 },
      }),
    ).toEqual({
      action: {
        type: "settings.setNotificationPrefs",
        prefs: { notifyGroup: false, notifyHourEt: 8, quietStartHour: 22, quietEndHour: 7 },
      },
    });
    expect(
      parseMobileAction({
        type: "settings.setNotificationPrefs",
        prefs: { notifyHourEt: 25 },
      }),
    ).toEqual({ error: "Delivery hour must be a whole hour from 0 to 23." });
    expect(
      parseMobileAction({
        type: "people.nudge",
        targetUserId: "u2",
        benefitName: "Uber Cash",
        cardName: "Amex Gold",
        remainingCents: 1000,
      }),
    ).toEqual({
      action: {
        type: "people.nudge",
        targetUserId: "u2",
        benefitName: "Uber Cash",
        cardName: "Amex Gold",
        remainingCents: 1000,
      },
    });
    expect(parseMobileAction({ type: "people.nudge", targetUserId: "" })).toEqual({
      error: "Friend id is required.",
    });
    expect(parseMobileAction({ type: "unknown.op" })).toEqual({
      error: "Unknown action type: unknown.op.",
    });
  });
});
