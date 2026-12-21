import type { MobileBootstrap, MobileCard } from "../types";

export type WalletSortKey = "net" | "fee" | "renewal";

export type MonthlyCapturePoint = {
  monthIndex: number; // 0..11
  initial: string;
  label: string;
  valueCents: number;
  isFuture: boolean;
};

export type MonthlyCaptureSeries = {
  points: MonthlyCapturePoint[];
  projectedPoints: MonthlyCapturePoint[];
  currentMonthIndex: number;
  breakEvenMonth: string | null;
};

export type ValueCategoryKey = "Travel" | "Dining" | "Entertainment" | "Shopping";

export type ValueCategorySlice = {
  key: ValueCategoryKey;
  color: string;
  amountCents: number;
  pct: number;
  topCardName: string | null;
};

export type CardVerdictInfo = {
  label: "Keep" | "Even" | "Check" | "No fee";
  tone: "green" | "neutral" | "amber";
  netCents: number;
  roiPct: number | null;
};

const MONTH_INITIALS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export const CATEGORY_COLORS: Record<ValueCategoryKey, string> = {
  Travel: "#257de0",
  Dining: "#f47230",
  Entertainment: "#00b894",
  Shopping: "#f2a600",
};

const CATEGORY_ORDER: ValueCategoryKey[] = ["Travel", "Dining", "Entertainment", "Shopping"];

function parseMonthIndex(isoDate: string): number {
  const m = Number(isoDate.slice(5, 7));
  if (!Number.isFinite(m) || m < 1 || m > 12) return 11;
  return m - 1;
}

/**
 * Derives a cumulative 12-month capture series for the current calendar year from logged
 * benefit periods + portfolio P&L extras, plus a projected year-end trajectory.
 */
export function buildMonthlyCaptureSeries(data: MobileBootstrap): MonthlyCaptureSeries {
  const year = data.today.slice(0, 4);
  const currentMonthIndex = parseMonthIndex(data.today);
  const monthlyAdditions = new Array<number>(12).fill(0);

  let loggedCreditsSum = 0;
  for (const card of data.cards) {
    for (const benefit of card.benefits) {
      for (const period of benefit.periods) {
        if (period.usedCents <= 0) continue;
        const periodYear = period.start.slice(0, 4);
        if (periodYear !== year && !period.current) continue;
        const mIdx = Math.min(currentMonthIndex, parseMonthIndex(period.start));
        monthlyAdditions[mIdx] += period.usedCents;
        loggedCreditsSum += period.usedCents;
      }
    }
  }

  const targetTotalCents = Math.max(data.overview.pnl.totalValueCents, data.overview.capturedCents);
  const extraCents = Math.max(0, targetTotalCents - loggedCreditsSum);

  if (extraCents > 0) {
    // Spread non-period P&L value (offers, certs, bonuses, retention) smoothly across elapsed months.
    const elapsedMonths = currentMonthIndex + 1;
    const perMonth = Math.floor(extraCents / elapsedMonths);
    let remainder = extraCents - perMonth * elapsedMonths;
    for (let i = 0; i <= currentMonthIndex; i++) {
      monthlyAdditions[i] += perMonth + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
    }
  } else if (loggedCreditsSum > targetTotalCents && targetTotalCents > 0 && loggedCreditsSum > 0) {
    // Normalize down proportionally if logged period sum exceeds headline total.
    const ratio = targetTotalCents / loggedCreditsSum;
    let running = 0;
    for (let i = 0; i <= currentMonthIndex; i++) {
      if (i === currentMonthIndex) {
        monthlyAdditions[i] = Math.max(0, targetTotalCents - running);
      } else {
        monthlyAdditions[i] = Math.round(monthlyAdditions[i] * ratio);
        running += monthlyAdditions[i];
      }
    }
  }

  const points: MonthlyCapturePoint[] = [];
  let cumulative = 0;
  for (let i = 0; i < 12; i++) {
    if (i <= currentMonthIndex) {
      cumulative += monthlyAdditions[i];
    }
    points.push({
      monthIndex: i,
      initial: MONTH_INITIALS[i] ?? "",
      label: MONTH_LABELS[i] ?? "",
      valueCents: i <= currentMonthIndex ? cumulative : cumulative,
      isFuture: i > currentMonthIndex,
    });
  }

  // Projected series adds remaining open expiring credits smoothly into the remaining months.
  const openSoonCents = data.overview.soon.reduce(
    (sum, s) => sum + Math.max(0, s.remainingCents),
    0,
  );
  const openExtraCents = Math.max(data.overview.expiringThisMonthCents, openSoonCents);
  const remainingMonths = Math.max(1, 12 - currentMonthIndex);
  const projectedPoints: MonthlyCapturePoint[] = points.map((pt, idx) => {
    if (idx < currentMonthIndex) return pt;
    const step = idx - currentMonthIndex + 1;
    const boost = Math.round((openExtraCents * step) / remainingMonths);
    return {
      ...pt,
      valueCents: pt.valueCents + boost,
    };
  });

  const feesCents = data.overview.pnl.annualFeesCents || data.overview.annualFeesCents;
  let breakEvenMonth: string | null = null;
  if (feesCents > 0) {
    const crossed = points.find((pt) => !pt.isFuture && pt.valueCents >= feesCents);
    if (crossed) {
      breakEvenMonth = crossed.label;
    }
  }

  return {
    points,
    projectedPoints,
    currentMonthIndex,
    breakEvenMonth,
  };
}

