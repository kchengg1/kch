import { NextResponse } from "next/server";
import { isStrideAuthorized } from "@/lib/stride/auth";
import { fetchRecentEightSleepNights } from "@/lib/stride/eightsleep";
import { putIntervalsWellness } from "@/lib/stride/intervals";
import { upsertDailyAndSleep } from "@/lib/stride/service";

export const dynamic = "force-dynamic";

/**
 * Daily morning cron job (see vercel.json) pulling Eight Sleep's native-only
 * overnight biometrics (overnight HRV, Sleep Fitness score, bed/room temp,
 * respiration) into `stride_sleep_night` and enriching Intervals.icu wellness.
 */
export async function GET(request: Request) {
  if (!isStrideAuthorized(request, { allowCronSecret: true })) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const days = Math.min(14, Math.max(1, Number(url.searchParams.get("days") ?? 3) || 3));

  try {
    const nights = await fetchRecentEightSleepNights(days);
    if (nights.length === 0) {
      return NextResponse.json({
        ok: true,
        synced: 0,
        note: "No Eight Sleep nights fetched (check EIGHT_SLEEP_EMAIL / EIGHT_SLEEP_PASSWORD).",
      });
    }

    for (const night of nights) {
      await upsertDailyAndSleep({
        date: night.date,
        respirationBrpm: night.esRespirationBrpm,
        source: "eight_sleep_native",
        sleep: {
          source: "eight_sleep_native",
          sleepStart: night.sleepStart?.toISOString() ?? null,
          sleepEnd: night.sleepEnd?.toISOString() ?? null,
          inBedSec: night.inBedSec,
          asleepSec: night.asleepSec,
          remSec: night.remSec,
          coreSec: night.coreSec,
          deepSec: night.deepSec,
          awakeSec: night.awakeSec,
          efficiency: night.efficiency,
          wasNormalized: false,
          esOvernightHrvMs: night.esOvernightHrvMs,
          esSleepFitnessScore: night.esSleepFitnessScore,
          esRespirationBrpm: night.esRespirationBrpm,
          esHeartRateBpm: night.esHeartRateBpm,
          esBedTempC: night.esBedTempC,
          esRoomTempC: night.esRoomTempC,
          esRawJson: night.raw,
        },
      });

      // Push native Eight Sleep overnight HRV + Sleep Fitness to Intervals.icu wellness
      if (night.esOvernightHrvMs != null || night.esSleepFitnessScore != null) {
        await putIntervalsWellness(night.date, {
          ...(night.asleepSec != null ? { sleepSecs: night.asleepSec } : {}),
          ...(night.esSleepFitnessScore != null ? { sleepScore: night.esSleepFitnessScore } : {}),
          ...(night.esOvernightHrvMs != null
            ? { hrv: Math.round(night.esOvernightHrvMs * 10) / 10 }
            : {}),
          ...(night.esRespirationBrpm != null
            ? { respiration: Math.round(night.esRespirationBrpm * 10) / 10 }
            : {}),
        }).catch((err) =>
          console.error("[cron/stride-eightsleep] intervals wellness push failed:", err),
        );
      }
    }

    return NextResponse.json({
      ok: true,
      synced: nights.length,
      dates: nights.map((n) => n.date),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/stride-eightsleep] failed:", message);
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
