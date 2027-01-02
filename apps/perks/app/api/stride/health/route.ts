import { NextResponse } from "next/server";
import { db, desc, strideDailyMetric, strideOauthToken, strideWorkout } from "@kch/db";
import { isStrideAuthorized } from "@/lib/stride/auth";
import { isStravaPublishEnabled } from "@/lib/stride/guardrails";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isStrideAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [tokens, latestDaily, latestWorkout] = await Promise.all([
    db.select({ provider: strideOauthToken.provider }).from(strideOauthToken),
    db
      .select({ date: strideDailyMetric.date, updatedAt: strideDailyMetric.updatedAt })
      .from(strideDailyMetric)
      .orderBy(desc(strideDailyMetric.date))
      .limit(1),
    db
      .select({ id: strideWorkout.id, startAt: strideWorkout.startAt })
      .from(strideWorkout)
      .orderBy(desc(strideWorkout.startAt))
      .limit(1),
  ]);

  const providers = new Set(tokens.map((t) => t.provider));
  const driveConfigured = Boolean(
    (process.env.STRIDE_GDRIVE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID) &&
    (process.env.STRIDE_GDRIVE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET) &&
    (process.env.STRIDE_GDRIVE_REFRESH_TOKEN || providers.has("google_drive")),
  );
  const stravaConfigured = Boolean(
    isStravaPublishEnabled() &&
    process.env.STRAVA_CLIENT_ID &&
    process.env.STRAVA_CLIENT_SECRET &&
    (process.env.STRAVA_REFRESH_TOKEN || providers.has("strava")),
  );
  const intervalsConfigured = Boolean(
    process.env.INTERVALS_ATHLETE_ID && process.env.INTERVALS_API_KEY,
  );
  const eightSleepConfigured = Boolean(
    process.env.EIGHT_SLEEP_EMAIL && process.env.EIGHT_SLEEP_PASSWORD,
  );

  return NextResponse.json({
    ok: true,
    integrations: {
      googleDriveFitArchive: driveConfigured,
      intervalsIcu: intervalsConfigured,
      strava: stravaConfigured,
      eightSleepNative: eightSleepConfigured,
    },
    latestDailyDate: latestDaily[0]?.date ?? null,
    latestWorkoutAt: latestWorkout[0]?.startAt ?? null,
  });
}
