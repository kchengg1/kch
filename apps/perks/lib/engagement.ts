/**
 * Pure engagement & notification math for Perks.
 *
 * Everything here operates on plain row shapes and YYYY-MM-DD date strings so
 * it can be unit-tested and reused across Server Components, mobile bootstrap,
 * and daily notification cron jobs without database or clock dependencies.
 */
import type {
  CardStyle,
  MobileCloseoutCredit,
  MobileMonthlyRecap,
  MobileStreakSummary,
  NotificationPrefs,
} from "@kch/perks-types";
import { cardStyle } from "./card-style";
import { getRotatingQuarterInfo } from "./earn";
import { currentPeriod, daysBetween, isCadence, todayIn, type Cadence } from "./periods";
import type { BenefitRow, BenefitStatus, CardRow, UsageRow } from "./summary";

export type EngagementUsageRow = UsageRow & {
  skipped?: boolean;
};

export type RotatingActivationAlert = {
  cardId: string;
  cardName: string;
  templateKey: string;
  quarterKey: string;
  quarterLabel: string;
  activationKey: string;
  description: string;
  /** "upcoming" on the 15th+ of Mar/Jun/Sep/Dec; "started" on days 1–7 of Jan/Apr/Jul/Oct. */
  phase: "upcoming" | "started";
};

export type DayOneResetCredit = {
  benefitId: string;
  cardId: string;
  cardName: string;
  cardStyle: CardStyle;
  benefitName: string;
  cadence: Exclude<Cadence, "perk">;
  periodKey: string;
  periodLabel: string;
  amountCents: number;
  enrollRequired: boolean;
  enrolled: boolean;
};

export type LastCallOfferInput = {
  id: string;
  cardId: string | null;
  merchant: string;
  details: string;
  valueCents: number | null;
  expiresOn: string | null;
  status: string;
};

export type LastCallCertInput = {
  id: string;
  cardId: string | null;
  title: string;
  valueCents: number;
  expiresOn: string | null;
  usedOn: string | null;
};

export type LastCallItem = {
  kind: "credit" | "offer" | "certificate";
  id: string;
  title: string;
  subtitle: string;
  cardId: string | null;
  cardName: string | null;
  cardStyle: CardStyle | null;
  valueCents: number;
  daysLeft: number;
  expiresOn: string;
  url: string;
  /** Present for kind === "credit" (supports Lock Screen MARK_CREDIT_USED action). */
  benefitId?: string;
  periodKey?: string;
};

export type MonthlyRecapParams = {
  cards: CardRow[];
  benefits: BenefitRow[];
  usage: EngagementUsageRow[];
  today: string;
  /** Optional explicit YYYY-MM month; defaults to the calendar month prior to `today`. */
  monthKey?: string;
  groupRank?: number | null;
  groupSize?: number;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  notifyExpiring: true,
  notifyResets: true,
  notifyGroup: true,
  notifyCardNews: true,
  notifyHourEt: 9,
  quietStartHour: 22,
  quietEndHour: 8,
};

/** Last 5 calendar days of the month trigger the Close-Out-the-Month ritual. */
export const CLOSEOUT_WINDOW_DAYS = 5;
/** First 7 calendar days of the month feature the prior month's Monthly Wrapped recap. */
export const MONTHLY_RECAP_WINDOW_DAYS = 7;
/** Days of inactivity before suggesting a win-back catch-up. */
export const WINBACK_INACTIVE_DAYS = 14;
/** Items expiring within <= 2 days (48 hours) qualify for Last-Call alerts. */
export const LAST_CALL_MAX_DAYS = 2;

const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MAX_STREAK_LOOKBACK_MONTHS = 60;

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const parseDate = (date: string) => date.split("-").map(Number) as [number, number, number];
const lastDayOfMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const monthKeyOf = (y: number, m: number) => `${y}-${pad(m)}`;
const usageKey = (benefitId: string, periodKey: string) => `${benefitId}|${periodKey}`;

