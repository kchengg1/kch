import type { MobileBootstrap } from "../types";

export type PerksWidgetCreditItem = {
  id: string;
  name: string;
  cardName: string;
  leftCents: number;
  daysLeft: number;
};

export type PerksWidgetSnapshot = {
  monthLabel: string;
  remainingCents: number;
  remainingCount: number;
  streakMonths: number;
  updatedAt: string;
  topCredits: PerksWidgetCreditItem[];
};

const MONTH_NAMES = [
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

function formatMonthLabel(isoDate: string): string {
  const parts = isoDate.split("-");
  const monthIdx = Number(parts[1]) - 1;
  if (monthIdx >= 0 && monthIdx <= 11) {
    return MONTH_NAMES[monthIdx] ?? "This month";
  }
  return "This month";
}

/**
 * Formats the current MobileBootstrap snapshot into the compact JSON payload
 * shared with the iOS WidgetKit extension via App Group UserDefaults.
 */
export function buildWidgetSnapshot(
  bootstrap: MobileBootstrap,
  streakMonthsOverride?: number,
  now: Date = new Date(),
): PerksWidgetSnapshot {
  const currentMonthPrefix = bootstrap.today.slice(0, 7);
  const monthlyDue = bootstrap.overview.soon.filter((item) => {
    if (item.remainingCents <= 0) return false;
    if (item.cadence === "monthly" || item.benefit.cadence === "monthly") return true;
    return Boolean(item.period?.end && item.period.end.startsWith(currentMonthPrefix));
  });

  const sorted = [...monthlyDue].sort((a, b) => {
    const da = a.daysLeft ?? 99;
    const db = b.daysLeft ?? 99;
    if (da !== db) return da - db;
    return b.remainingCents - a.remainingCents;
  });

  const remainingCents =
    monthlyDue.length > 0
      ? monthlyDue.reduce((acc, item) => acc + item.remainingCents, 0)
      : bootstrap.overview.expiringThisMonthCents;

  const remainingCount =
    monthlyDue.length > 0 ? monthlyDue.length : bootstrap.overview.expiringThisMonthCount;

  const topCredits: PerksWidgetCreditItem[] = sorted.slice(0, 3).map((item) => ({
    id: `${item.benefit.id}:${item.period?.key ?? "cur"}`,
    name: item.benefit.name,
    cardName: item.card.name,
    leftCents: item.remainingCents,
    daysLeft: Math.max(0, item.daysLeft ?? 0),
  }));

  const streakMonths =
    streakMonthsOverride !== undefined
      ? streakMonthsOverride
      : (bootstrap.engagement?.streak.currentMonthlyStreak ?? 0);

  return {
    monthLabel: formatMonthLabel(bootstrap.today),
    remainingCents: Math.max(0, Math.round(remainingCents)),
    remainingCount: Math.max(0, Math.round(remainingCount)),
    streakMonths: Math.max(0, Math.round(streakMonths)),
    updatedAt: now.toISOString(),
    topCredits,
  };
}