export function classifyBenefitCategory(name: string, notes = ""): ValueCategoryKey {
  const hay = `${name} ${notes}`.toLowerCase();
  if (
    /(airline|flight|hotel|resort|travel|uber|lyft|clear|global entry|tsa|nexus|lounge|hilton|marriott|hyatt|delta|united|alaska|southwest|jetblue|airfare|baggage|companion|free night|parking|transit)/.test(
      hay,
    )
  ) {
    return "Travel";
  }
  if (
    /(dining|restaurant|resy|dunkin|grubhub|doordash|instacart|postmates|seamless|food|coffee|cheesecake|shake shack|goldbelly|wine|meal|grocery|supermarket)/.test(
      hay,
    )
  ) {
    return "Dining";
  }
  if (
    /(stream|entertain|disney|hulu|espn|peacock|nytimes|new york times|wsj|audible|sirius|spotify|apple tv|apple music|paramount|netflix|max|equinox|soulcycle|peloton|fitness|gym|stubhub|vivid|ticket)/.test(
      hay,
    )
  ) {
    return "Entertainment";
  }
  return "Shopping";
}

/**
 * Classifies captured 2026 value into the 4 Perks categories in canonical color order:
 * Travel (#257de0), Dining (#f47230), Entertainment (#00b894), Shopping (#f2a600).
 */
export function buildCategoryBreakdown(data: MobileBootstrap): ValueCategorySlice[] {
  const totals: Record<ValueCategoryKey, number> = {
    Travel: 0,
    Dining: 0,
    Entertainment: 0,
    Shopping: 0,
  };
  const byCard: Record<ValueCategoryKey, Map<string, number>> = {
    Travel: new Map(),
    Dining: new Map(),
    Entertainment: new Map(),
    Shopping: new Map(),
  };

  const add = (cat: ValueCategoryKey, cents: number, cardName?: string) => {
    if (cents <= 0) return;
    totals[cat] += cents;
    if (cardName) {
      byCard[cat].set(cardName, (byCard[cat].get(cardName) ?? 0) + cents);
    }
  };

  const year = data.today.slice(0, 4);
  for (const card of data.cards) {
    for (const benefit of card.benefits) {
      const cat = classifyBenefitCategory(benefit.name, benefit.notes);
      for (const period of benefit.periods) {
        if (period.usedCents <= 0) continue;
        if (period.start.slice(0, 4) !== year && !period.current) continue;
        add(cat, period.usedCents, card.name);
      }
    }
  }

  // Fold certificates into Travel and offers into Shopping if not already represented.
  if (data.overview.pnl.certificatesCents > 0) {
    add("Travel", data.overview.pnl.certificatesCents);
  }
  if (data.overview.pnl.offersCents > 0) {
    add("Shopping", data.overview.pnl.offersCents);
  }

  const grandTotal = CATEGORY_ORDER.reduce((sum, key) => sum + totals[key], 0);

  return CATEGORY_ORDER.map((key) => {
    const amountCents = totals[key];
    const pct = grandTotal > 0 ? Math.round((amountCents / grandTotal) * 100) : 0;
    let topCardName: string | null = null;
    let bestCents = 0;
    for (const [name, cents] of byCard[key].entries()) {
      if (cents > bestCents) {
        bestCents = cents;
        topCardName = name;
      }
    }
    return {
      key,
      color: CATEGORY_COLORS[key],
      amountCents,
      pct,
      topCardName,
    };
  });
}

export function getCardVerdict(card: MobileCard): CardVerdictInfo {
  const netCents = card.renewal ? card.renewal.netCents : card.capturedCents - card.annualFeeCents;
  const roiPct =
    card.annualFeeCents > 0 ? Math.round((netCents / card.annualFeeCents) * 100) : null;

  if (card.annualFeeCents <= 0) {
    return { label: "No fee", tone: "neutral", netCents, roiPct };
  }
  if (card.renewal) {
    if (card.renewal.verdict === "keep") {
      return { label: "Keep", tone: "green", netCents, roiPct };
    }
    if (card.renewal.verdict === "downgrade") {
      return { label: "Check", tone: "amber", netCents, roiPct };
    }
  }
  if (netCents > 0) {
    return { label: "Keep", tone: "green", netCents, roiPct };
  }
  if (netCents === 0) {
    return { label: "Even", tone: "neutral", netCents, roiPct };
  }
  return { label: "Check", tone: "amber", netCents, roiPct };
}

export function sortWalletCards(cards: MobileCard[], sort: WalletSortKey): MobileCard[] {
  return [...cards].sort((a, b) => {
    if (sort === "fee") {
      return b.annualFeeCents - a.annualFeeCents || b.capturedCents - a.capturedCents;
    }
    if (sort === "renewal") {
      const aDays = a.renewal?.daysUntilFee ?? (a.nextFeeOn ? 365 : 9999);
      const bDays = b.renewal?.daysUntilFee ?? (b.nextFeeOn ? 365 : 9999);
      if (aDays !== bDays) return aDays - bDays;
      if (a.nextFeeOn && b.nextFeeOn) return a.nextFeeOn.localeCompare(b.nextFeeOn);
      return b.annualFeeCents - a.annualFeeCents;
    }
    const aNet = a.renewal ? a.renewal.netCents : a.capturedCents - a.annualFeeCents;
    const bNet = b.renewal ? b.renewal.netCents : b.capturedCents - b.annualFeeCents;
    return bNet - aNet || b.capturedCents - a.capturedCents;
  });
}