function shiftMonth(y: number, m: number, delta: number): [number, number] {
  const total = y * 12 + (m - 1) + delta;
  return [Math.floor(total / 12), (total % 12) + 1];
}

function monthBounds(y: number, m: number): { key: string; start: string; end: string } {
  return {
    key: monthKeyOf(y, m),
    start: isoDate(y, m, 1),
    end: isoDate(y, m, lastDayOfMonth(y, m)),
  };
}

function parseMonthKey(monthKey: string): [number, number] {
  const [y, m] = monthKey.split("-").map(Number) as [number, number];
  return [y, m];
}

function indexEngagementUsage(usage: EngagementUsageRow[]): Map<string, EngagementUsageRow> {
  return new Map(usage.map((u) => [usageKey(u.benefitId, u.periodKey), u]));
}

function isSettled(benefit: BenefitRow, row: EngagementUsageRow | undefined): boolean {
  if (!row) return false;
  if (row.skipped) return true;
  return row.usedCents >= benefit.amountCents;
}

/** True during the first 7 days of the month when the prior-month recap is featured. */
export function isMonthlyRecapWindow(today: string): boolean {
  const [, , d] = parseDate(today);
  return d >= 1 && d <= MONTHLY_RECAP_WINDOW_DAYS;
}

/** Previous calendar month key ("YYYY-MM") relative to `today`. */
export function previousMonthKey(today: string): string {
  const [y, m] = parseDate(today);
  const [py, pm] = shiftMonth(y, m, -1);
  return monthKeyOf(py, pm);
}

/**
 * Computes the user's consecutive 100%-completed monthly credit streak,
 * current-month progress, and Close-Out-the-Month ritual state (last 5 days).
 *
 * A monthly credit counts as settled for a month when its usage row is either
 * explicitly skipped (`skipped === true`) or logged for at least `amountCents`.
 */
