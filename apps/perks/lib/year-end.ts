import { CADENCE_LABEL, daysBetween, periodsPerYear } from "./periods";
import { buildStatuses, type BenefitRow, type BenefitStatus, type CardRow } from "./summary";

/**
 * The year-end checklist: what resets on December 31 and what to do about it.
 * Credits come from the user's own benefits; the notes below come from Doctor
 * of Credit's annual year-end checklist and are keyed to catalog cards.
 */
export const YEAR_END_SOURCE = {
  title: "Doctor of Credit: Year-End Credit Card Checklist for 2026",
  url: "https://www.doctorofcredit.com/year-end-credit-card-checklist-for-2026-travel-credits-spend-reset-application-strategy-more/",
};

/** The overview shows the checklist from November 1. */
export function inYearEndWindow(today: string): boolean {
  return Number(today.slice(5, 7)) >= 11;
}

export const yearEndOf = (today: string) => `${today.slice(0, 4)}-12-31`;

/** Unused credits that are gone after December 31: the period ends then, or the benefit does. */
export function expiringAtYearEnd(statuses: BenefitStatus[], today: string): BenefitStatus[] {
  const end = yearEndOf(today);
  return statuses
    .filter(
      (s) =>
        s.period &&
        s.benefit.tracked &&
        !s.done &&
        s.cadence !== "anniversary" &&
        s.cadence !== "quadrennial" &&
        s.deadline !== null &&
        s.deadline <= end,
    )
    .sort(
      (a, b) =>
        (a.deadline ?? "").localeCompare(b.deadline ?? "") ||
        b.remainingCents - a.remainingCents ||
        a.card.name.localeCompare(b.card.name),
    );
}

/** Unused cardmember-year credits: no year-end rush, they renew on the card's anniversary. */
export function anniversaryUnused(statuses: BenefitStatus[]): BenefitStatus[] {
  return statuses
    .filter((s) => s.cadence === "anniversary" && s.benefit.tracked && !s.done && s.period)
    .sort((a, b) => (a.deadline ?? "").localeCompare(b.deadline ?? ""));
}

/** Was the credit gone for good after this deadline, rather than renewing? */
export const endsForGood = (s: BenefitStatus) =>
  s.benefit.endsOn !== null && s.benefit.endsOn === s.deadline;

export type YearEndNote = {
  /** cap: earning limit that resets; goal: spend that unlocks a reward; change: something new next year; info: anything else. */
  kind: "cap" | "goal" | "change" | "info";
  text: string;
  /** Hide the note after this date. */
  until?: string;
};

