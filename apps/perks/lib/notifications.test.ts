import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@kch/db", () => ({
  and: vi.fn(),
  db: {},
  eq: vi.fn(),
  inArray: vi.fn(),
  isNull: vi.fn(),
  perksCard: {},
  perksHiddenMerchant: {},
  perksMobilePushToken: {},
  perksNotification: {},
  perksOffer: {},
  perksPushSubscription: {},
  perksSettings: {},
  perksVapid: {},
  sql: vi.fn(),
  user: {},
}));
vi.mock("./digest", () => ({ isDigestDay: vi.fn(), sendDigest: vi.fn() }));
vi.mock("./perks", () => ({
  dateOf: (d: Date) => d.toISOString().slice(0, 10),
  extractNotificationPrefs: vi.fn(),
  getSettings: vi.fn(),
  listCertificates: vi.fn(),
  listHiddenMerchants: vi.fn(),
  listOffers: vi.fn(),
  listRetentionOffers: vi.fn(),
  loadGroupCards: vi.fn(),
  loadPortfolio: vi.fn(),
  otherUserIds: vi.fn(),
  parseJsonRecord: vi.fn(),
}));

import { DEFAULT_NOTIFICATION_PREFS } from "./engagement";
import {
  batchDailyCandidates,
  buildDailyNotificationCandidates,
  canSendPushNow,
  detectLeaderboardOvertakes,
  preferenceAllowsKind,
  type DailyCronBenefitInput,
  type DailyCronCardInput,
  type DailyCronUserContext,
  type DailyNotificationCandidate,
} from "./notifications";
import { isExpoPushToken, sendExpoPushBatch } from "./push";

const baseCard = (over: Partial<DailyCronCardInput> = {}): DailyCronCardInput => ({
  id: "gold",
  name: "Amex Gold",
  issuer: "American Express",
  templateKey: "amex-gold",
  annualFeeCents: 32500,
  openedOn: "2024-11-20",
  closed: false,
  msrCents: null,
  msrDeadline: null,
  msrSpentCents: 0,
  bonusText: "",
  bonusReceivedOn: null,
  offersCheckedAt: new Date("2026-11-10T12:00:00Z"),
  ...over,
});

const baseBenefit = (over: Partial<DailyCronBenefitInput> = {}): DailyCronBenefitInput => ({
  id: "uber",
  cardId: "gold",
  name: "Uber Cash",
  cadence: "monthly",
  amountCents: 1000,
  notes: "",
  enrollRequired: false,
  enrolled: true,
  tracked: true,
  endsOn: null,
  sortOrder: 0,
  myValueCents: null,
  ...over,
});

const baseCtx = (over: Partial<DailyCronUserContext> = {}): DailyCronUserContext => ({
  today: "2026-11-15",
  cards: [baseCard()],
  benefits: [baseBenefit()],
  usage: [],
  offers: [],
  hiddenMerchantKeys: new Set(),
  certificates: [],
  retentionOffers: [],
  rotatingActivations: {},
  newsReleases: [],
  lastActiveAt: "2026-11-15",
  lastWinbackOn: null,
  lastMonthlyRecapOn: null,
  groupRank: 1,
  groupSize: 3,
  dateOfFn: (d) => d.toISOString().slice(0, 10),
  ...over,
});