export function computeMonthlyStreak(
  cards: CardRow[],
  benefits: BenefitRow[],
  usage: EngagementUsageRow[],
  today: string,
): MobileStreakSummary {
  const openCards = cards.filter((c) => !c.closed);
  const cardById = new Map(openCards.map((c) => [c.id, c]));
  const usageByKey = indexEngagementUsage(usage);

  const monthlyBenefits = benefits.filter((b) => {
    const card = cardById.get(b.cardId);
    return Boolean(card && b.tracked && b.cadence === "monthly");
  });

  const [ty, tm, td] = parseDate(today);
  const currentBounds = monthBounds(ty, tm);
  const lastDay = lastDayOfMonth(ty, tm);
  const closeoutDaysLeft = Math.max(0, lastDay - td);
  const inCloseoutWindow = closeoutDaysLeft < CLOSEOUT_WINDOW_DAYS;

  // Current month active monthly credits (exclude benefits that already ended before today).
  const activeThisMonth = monthlyBenefits.filter((b) => !b.endsOn || b.endsOn >= today);
  const closeoutCredits: MobileCloseoutCredit[] = [];
  let thisMonthCapturedCount = 0;

  for (const b of activeThisMonth) {
    const row = usageByKey.get(usageKey(b.id, currentBounds.key));
    if (isSettled(b, row)) {
      thisMonthCapturedCount += 1;
      continue;
    }
    const card = cardById.get(b.cardId)!;
    const usedCents = Math.min(row?.usedCents ?? 0, b.amountCents);
    closeoutCredits.push({
      benefitId: b.id,
      cardId: card.id,
      cardName: card.name,
      cardStyle: cardStyle(card.templateKey, card.issuer),
      benefitName: b.name,
      periodKey: currentBounds.key,
      remainingCents: Math.max(0, b.amountCents - usedCents),
      amountCents: b.amountCents,
    });
  }

  closeoutCredits.sort(
    (a, b) =>
      b.remainingCents - a.remainingCents ||
      a.benefitName.localeCompare(b.benefitName) ||
      a.cardName.localeCompare(b.cardName),
  );

  const thisMonthTotalCount = activeThisMonth.length;
  const thisMonthComplete =
    thisMonthTotalCount > 0 && thisMonthCapturedCount === thisMonthTotalCount;
  const closeoutRemainingCents = closeoutCredits.reduce((sum, c) => sum + c.remainingCents, 0);

  if (monthlyBenefits.length === 0) {
    return {
      currentMonthlyStreak: 0,
      bestMonthlyStreak: 0,
      thisMonthCapturedCount: 0,
      thisMonthTotalCount: 0,
      thisMonthComplete: false,
      inCloseoutWindow,
      closeoutDaysLeft,
      closeoutRemainingCents: 0,
      closeoutCredits: [],
    };
  }

  // Determine how far back to evaluate past months (earliest monthly usage or card open date, capped).
  const monthlyBenefitIds = new Set(monthlyBenefits.map((b) => b.id));
  let earliestMonthKey: string | null = null;
  for (const u of usage) {
    if (!monthlyBenefitIds.has(u.benefitId) || !/^\d{4}-\d{2}$/.test(u.periodKey)) continue;
    if (u.periodKey >= currentBounds.key) continue;
    if (!earliestMonthKey || u.periodKey < earliestMonthKey) earliestMonthKey = u.periodKey;
  }

  // Evaluate past months newest -> oldest to build chronological completion flags.
  const pastResultsNewestFirst: boolean[] = [];
  for (let offset = 1; offset <= MAX_STREAK_LOOKBACK_MONTHS; offset += 1) {
    const [my, mm] = shiftMonth(ty, tm, -offset);
    const bounds = monthBounds(my, mm);
    if (earliestMonthKey && bounds.key < earliestMonthKey) break;
    if (!earliestMonthKey && offset > 1) break;

    const eligible = monthlyBenefits.filter((b) => {
      const card = cardById.get(b.cardId)!;
      if (b.endsOn && b.endsOn < bounds.start) return false;
      if (card.openedOn && card.openedOn > bounds.end) return false;
      return true;
    });

    if (eligible.length === 0) {
      pastResultsNewestFirst.push(false);
      continue;
    }

    const complete = eligible.every((b) =>
      isSettled(b, usageByKey.get(usageKey(b.id, bounds.key))),
    );
    pastResultsNewestFirst.push(complete);
  }

  let completedPastStreak = 0;
  for (const ok of pastResultsNewestFirst) {
    if (!ok) break;
    completedPastStreak += 1;
  }

  const currentMonthlyStreak = completedPastStreak + (thisMonthComplete ? 1 : 0);

  // Best streak across chronological history (oldest -> newest, plus current month if complete).
  const chronological = [...pastResultsNewestFirst].reverse();
  if (thisMonthComplete) chronological.push(true);

  let bestMonthlyStreak = 0;
  let running = 0;
  for (const ok of chronological) {
    if (ok) {
      running += 1;
      if (running > bestMonthlyStreak) bestMonthlyStreak = running;
    } else {
      running = 0;
    }
  }
  bestMonthlyStreak = Math.max(bestMonthlyStreak, currentMonthlyStreak);

  return {
    currentMonthlyStreak,
    bestMonthlyStreak,
    thisMonthCapturedCount,
    thisMonthTotalCount,
    thisMonthComplete,
    inCloseoutWindow,
    closeoutDaysLeft,
    closeoutRemainingCents,
    closeoutCredits,
  };
}

/**
 * Builds the prior-month (or explicit `monthKey`) "Monthly Wrapped" recap:
 * captured dollars, available dollars, capture %, credits used count, top card,
 * and group rank/size.
 *
 * Includes monthly credits for that month plus any quarterly, semiannual, or
 * annual credits whose period ended in that month. Returns null when there are
 * no tracked credits or captured usage for the month.
 */