export const YEAR_END_NOTES: Record<string, YearEndNote[]> = {
  "amex-blue-business-plus": [
    {
      kind: "cap",
      text: "2x everywhere on the first $50,000 a calendar year. The cap resets January 1.",
    },
  ],
  "amex-gold": [
    {
      kind: "cap",
      text: "4x at U.S. supermarkets on up to $25,000 a calendar year. Resets January 1.",
    },
  ],
  "amex-everyday": [
    {
      kind: "cap",
      text: "2x at U.S. supermarkets on up to $6,000 a calendar year. Resets January 1.",
    },
  ],
  "amex-platinum": [
    { kind: "cap", text: "5x on flights up to $500,000 a calendar year." },
    {
      kind: "goal",
      text: "$75,000 of spend in the calendar year adds two free Centurion Lounge guests.",
    },
    {
      kind: "info",
      text: "The airline fee credit counts by calendar year, not statement. Make sure charges post by December 31.",
    },
    {
      kind: "change",
      text: "From January 1, 2027, every Fine Hotels + Resorts and Hotel Collection booking needs a 2-night minimum.",
      until: "2027-01-31",
    },
  ],
  "amex-business-platinum": [
    {
      kind: "goal",
      text: "$75,000 in a calendar year adds two free Centurion Lounge guests; $250,000 unlocks a $1,200 Amex Travel flight credit.",
    },
    {
      kind: "info",
      text: "Dell is slow to ship, and the charge has to post by December 31. Check Amex Offers for Dell first. A further $1,000 credit unlocks after $5,000 at Dell in the calendar year.",
    },
    {
      kind: "change",
      text: "From January 1, 2027, every Fine Hotels + Resorts and Hotel Collection booking needs a 2-night minimum.",
      until: "2027-01-31",
    },
  ],
  "chase-sapphire-reserve": [
    {
      kind: "goal",
      text: "$75,000 in a calendar year unlocks Southwest status, a $500 Southwest credit, IHG Diamond, Hyatt Explorist and $250 for The Shops.",
    },
    {
      kind: "info",
      text: "The $300 travel credit renews on your card anniversary, so there's no year-end rush for it.",
    },
    {
      kind: "change",
      text: "The 2026-only $250 hotel credit expires December 31, 2026 and isn't slated to return.",
      until: "2026-12-31",
    },
  ],
  "chase-sapphire-preferred": [
    {
      kind: "change",
      text: "The one-time Apple TV benefit has to be activated by December 31, 2026.",
      until: "2026-12-31",
    },
  ],
  "chase-freedom": [
    {
      kind: "cap",
      text: "This quarter's 5% categories end December 31. Q1 2027 is grocery and streaming; activate in January.",
    },
    {
      kind: "change",
      text: "Chase is converting some original Freedom cards to Freedom Unlimited by November 20, 2026. Call to switch to Freedom Flex instead if you want to keep the 5% categories.",
      until: "2026-12-31",
    },
  ],
  "chase-freedom-flex": [
    {
      kind: "cap",
      text: "This quarter's 5% categories end December 31. Q1 2027 is grocery and streaming; activate in January.",
    },
  ],
  "chase-ink-business-preferred": [
    {
      kind: "info",
      text: "The $150,000 3x cap runs on your account year, not the calendar year.",
    },
  ],
  "chase-ink-business-cash": [
    { kind: "info", text: "The 5x and 2x caps run on your account year, not the calendar year." },
  ],
  "chase-hyatt": [
    {
      kind: "goal",
      text: "$15,000 in the calendar year earns a second free night. Finish now or start fresh January 1. Elite nights from spend (2 per $5,000) never reset.",
    },
  ],
  "chase-hyatt-business": [
    {
      kind: "goal",
      text: "5 elite nights per $10,000 resets with the calendar year. $50,000 earns 10% of redeemed points back for the rest of the year (up to 20,000).",
    },
  ],
  "chase-ihg-premier": [
    {
      kind: "info",
      text: "The free night follows your card anniversary. The $100 airline credit needs $250 of airfare in the calendar year.",
    },
    {
      kind: "change",
      text: "From 2027 the fourth award night is free only after $5,000 of spend in the calendar year.",
      until: "2027-01-31",
    },
  ],
  "chase-marriott-boundless": [
    {
      kind: "info",
      text: "Spend $250 directly with airlines by December 31 for this half's $50 credit. Another $50 runs January to June 2027.",
      until: "2026-12-31",
    },
  ],
  "chase-aeroplan": [
    {
      kind: "change",
      text: "Many Aeroplan card benefits change on January 1, 2027. Use this half's $50 Air Canada credit first.",
      until: "2027-01-31",
    },
  ],
  "capital-one-venture-x": [
    {
      kind: "info",
      text: "The $300 travel credit renews on your account anniversary, not January 1.",
    },
    { kind: "goal", text: "$75,000 in the calendar year adds Capital One Lounge guests." },
  ],
  "discover-it": [
    { kind: "cap", text: "This quarter's 5% categories end December 31. Activate Q1 in January." },
    {
      kind: "change",
      text: "More Discover accounts move to the Capital One app and website on January 18, 2027.",
      until: "2027-01-31",
    },
  ],
  "amex-business-gold": [
    {
      kind: "change",
      text: "From February 17, 2027, 4x on ads counts only with Meta, Google, Amazon, Microsoft, GoDaddy and Yelp, and wireless only with major carriers.",
      until: "2027-02-28",
    },
  ],
  "capital-one-venture-x-business": [
    {
      kind: "info",
      text: "The $300 travel credit renews on your account anniversary, not January 1.",
    },
  ],
  "citi-aadvantage-platinum-select": [
    {
      kind: "info",
      text: "The $20,000 flight-discount spend counts over your cardmember year (12 statements), not the calendar year.",
    },
    {
      kind: "change",
      text: "Many changes arrive January 24, 2027, including $100 a year in inflight credits and a $150 flight discount.",
      until: "2027-02-28",
    },
  ],
};

export function notesFor(templateKey: string | null | undefined, today: string): YearEndNote[] {
  return (templateKey ? (YEAR_END_NOTES[templateKey] ?? []) : []).filter(
    (n) => !n.until || today <= n.until,
  );
}

export type ApplyTip = {
  name: string;
  /** Matches a card the user already holds, by name or catalog key. */
  match: RegExp;
  text: string;
  until?: string;
};