describe("preferenceAllowsKind & canSendPushNow", () => {
  it("maps notification kinds to their 4 granular preference categories", () => {
    expect(
      preferenceAllowsKind("last_call", { ...DEFAULT_NOTIFICATION_PREFS, notifyExpiring: false }),
    ).toBe(false);
    expect(
      preferenceAllowsKind("msr_pace", { ...DEFAULT_NOTIFICATION_PREFS, notifyExpiring: false }),
    ).toBe(false);
    expect(
      preferenceAllowsKind("reset", { ...DEFAULT_NOTIFICATION_PREFS, notifyResets: false }),
    ).toBe(false);
    expect(
      preferenceAllowsKind("monthly_recap", { ...DEFAULT_NOTIFICATION_PREFS, notifyResets: false }),
    ).toBe(false);
    expect(
      preferenceAllowsKind("nudge", { ...DEFAULT_NOTIFICATION_PREFS, notifyGroup: false }),
    ).toBe(false);
    expect(
      preferenceAllowsKind("group_offer", { ...DEFAULT_NOTIFICATION_PREFS, notifyGroup: false }),
    ).toBe(false);
    expect(
      preferenceAllowsKind("card_news", { ...DEFAULT_NOTIFICATION_PREFS, notifyCardNews: false }),
    ).toBe(false);
    expect(
      preferenceAllowsKind("annual_fee", { ...DEFAULT_NOTIFICATION_PREFS, notifyCardNews: false }),
    ).toBe(false);
    expect(
      preferenceAllowsKind("system", {
        ...DEFAULT_NOTIFICATION_PREFS,
        notifyExpiring: false,
        notifyResets: false,
        notifyGroup: false,
        notifyCardNews: false,
      }),
    ).toBe(true);
  });

  it("enforces quiet hours, daily automated push cap, social bypass, and force flag", () => {
    // Inside overnight quiet hours (22..8)
    expect(
      canSendPushNow({
        kind: "reset",
        prefs: DEFAULT_NOTIFICATION_PREFS,
        hourEt: 23,
        today: "2026-11-01",
        lastAutoPushOn: null,
      }),
    ).toEqual({ allow: false, reason: "quiet_hours" });

    // Outside quiet hours, but already hit daily automated cap
    expect(
      canSendPushNow({
        kind: "reset",
        prefs: DEFAULT_NOTIFICATION_PREFS,
        hourEt: 9,
        today: "2026-11-01",
        lastAutoPushOn: "2026-11-01",
      }),
    ).toEqual({ allow: false, reason: "daily_cap" });

    // Real-time social nudge bypasses daily automated cap
    expect(
      canSendPushNow({
        kind: "nudge",
        prefs: DEFAULT_NOTIFICATION_PREFS,
        hourEt: 14,
        today: "2026-11-01",
        lastAutoPushOn: "2026-11-01",
        bypassDailyCap: true,
      }),
    ).toEqual({ allow: true });

    // Even social nudge still respects quiet hours and notifyGroup
    expect(
      canSendPushNow({
        kind: "nudge",
        prefs: DEFAULT_NOTIFICATION_PREFS,
        hourEt: 2,
        today: "2026-11-01",
        lastAutoPushOn: null,
        bypassDailyCap: true,
      }),
    ).toEqual({ allow: false, reason: "quiet_hours" });

    expect(
      canSendPushNow({
        kind: "nudge",
        prefs: { ...DEFAULT_NOTIFICATION_PREFS, notifyGroup: false },
        hourEt: 14,
        today: "2026-11-01",
        lastAutoPushOn: null,
        bypassDailyCap: true,
      }),
    ).toEqual({ allow: false, reason: "pref_disabled" });

    // Force bypasses all gates for cron testing
    expect(
      canSendPushNow({
        kind: "last_call",
        prefs: { ...DEFAULT_NOTIFICATION_PREFS, notifyExpiring: false },
        hourEt: 3,
        today: "2026-11-01",
        lastAutoPushOn: "2026-11-01",
        force: true,
      }),
    ).toEqual({ allow: true });
  });
});

describe("batchDailyCandidates", () => {
  it("returns null for an empty list", () => {
    expect(batchDailyCandidates([])).toBeNull();
  });

  it("prioritizes urgent alerts and batches multiple candidates into 1 push", () => {
    const list: DailyNotificationCandidate[] = [
      {
        kind: "stale_sync",
        title: "Time to sync your card offers",
        body: "2 cards haven't been checked in 14+ days.",
        url: "/dashboard/offers",
        dedupeKey: "stale_sync:2026-11-H2",
      },
      {
        kind: "last_call",
        title: "Last call: $10 Uber Cash",
        body: "$10 Uber Cash (ends tomorrow)",
        url: "/dashboard/cards/gold",
        dedupeKey: "last_call:2026-11-29",
        categoryId: "credit_expiring",
        data: { benefitId: "uber", periodKey: "2026-11" },
      },
      {
        kind: "annual_fee",
        title: "Amex Gold $325 fee in 10d",
        body: "Renewal scorecard: Worth keeping (+$100 net value).",
        url: "/dashboard/cards/gold",
        dedupeKey: "annual_fee:gold:2026-12-09",
      },
    ];

    const batched = batchDailyCandidates(list);
    expect(batched).not.toBeNull();
    expect(batched!.primary.kind).toBe("last_call");
    expect(batched!.pushMessage.title).toBe("Last call: $10 Uber Cash");
    expect(batched!.pushMessage.body).toContain("+2 more updates in Perks");
    expect(batched!.pushMessage.categoryId).toBe("credit_expiring");
    expect(batched!.pushMessage.data).toMatchObject({
      benefitId: "uber",
      periodKey: "2026-11",
      batchedCount: 3,
    });
  });
});