export function buildMonthlyRecap(params: MonthlyRecapParams): MobileMonthlyRecap | null {
  const { cards, benefits, usage, today, groupRank = null, groupSize = 0 } = params;
  const targetKey = params.monthKey ?? previousMonthKey(today);
  const [my, mm] = parseMonthKey(targetKey);
  const bounds = monthBounds(my, mm);
  const monthLabel = `${FULL_MONTHS[mm - 1] ?? ""} ${my}`.trim();

  const openCards = cards.filter((c) => !c.closed);
  const cardById = new Map(openCards.map((c) => [c.id, c]));
  const usageByKey = indexEngagementUsage(usage);

  let availableCents = 0;
  let capturedCents = 0;
  let creditsUsedCount = 0;
  const capturedByCard = new Map<string, { name: string; cents: number }>();

  for (const b of benefits) {
    const card = cardById.get(b.cardId);
    if (!card || !isCadence(b.cadence) || b.cadence === "perk") continue;
    if (b.endsOn && b.endsOn < bounds.start) continue;
    if (card.openedOn && card.openedOn > bounds.end) continue;

    // Determine whether this benefit has a period closing in `targetKey`.
    let periodKey: string | null = null;
    if (b.cadence === "monthly") {
      periodKey = bounds.key;
    } else if (b.cadence === "quarterly" && mm % 3 === 0) {
      periodKey = `${my}-Q${mm / 3}`;
    } else if (b.cadence === "semiannual" && (mm === 6 || mm === 12)) {
      periodKey = `${my}-H${mm === 6 ? 1 : 2}`;
    } else if (b.cadence === "annual" && mm === 12) {
      periodKey = `${my}`;
    }

    if (!periodKey) continue;

    if (b.tracked && b.amountCents > 0) {
      availableCents += b.amountCents;
    }

    const row = usageByKey.get(usageKey(b.id, periodKey));
    const usedCents = row ? Math.min(row.usedCents, b.amountCents) : 0;
    if (usedCents > 0) {
      capturedCents += usedCents;
      creditsUsedCount += 1;
      const existing = capturedByCard.get(card.id);
      capturedByCard.set(card.id, {
        name: card.name,
        cents: (existing?.cents ?? 0) + usedCents,
      });
    }
  }

  if (availableCents === 0 && capturedCents === 0) return null;

  const capturePct =
    availableCents > 0
      ? Math.min(100, Math.round((capturedCents / availableCents) * 100))
      : capturedCents > 0
        ? 100
        : 0;

  let topCardName: string | null = null;
  let topCardCents = 0;
  for (const entry of capturedByCard.values()) {
    if (
      entry.cents > topCardCents ||
      (entry.cents === topCardCents &&
        entry.cents > 0 &&
        topCardName !== null &&
        entry.name.localeCompare(topCardName) < 0)
    ) {
      topCardName = entry.name;
      topCardCents = entry.cents;
    }
  }

  return {
    monthKey: targetKey,
    monthLabel,
    capturedCents,
    availableCents,
    capturePct,
    creditsUsedCount,
    groupRank,
    groupSize,
    topCardName,
    topCardCents,
  };
}

/**
 * Checks open rotating 5% cards (Chase Freedom Flex, Chase Freedom, Discover it)
 * for unactivated quarterly bonus categories:
 * - On the 15th+ of Mar / Jun / Sep / Dec: next quarter's activation is open (`phase: "upcoming"`).
 * - On days 1–7 of Jan / Apr / Jul / Oct: current quarter just started (`phase: "started"`).
 */
