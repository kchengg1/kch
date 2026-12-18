import { NextResponse } from "next/server";
import { and, db, desc, gte, lte, strideDailyMetric, strideSleepNight } from "@kch/db";
import { isStrideAuthorized } from "@/lib/stride/auth";

export const dynamic = "force-dynamic";

function isoDateDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  if (!isStrideAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const days = Math.min(3650, Math.max(1, Number(url.searchParams.get("days") ?? 30) || 30));
  const from = url.searchParams.get("from") ?? isoDateDaysAgo(days);
  const to = url.searchParams.get("to") ?? new Date().toISOString().slice(0, 10);

  const [metrics, sleep] = await Promise.all([
    db
      .select()
      .from(strideDailyMetric)
      .where(and(gte(strideDailyMetric.date, from), lte(strideDailyMetric.date, to)))
      .orderBy(desc(strideDailyMetric.date)),
    db
      .select()
      .from(strideSleepNight)
      .where(and(gte(strideSleepNight.date, from), lte(strideSleepNight.date, to)))
      .orderBy(desc(strideSleepNight.date)),
  ]);

  const sleepByDate = new Map(sleep.map((s) => [s.date, s]));
  const allDates = [...new Set([...metrics.map((m) => m.date), ...sleep.map((s) => s.date)])]
    .sort()
    .reverse();

  const metricsByDate = new Map(metrics.map((m) => [m.date, m]));
  const combined = allDates.map((date) => ({
    date,
    metrics: metricsByDate.get(date) ?? null,
    sleep: sleepByDate.get(date) ?? null,
  }));

  return NextResponse.json({
    from,
    to,
    count: combined.length,
    days: combined,
  });
}