describe("buildDailyNotificationCandidates", () => {
  it("emits Day-1 resets, Monthly Wrapped recap, and 5% rotating activation on Oct 1", () => {
    const flex = baseCard({
      id: "flex",
      name: "Chase Freedom Flex",
      issuer: "Chase",
      templateKey: "chase-freedom-flex",
      annualFeeCents: 0,
      openedOn: "2023-01-01",
      offersCheckedAt: new Date("2026-09-28T12:00:00Z"),
    });
    const candidates = buildDailyNotificationCandidates(
      baseCtx({
        today: "2026-10-01",
        cards: [
          baseCard({ openedOn: "2024-02-01", offersCheckedAt: new Date("2026-09-29T12:00:00Z") }),
          flex,
        ],
        benefits: [baseBenefit()],
        usage: [{ benefitId: "uber", periodKey: "2026-09", usedCents: 1000 }],
        lastActiveAt: "2026-09-30",
      }),
    );

    const kinds = candidates.map((c) => c.kind);
    expect(kinds).toContain("reset");
    expect(kinds).toContain("monthly_recap");
    expect(kinds).toContain("rotating_5pct");
    expect(candidates.find((c) => c.kind === "reset")?.dedupeKey).toBe("reset:2026-10-01");
    expect(candidates.find((c) => c.kind === "monthly_recap")?.dedupeKey).toBe(
      "monthly_recap:2026-09",
    );
  });

  it("emits Last-48h rescue with iOS Lock Screen credit_expiring categoryId & action payload", () => {
    const candidates = buildDailyNotificationCandidates(
      baseCtx({
        today: "2026-11-29",
        cards: [
          baseCard({ openedOn: "2024-02-01", offersCheckedAt: new Date("2026-11-25T12:00:00Z") }),
        ],
        benefits: [baseBenefit()],
        usage: [],
      }),
    );

    const lastCall = candidates.find((c) => c.kind === "last_call");
    expect(lastCall).toBeDefined();
    expect(lastCall!.categoryId).toBe("credit_expiring");
    expect(lastCall!.data).toMatchObject({
      benefitId: "uber",
      periodKey: "2026-11",
      cardId: "gold",
    });
    expect(lastCall!.dedupeKey).toBe("last_call:2026-11-29");
  });

  it("emits 30-day annual fee scorecard, MSR pace/met, stale sync, card news, and win-back", () => {
    const candidates = buildDailyNotificationCandidates(
      baseCtx({
        today: "2026-11-15",
        cards: [
          baseCard({
            openedOn: "2024-11-25", // 10 days until annual fee!
            msrCents: 400_000,
            msrSpentCents: 250_000,
            msrDeadline: "2026-11-28", // 13 days left -> 14d bucket
            bonusText: "60,000 MR",
            offersCheckedAt: new Date("2026-10-15T12:00:00Z"), // 31 days stale
          }),
          baseCard({
            id: "csr",
            name: "Sapphire Reserve",
            issuer: "Chase",
            templateKey: "chase-sapphire-reserve",
            openedOn: "2026-08-01",
            msrCents: 500_000,
            msrSpentCents: 500_000,
            msrDeadline: "2026-12-01",
            bonusText: "100k UR",
            bonusReceivedOn: null,
            offersCheckedAt: new Date("2026-11-14T12:00:00Z"),
          }),
        ],
        benefits: [baseBenefit()],
        newsReleases: [
          {
            id: "rel-2026-11-10",
            date: "2026-11-10",
            title: "Amex Gold Refresh",
            summary: "Updated benefits",
            sourceLabel: "Doctor of Credit",
            items: [
              {
                id: "item-1",
                cardKey: "amex-gold",
                cardName: "Amex Gold",
                changeType: "benefit_added",
                headline: "New $50 Resy credit added",
                detail: "Details",
                sources: [],
              },
            ],
          },
        ],
        lastActiveAt: "2026-10-20", // 26 days inactive -> winback!
      }),
    );

    const byKind = new Map(candidates.map((c) => [c.kind, c]));
    expect(byKind.has("annual_fee")).toBe(true);
    expect(byKind.get("annual_fee")?.dedupeKey).toBe("annual_fee:gold:2026-11-25");
    expect(byKind.has("card_news")).toBe(true);
    expect(byKind.get("card_news")?.dedupeKey).toBe("card_news:rel-2026-11-10");
    expect(byKind.has("stale_sync")).toBe(true);
    expect(byKind.has("winback")).toBe(true);
    const msrAlerts = candidates.filter((c) => c.kind === "msr_pace");
    expect(msrAlerts.map((m) => m.dedupeKey)).toEqual([
      "msr_pace:gold:pace:14d",
      "msr_pace:csr:met",
    ]);
  });
});