export function rotatingActivationAlert(
  cards: CardRow[],
  rotatingActivations: Record<string, boolean> | Set<string> | null | undefined,
  today: string,
): RotatingActivationAlert[] {
  const [y, m, d] = parseDate(today);

  let targetDate: string | null = null;
  let phase: "upcoming" | "started" | null = null;

  if ((m === 3 || m === 6 || m === 9 || m === 12) && d >= 15) {
    const [ny, nm] = shiftMonth(y, m, 1);
    targetDate = isoDate(ny, nm, 1);
    phase = "upcoming";
  } else if ((m === 1 || m === 4 || m === 7 || m === 10) && d >= 1 && d <= 7) {
    targetDate = today;
    phase = "started";
  }

  if (!targetDate || !phase) return [];

  const isActivated = (key: string) => {
    if (!rotatingActivations) return false;
    return rotatingActivations instanceof Set
      ? rotatingActivations.has(key)
      : Boolean(rotatingActivations[key]);
  };

  const seenKeys = new Set<string>();
  const alerts: RotatingActivationAlert[] = [];

  for (const card of cards) {
    if (card.closed || !card.templateKey) continue;
    const info = getRotatingQuarterInfo(card.templateKey, targetDate);
    if (!info) continue;
    if (seenKeys.has(info.activationKey)) continue;
    if (isActivated(info.activationKey)) continue;

    seenKeys.add(info.activationKey);
    alerts.push({
      cardId: card.id,
      cardName: card.name,
      templateKey: card.templateKey,
      quarterKey: info.quarterKey,
      quarterLabel: info.quarterLabel,
      activationKey: info.activationKey,
      description: info.description,
      phase,
    });
  }

  return alerts;
}

/** Whole calendar days since `lastActiveAt` relative to `today` (YYYY-MM-DD, America/New_York). */
export function daysSinceLastActive(
  lastActiveAt: Date | string | null | undefined,
  today: string,
  timeZone = "America/New_York",
): number | null {
  if (!lastActiveAt) return null;
  let activeDate: string;
  if (typeof lastActiveAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(lastActiveAt)) {
    activeDate = lastActiveAt;
  } else {
    const parsed = lastActiveAt instanceof Date ? lastActiveAt : new Date(lastActiveAt);
    if (Number.isNaN(parsed.getTime())) return null;
    activeDate = todayIn(timeZone, parsed);
  }
  return Math.max(0, daysBetween(activeDate, today));
}

/**
 * True when the user has been inactive for >= 14 days (configurable) and has
 * actionable value waiting (unused credits or expiring offers).
 */
export function isWinbackEligible(
  lastActiveAt: Date | string | null | undefined,
  today: string,
  unusedCreditsCount: number,
  expiringOffersCount: number,
  minInactiveDays = WINBACK_INACTIVE_DAYS,
): boolean {
  const days = daysSinceLastActive(lastActiveAt, today);
  if (days === null || days < minInactiveDays) return false;
  return unusedCreditsCount > 0 || expiringOffersCount > 0;
}

/**
 * Returns true if `hourEt` (0–23) falls within `[quietStartHour, quietEndHour)`.
 * Cleanly supports overnight windows such as 22 -> 8. When start === end,
 * quiet hours are disabled and this returns false.
 */
export function isInQuietHours(
  hourEt: number,
  quietStartHour: number,
  quietEndHour: number,
): boolean {
  const norm = (h: number) => ((Math.floor(h) % 24) + 24) % 24;
  const hour = norm(hourEt);
  const start = norm(quietStartHour);
  const end = norm(quietEndHour);
  if (start === end) return false;
  if (start < end) return hour >= start && hour < end;
  return hour >= start || hour < end;
}

/** Current hour (0–23) in the given IANA time zone. */
export function currentHourIn(timeZone = "America/New_York", now: Date = new Date()): number {
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(now);
  const parsed = Number(formatted);
  return Number.isNaN(parsed) ? 0 : parsed % 24;
}

/**
 * Lists tracked credits unlocking today: 1st of month, quarter, half-year,
 * calendar year, 4-year block, or cardmember anniversary.
 */