/** Cards worth opening in December for a double dip on calendar-year credits. */
export const APPLY_NOW: ApplyTip[] = [
  {
    name: "Amex Platinum",
    match: /amex(?!.*(bus|biz)).*plat|^amex-platinum$/i,
    text: "Calendar-year credits (airline fee, CLEAR, hotel, Resy) can be used once this year and again from January, before the second annual fee. The fee usually posts about a month after approval.",
  },
  {
    name: "Amex Business Platinum",
    match: /amex.*(bus|biz).*plat|^amex-business-platinum$/i,
    text: "Same double dip: Dell, airline fee, CLEAR and hotel credits reset January 1.",
  },
  {
    name: "Citi Strata Elite",
    match: /strata elite/i,
    text: "The $300 hotel credit, $200 splurge credit and Admirals Club passes all reset January 1, so December approval can mean a triple dip.",
  },
  {
    name: "Bank of America Premium Rewards Elite",
    match: /premium rewards elite/i,
    text: "$300 airline incidental and $150 lifestyle credits reset with the calendar year.",
  },
  {
    name: "Southwest personal cards",
    match: /southwest/i,
    text: "Approved by December 2, 2026, the sign-up bonus still counts toward the Companion Pass. From 2027 sign-up bonuses no longer count.",
    until: "2026-12-02",
  },
];

/** Cards where a late-December application wastes credits. */
export const APPLY_LATER: ApplyTip[] = [
  {
    name: "Chase Sapphire Reserve",
    match: /sapphire reserve|^chase-sapphire-reserve$/i,
    text: "The dining and StubHub credits are split January–June and July–December. Applying at the end of December or June leaves no time to use the first half.",
  },
];

export function applyTips(
  tips: ApplyTip[],
  held: { name: string; templateKey: string | null }[],
  today: string,
): ApplyTip[] {
  return tips.filter(
    (t) =>
      (!t.until || today <= t.until) &&
      !held.some((c) => t.match.test(c.name) || (c.templateKey && t.match.test(c.templateKey))),
  );
}

export type Jan1ResetCadence = "annual" | "semiannual" | "quarterly" | "monthly";

const JAN1_CADENCE_ORDER: Record<Jan1ResetCadence, number> = {
  annual: 0,
  semiannual: 1,
  quarterly: 2,
  monthly: 3,
};

function isJan1ResetCadence(cadence: string): cadence is Jan1ResetCadence {
  return (
    cadence === "annual" ||
    cadence === "semiannual" ||
    cadence === "quarterly" ||
    cadence === "monthly"
  );
}

export type Jan1PreviewCredit = {
  benefitId: string;
  cardId: string;
  cardName: string;
  templateKey: string | null;
  issuer: string;
  benefitName: string;
  cadence: Jan1ResetCadence;
  cadenceLabel: string;
  periodLabel: string;
  amountCents: number;
  enrollRequired: boolean;
  enrolled: boolean;
  notes: string;
};

export type Jan1RetiringCredit = {
  benefitId: string;
  cardId: string;
  cardName: string;
  templateKey: string | null;
  issuer: string;
  benefitName: string;
  amountCents: number;
  endsOn: string;
};

export type Jan1AnniversaryCredit = {
  benefitId: string;
  cardId: string;
  cardName: string;
  templateKey: string | null;
  issuer: string;
  benefitName: string;
  amountCents: number;
  renewsOn: string | null;
};

export type Jan1ResetPreview = {
  nextYear: string;
  resetDate: string;
  daysUntilReset: number;
  totalUnlockingCents: number;
  fullYearCents: number;
  byCadence: Record<Jan1ResetCadence, { count: number; cents: number }>;
  credits: Jan1PreviewCredit[];
  retiring: Jan1RetiringCredit[];
  anniversaryNotResetting: Jan1AnniversaryCredit[];
  upcomingNotes: {
    cardId: string;
    cardName: string;
    templateKey: string | null;
    issuer: string;
    notes: YearEndNote[];
  }[];
};

/**
 * Simulates the upcoming January 1 reset against the user's open cards and
 * tracked benefits so they can preview fresh calendar-year credits, retiring
 * benefits, and next-year rule/cap changes in advance.
 */