describe("detectLeaderboardOvertakes", () => {
  it("detects friends strictly overtaken when actor climbs", () => {
    const before = [
      { userId: "alice", capturedCents: 5000 },
      { userId: "bob", capturedCents: 3000 },
      { userId: "me", capturedCents: 2000 },
    ];
    const after = [
      { userId: "alice", capturedCents: 5000 },
      { userId: "me", capturedCents: 4000 },
      { userId: "bob", capturedCents: 3000 },
    ];

    const events = detectLeaderboardOvertakes({
      actorUserId: "me",
      before,
      after,
      scope: "overall",
    });
    expect(events).toEqual([
      {
        targetUserId: "bob",
        scope: "overall",
        cardTemplateKey: null,
        cardName: null,
        actorNewRank: 2,
        actorCapturedCents: 4000,
      },
    ]);
  });

  it("emits no events when rank does not improve or captured does not increase", () => {
    const standings = [
      { userId: "me", capturedCents: 5000 },
      { userId: "bob", capturedCents: 3000 },
    ];
    expect(
      detectLeaderboardOvertakes({
        actorUserId: "me",
        before: standings,
        after: standings,
        scope: "overall",
      }),
    ).toEqual([]);
  });
});

describe("Expo push delivery helpers", () => {
  it("validates Expo push token format", () => {
    expect(isExpoPushToken("ExponentPushToken[abc123XYZ]")).toBe(true);
    expect(isExpoPushToken("ExpoPushToken[abc-123]")).toBe(true);
    expect(isExpoPushToken("not-a-token")).toBe(false);
  });

  it("sends Expo push payload with badge/categoryId/url and flags DeviceNotRegistered tokens", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        data: [
          { status: "ok", id: "ticket-1" },
          { status: "error", message: "stale", details: { error: "DeviceNotRegistered" } },
        ],
      }),
    })) as unknown as typeof fetch;

    const res = await sendExpoPushBatch(
      [
        { id: "tok-1", token: "ExponentPushToken[good1]" },
        { id: "tok-2", token: "ExponentPushToken[stale2]" },
      ],
      {
        title: "Last call: $10 Uber Cash",
        body: "Ends tomorrow",
        url: "/dashboard/cards/gold",
        categoryId: "credit_expiring",
        data: { benefitId: "uber", periodKey: "2026-11" },
      },
      { fetchImpl: fetchMock, badge: 3 },
    );

    expect(res).toEqual({ delivered: 1, invalidTokenIds: ["tok-2"] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = (fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[0]!;
    const sentBody = JSON.parse(init.body as string) as Array<Record<string, unknown>>;
    expect(sentBody).toHaveLength(2);
    expect(sentBody[0]).toMatchObject({
      to: "ExponentPushToken[good1]",
      title: "Last call: $10 Uber Cash",
      sound: "default",
      badge: 3,
      categoryId: "credit_expiring",
      data: {
        benefitId: "uber",
        periodKey: "2026-11",
        url: "/dashboard/cards/gold",
      },
    });
  });
});