export function dayOneResetCredits(
  cards: CardRow[],
  benefits: BenefitRow[],
  today: string,
): DayOneResetCredit[] {
  const cardById = new Map(cards.filter((c) => !c.closed).map((c) => [c.id, c]));
  const out: DayOneResetCredit[] = [];

  for (const b of benefits) {
    const card = cardById.get(b.cardId);
    if (!card || !b.tracked || !isCadence(b.cadence) || b.cadence === "perk") continue;
    if (b.endsOn && b.endsOn < today) continue;

    const period = currentPeriod(b.cadence, today, card.openedOn);
    if (!period || period.start !== today) continue;

    out.push({
      benefitId: b.id,
      cardId: card.id,
      cardName: card.name,
      cardStyle: cardStyle(card.templateKey, card.issuer),
      benefitName: b.name,
      cadence: b.cadence,
      periodKey: period.key,
      periodLabel: period.label,
      amountCents: b.amountCents,
      enrollRequired: b.enrollRequired,
      enrolled: b.enrolled,
    });
  }

  return out.sort(
    (a, b) =>
      b.amountCents - a.amountCents ||
      a.cardName.localeCompare(b.cardName) ||
      a.benefitName.localeCompare(b.benefitName),
  );
}

/**
 * Collects actionable credits, live offers, and unused certificates expiring
 * within 48 hours (`daysLeft <= 2`, which also covers the last 2 days of any month).
 */
export function lastCallItems(
  statuses: (BenefitStatus & { skipped?: boolean })[],
  offers: LastCallOfferInput[],
  certs: LastCallCertInput[],
  cards: CardRow[],
  today: string,
): LastCallItem[] {
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const items: LastCallItem[] = [];

  for (const s of statuses) {
    if (!s.period || !s.benefit.tracked || s.done || s.skipped) continue;
    if (s.daysLeft === null || s.daysLeft < 0 || s.daysLeft > LAST_CALL_MAX_DAYS) continue;
    if (!s.deadline) continue;

    items.push({
      kind: "credit",
      id: `credit:${s.benefit.id}:${s.period.key}`,
      title: s.benefit.name,
      subtitle: s.card.name,
      cardId: s.card.id,
      cardName: s.card.name,
      cardStyle: cardStyle(s.card.templateKey, s.card.issuer),
      valueCents: s.remainingCents,
      daysLeft: s.daysLeft,
      expiresOn: s.deadline,
      url: `/dashboard/cards/${s.card.id}`,
      benefitId: s.benefit.id,
      periodKey: s.period.key,
    });
  }

  for (const o of offers) {
    if (o.status !== "available" && o.status !== "added") continue;
    if (!o.expiresOn) continue;
    const daysLeft = daysBetween(today, o.expiresOn);
    if (daysLeft < 0 || daysLeft > LAST_CALL_MAX_DAYS) continue;

    const card = o.cardId ? (cardById.get(o.cardId) ?? null) : null;
    items.push({
      kind: "offer",
      id: `offer:${o.id}`,
      title: o.merchant,
      subtitle: o.details || (card ? card.name : "Card offer"),
      cardId: card?.id ?? o.cardId,
      cardName: card?.name ?? null,
      cardStyle: card ? cardStyle(card.templateKey, card.issuer) : null,
      valueCents: o.valueCents ?? 0,
      daysLeft,
      expiresOn: o.expiresOn,
      url: "/dashboard/offers",
    });
  }

  for (const c of certs) {
    if (c.usedOn || !c.expiresOn) continue;
    const daysLeft = daysBetween(today, c.expiresOn);
    if (daysLeft < 0 || daysLeft > LAST_CALL_MAX_DAYS) continue;

    const card = c.cardId ? (cardById.get(c.cardId) ?? null) : null;
    items.push({
      kind: "certificate",
      id: `cert:${c.id}`,
      title: c.title,
      subtitle: card ? card.name : "Certificate",
      cardId: card?.id ?? c.cardId,
      cardName: card?.name ?? null,
      cardStyle: card ? cardStyle(card.templateKey, card.issuer) : null,
      valueCents: c.valueCents,
      daysLeft,
      expiresOn: c.expiresOn,
      url: "/dashboard/points",
    });
  }

  return items.sort(
    (a, b) =>
      a.daysLeft - b.daysLeft || b.valueCents - a.valueCents || a.title.localeCompare(b.title),
  );
}