export function buildJan1Preview(
  cards: CardRow[],
  benefits: BenefitRow[],
  today: string,
): Jan1ResetPreview {
  const nextYearNum = Number(today.slice(0, 4)) + 1;
  const nextYear = String(nextYearNum);
  const resetDate = `${nextYear}-01-01`;
  const daysUntilReset = daysBetween(today, resetDate);
  const openCards = cards.filter((c) => !c.closed);
  const openCardById = new Map(openCards.map((c) => [c.id, c]));

  const jan1Statuses = buildStatuses(openCards, benefits, [], resetDate);

  const byCadence: Record<Jan1ResetCadence, { count: number; cents: number }> = {
    annual: { count: 0, cents: 0 },
    semiannual: { count: 0, cents: 0 },
    quarterly: { count: 0, cents: 0 },
    monthly: { count: 0, cents: 0 },
  };

  const credits: Jan1PreviewCredit[] = [];
  let totalUnlockingCents = 0;
  let fullYearCents = 0;

  for (const s of jan1Statuses) {
    if (!s.benefit.tracked || !s.period) continue;
    if (!isJan1ResetCadence(s.cadence) || s.period.start !== resetDate) continue;

    byCadence[s.cadence].count += 1;
    byCadence[s.cadence].cents += s.benefit.amountCents;
    totalUnlockingCents += s.benefit.amountCents;
    fullYearCents += Math.round(s.benefit.amountCents * periodsPerYear(s.cadence));

    credits.push({
      benefitId: s.benefit.id,
      cardId: s.card.id,
      cardName: s.card.name,
      templateKey: s.card.templateKey ?? null,
      issuer: s.card.issuer ?? "",
      benefitName: s.benefit.name,
      cadence: s.cadence,
      cadenceLabel: CADENCE_LABEL[s.cadence],
      periodLabel: s.period.label,
      amountCents: s.benefit.amountCents,
      enrollRequired: s.benefit.enrollRequired,
      enrolled: s.benefit.enrolled,
      notes: s.benefit.notes,
    });
  }

  credits.sort(
    (a, b) =>
      JAN1_CADENCE_ORDER[a.cadence] - JAN1_CADENCE_ORDER[b.cadence] ||
      b.amountCents - a.amountCents ||
      a.cardName.localeCompare(b.cardName) ||
      a.benefitName.localeCompare(b.benefitName),
  );

  // Tracked benefits ending between today and Dec 31 that will NOT return on Jan 1.
  const retiring: Jan1RetiringCredit[] = benefits
    .filter((b) => {
      const card = openCardById.get(b.cardId);
      return Boolean(card && b.tracked && b.endsOn && b.endsOn >= today && b.endsOn < resetDate);
    })
    .map((b) => {
      const card = openCardById.get(b.cardId)!;
      return {
        benefitId: b.id,
        cardId: card.id,
        cardName: card.name,
        templateKey: card.templateKey ?? null,
        issuer: card.issuer ?? "",
        benefitName: b.name,
        amountCents: b.amountCents,
        endsOn: b.endsOn!,
      };
    })
    .sort((a, b) => b.amountCents - a.amountCents || a.cardName.localeCompare(b.cardName));

  // Tracked anniversary-year credits that remain on cardmember year rather than resetting Jan 1.
  const anniversaryNotResetting: Jan1AnniversaryCredit[] = jan1Statuses
    .filter((s) => s.benefit.tracked && s.cadence === "anniversary" && s.period)
    .map((s) => ({
      benefitId: s.benefit.id,
      cardId: s.card.id,
      cardName: s.card.name,
      templateKey: s.card.templateKey ?? null,
      issuer: s.card.issuer ?? "",
      benefitName: s.benefit.name,
      amountCents: s.benefit.amountCents,
      renewsOn: s.period?.end ?? null,
    }))
    .sort((a, b) => b.amountCents - a.amountCents || a.cardName.localeCompare(b.cardName));

  // Changes & cap resets relevant on/after Jan 1 of nextYear.
  const upcomingNotes = openCards
    .map((c) => ({
      cardId: c.id,
      cardName: c.name,
      templateKey: c.templateKey ?? null,
      issuer: c.issuer ?? "",
      notes: notesFor(c.templateKey, resetDate).filter(
        (n) => n.kind === "change" || n.kind === "cap" || n.kind === "goal",
      ),
    }))
    .filter((entry) => entry.notes.length > 0)
    .sort((a, b) => a.cardName.localeCompare(b.cardName));

  return {
    nextYear,
    resetDate,
    daysUntilReset,
    totalUnlockingCents,
    fullYearCents,
    byCadence,
    credits,
    retiring,
    anniversaryNotResetting,
    upcomingNotes,
  };
}
