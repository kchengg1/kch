import {
  currentPeriod,
  daysBetween,
  isCadence,
  nextAnniversary,
  periodsPerYear,
  periodsThisYear,
  type Cadence,
  type Period,
} from "./periods";

/** Minimal row shapes, so this module stays free of database imports. */
export type CardRow = {
  id: string;
  name: string;
  annualFeeCents: number;
  openedOn: string | null;
  closed: boolean;
  templateKey?: string | null;
  issuer?: string;
};
export type BenefitRow = {
  id: string;
  cardId: string;
  name: string;
  cadence: string;
  amountCents: number;
  notes: string;
  enrollRequired: boolean;
  enrolled: boolean;
  tracked: boolean;
  endsOn: string | null;
  sortOrder: number;
};
export type UsageRow = {
  benefitId: string;
  periodKey: string;
  usedCents: number;
  skipped?: boolean;
};

export type BenefitStatus = {
  benefit: BenefitRow;
  card: CardRow;
  cadence: Cadence;
  /** Null for ongoing perks, which have nothing to use up. */
  period: Period | null;
  usedCents: number;
  remainingCents: number;
  /** Fully used, skipped, or ticked off for reminders that carry no dollar amount. */
  done: boolean;
  /** True when the owner explicitly skipped this period rather than using it. */
  skipped?: boolean;
  /** Days until the period (or the benefit itself) ends, counting today as 0. */
  daysLeft: number | null;
  deadline: string | null;
};

export type CardSummary<C extends CardRow = CardRow> = {
  card: C;
  /** Value of tracked credits over a full year. */
  availableCents: number;
  /** Logged this calendar year (current card year for anniversary credits). */
  capturedCents: number;
  nextFeeOn: string | null;
};

const usageKey = (benefitId: string, periodKey: string) => `${benefitId}|${periodKey}`;

export function indexUsage(usage: UsageRow[]): Map<string, number> {
  return new Map(usage.map((u) => [usageKey(u.benefitId, u.periodKey), u.usedCents]));
}

export function indexSkipped(usage: UsageRow[]): Set<string> {
  return new Set(usage.filter((u) => u.skipped).map((u) => usageKey(u.benefitId, u.periodKey)));
}

export function usedIn(index: Map<string, number>, benefitId: string, periodKey: string) {
  return index.get(usageKey(benefitId, periodKey));
}

export function isSkippedIn(skipped: Set<string>, benefitId: string, periodKey: string): boolean {
  return skipped.has(usageKey(benefitId, periodKey));
}

/** Where every benefit on an open card stands today. */
export function buildStatuses(
  cards: CardRow[],
  benefits: BenefitRow[],
  usage: UsageRow[],
  today: string,
): BenefitStatus[] {
  const cardById = new Map(cards.filter((c) => !c.closed).map((c) => [c.id, c]));
  const index = indexUsage(usage);
  const skippedIndex = indexSkipped(usage);
  const out: BenefitStatus[] = [];
  for (const benefit of benefits) {
    const card = cardById.get(benefit.cardId);
    if (!card || !isCadence(benefit.cadence)) continue;
    if (benefit.endsOn && benefit.endsOn < today) continue;
    const period = currentPeriod(benefit.cadence, today, card.openedOn);
    const logged = period ? usedIn(index, benefit.id, period.key) : undefined;
    const skipped = period ? isSkippedIn(skippedIndex, benefit.id, period.key) : false;
    const usedCents = Math.min(logged ?? 0, benefit.amountCents);
    const deadline =
      period && benefit.endsOn && benefit.endsOn < period.end
        ? benefit.endsOn
        : (period?.end ?? null);
    out.push({
      benefit,
      card,
      cadence: benefit.cadence,
      period,
      usedCents,
      remainingCents: skipped ? 0 : benefit.amountCents - usedCents,
      done: skipped || (logged !== undefined && logged >= benefit.amountCents),
      ...(skipped ? { skipped: true } : {}),
      daysLeft: deadline ? daysBetween(today, deadline) : null,
      deadline,
    });
  }
  return out;
}

/** Benefits that still need action, soonest deadline first. */
export function actionable(statuses: BenefitStatus[]): BenefitStatus[] {
  return statuses
    .filter((s) => s.period && s.benefit.tracked && !s.done)
    .sort(
      (a, b) =>
        (a.daysLeft ?? 0) - (b.daysLeft ?? 0) ||
        b.remainingCents - a.remainingCents ||
        a.benefit.name.localeCompare(b.benefit.name),
    );
}

export function summarizeCards<C extends CardRow>(
  cards: C[],
  benefits: BenefitRow[],
  usage: UsageRow[],
  today: string,
): CardSummary<C>[] {
  const index = indexUsage(usage);
  return cards
    .filter((c) => !c.closed)
    .map((card) => {
      let availableCents = 0;
      let capturedCents = 0;
      for (const b of benefits) {
        if (b.cardId !== card.id || !isCadence(b.cadence)) continue;
        const expired = Boolean(b.endsOn && b.endsOn < today);
        for (const p of periodsThisYear(b.cadence, today, card.openedOn)) {
          capturedCents += Math.min(usedIn(index, b.id, p.key) ?? 0, b.amountCents);
        }
        if (b.tracked && !expired) {
          // A four-year credit counts in full: it is either available now or already used.
          availableCents += Math.round(
            b.amountCents *
              Math.max(periodsPerYear(b.cadence), b.cadence === "quadrennial" ? 1 : 0),
          );
        }
      }
      return {
        card,
        availableCents,
        capturedCents,
        nextFeeOn:
          card.openedOn && card.annualFeeCents > 0 ? nextAnniversary(card.openedOn, today) : null,
      };
    });
}

/** Annual fees within this window are treated as coming up soon. */
export const UPCOMING_FEE_SOON_DAYS = 60;

/**
 * Chronological ordering for upcoming annual fees: dated cards soonest first,
 * followed by annual-fee cards without an opened date, breaking ties by fee
 * (highest first) then card name.
 */
export function compareUpcomingFees(
  a: { nextFeeOn: string | null; annualFeeCents: number; name: string },
  b: { nextFeeOn: string | null; annualFeeCents: number; name: string },
): number {
  if (a.nextFeeOn && b.nextFeeOn) {
    return (
      a.nextFeeOn.localeCompare(b.nextFeeOn) ||
      b.annualFeeCents - a.annualFeeCents ||
      a.name.localeCompare(b.name)
    );
  }
  if (a.nextFeeOn) return -1;
  if (b.nextFeeOn) return 1;
  return b.annualFeeCents - a.annualFeeCents || a.name.localeCompare(b.name);
}

/**
 * How many rows to surface before the "Show more" toggle:
 * 1 when exactly one fee is due within the soon window, otherwise up to 2.
 */
export function featuredFeeCount(
  items: readonly { daysUntilFee: number | null }[],
  soonDays: number = UPCOMING_FEE_SOON_DAYS,
): number {
  if (items.length <= 1) return items.length;
  const soonCount = items.filter(
    (i) => i.daysUntilFee !== null && i.daysUntilFee <= soonDays,
  ).length;
  return soonCount === 1 ? 1 : Math.min(2, items.length);
}
