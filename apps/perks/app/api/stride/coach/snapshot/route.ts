import { NextResponse } from "next/server";
import {
  and,
  db,
  desc,
  gte,
  strideDailyMetric,
  strideSleepNight,
  strideStrengthLog,
  strideWorkout,
} from "@kch/db";
import { isStrideAuthorized } from "@/lib/stride/auth";

export const dynamic = "force-dynamic";

function mean(vals: Array<number | null | undefined>): number | null {
  const nums = vals.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (nums.length === 0) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
}

/**
 * Single sub-second coaching snapshot endpoint for Antigravity / AI coaching.
 * Returns recent daily vitals, unified Apple Health + native Eight Sleep nights,
 * canonical workouts (with stitch & Strava publish state), strength logs,
 * rolling 7-day / 28-day baselines, and sync freshness health.
 */
export async function GET(request: Request) {
  if (!isStrideAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const days = Math.min(90, Math.max(7, Number(url.searchParams.get("days") ?? 21) || 21));
  const sinceDate = new Date(Date.now() - Math.max(days, 28) * 86_400_000);
  const sinceDateKey = sinceDate.toISOString().slice(0, 10);

  const [metrics, sleep, workouts, strengthLogs] = await Promise.all([
    db
      .select()
      .from(strideDailyMetric)
      .where(gte(strideDailyMetric.date, sinceDateKey))
      .orderBy(desc(strideDailyMetric.date)),
    db
      .select()
      .from(strideSleepNight)
      .where(gte(strideSleepNight.date, sinceDateKey))
      .orderBy(desc(strideSleepNight.date)),
    db
      .select()
      .from(strideWorkout)
      .where(and(gte(strideWorkout.startAt, sinceDate)))
      .orderBy(desc(strideWorkout.startAt)),
    db
      .select()
      .from(strideStrengthLog)
      .where(gte(strideStrengthLog.date, sinceDateKey))
      .orderBy(desc(strideStrengthLog.date)),
  ]);

  const cutoff7d = new Date(Date.now() - 7 * 86_400_000);
  const cutoff7dKey = cutoff7d.toISOString().slice(0, 10);
  const metrics7d = metrics.filter((m) => m.date >= cutoff7dKey);
  const sleep7d = sleep.filter((s) => s.date >= cutoff7dKey);
  const runs7d = workouts.filter((w) => w.sport === "run" && w.startAt >= cutoff7d);

  const runMiles7d =
    Math.round(
      runs7d.reduce((sum, w) => sum + (w.treadmillDistanceM ?? w.distanceM), 0) / 16.09344,
    ) / 100;

  const sleepByDate = new Map(sleep.map((s) => [s.date, s]));
  const metricsByDate = new Map(metrics.map((m) => [m.date, m]));
  const cutoffDisplayKey = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const displayDates = [...new Set([...metrics.map((m) => m.date), ...sleep.map((s) => s.date)])]
    .filter((d) => d >= cutoffDisplayKey)
    .sort()
    .reverse();

  const daily = displayDates.map((date) => {
    const m = metricsByDate.get(date);
    const s = sleepByDate.get(date);
    return {
      date,
      rhrBpm: m?.rhrBpm ?? null,
      hrvSdnnMs: m?.hrvSdnnMs ?? null,
      overnightHrvMs: s?.esOvernightHrvMs ?? null,
      sleepFitnessScore: s?.esSleepFitnessScore ?? null,
      respirationBrpm: s?.esRespirationBrpm ?? m?.respirationBrpm ?? null,
      spo2Pct: m?.spo2Pct ?? null,
      wristTempC: m?.wristTempC ?? null,
      bedTempC: s?.esBedTempC ?? null,
      totalSteps: m?.totalSteps ?? null,
      runningSteps: m?.runningSteps ?? null,
      nonRunSteps: m?.nonRunSteps ?? null,
      activeKcal: m?.activeKcal ?? null,
      exerciseMin: m?.exerciseMin ?? null,
      standHours: m?.standHours ?? null,
      weightKg: m?.weightKg ?? null,
      vo2Max: m?.vo2Max ?? null,
      sleepHours: s?.asleepSec != null ? Math.round((s.asleepSec / 3600) * 100) / 100 : null,
      sleepEfficiency: s?.efficiency ?? null,
      remMin: s?.remSec != null ? Math.round(s.remSec / 60) : null,
      coreMin: s?.coreSec != null ? Math.round(s.coreSec / 60) : null,
      deepMin: s?.deepSec != null ? Math.round(s.deepSec / 60) : null,
      wakeCount: s?.wakeCount ?? null,
      sleepSource: s?.source ?? null,
    };
  });

  const cleanWorkouts = workouts
    .filter((w) => w.startAt >= new Date(Date.now() - days * 86_400_000))
    .map((w) => {
      const { fitGzipBase64, ...rest } = w;
      return {
        ...rest,
        hasFitFile: Boolean(w.fitDriveFileId || fitGzipBase64),
      };
    });

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    syncHealth: {
      latestDailyDate: metrics[0]?.date ?? null,
      latestDailyUpdatedAt: metrics[0]?.updatedAt ?? null,
      latestSleepDate: sleep[0]?.date ?? null,
      latestEightSleepNativeDate: sleep.find((s) => s.esOvernightHrvMs != null)?.date ?? null,
      latestWorkoutAt: workouts[0]?.startAt ?? null,
    },
    baselines: {
      sevenDay: {
        runMiles: runMiles7d,
        runCount: runs7d.length,
        avgRhrBpm: mean(metrics7d.map((m) => m.rhrBpm)),
        avgDaytimeHrvMs: mean(metrics7d.map((m) => m.hrvSdnnMs)),
        avgOvernightHrvMs: mean(sleep7d.map((s) => s.esOvernightHrvMs)),
        avgRespirationBrpm: mean(
          sleep7d.map((s) => s.esRespirationBrpm).concat(metrics7d.map((m) => m.respirationBrpm)),
        ),
        avgSleepHours: mean(sleep7d.map((s) => (s.asleepSec != null ? s.asleepSec / 3600 : null))),
        avgNonRunSteps: mean(metrics7d.map((m) => m.nonRunSteps)),
      },
      twentyEightDay: {
        avgRhrBpm: mean(metrics.map((m) => m.rhrBpm)),
        avgDaytimeHrvMs: mean(metrics.map((m) => m.hrvSdnnMs)),
        avgOvernightHrvMs: mean(sleep.map((s) => s.esOvernightHrvMs)),
        avgWeightKg: mean(metrics.map((m) => m.weightKg)),
      },
    },
    daily,
    workouts: cleanWorkouts,
    strengthLogs: strengthLogs.filter((l) => l.date >= cutoffDisplayKey),
  });
}
