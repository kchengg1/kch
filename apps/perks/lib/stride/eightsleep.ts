import { db, eq, strideOauthToken } from "@kch/db";

/**
 * Server-side Eight Sleep unofficial cloud API client.
 * Fetches native-only overnight biometrics not written to Apple Health:
 * overnight HRV (RMSSD), Sleep Fitness score, bed/room temperature,
 * heart rate, respiration rate, and normalized sleep stages.
 *
 * Gracefully degrades whenever credentials are absent or Eight Sleep alters
 * their unofficial endpoint so Apple Health remains an uninterrupted fallback.
 */

export interface EightSleepNightSummary {
  /** Wake-up calendar date YYYY-MM-DD (America/New_York by default). */
  date: string;
  sleepStart: Date | null;
  sleepEnd: Date | null;
  inBedSec: number | null;
  asleepSec: number | null;
  remSec: number | null;
  coreSec: number | null;
  deepSec: number | null;
  awakeSec: number | null;
  efficiency: number | null;
  esOvernightHrvMs: number | null;
  esSleepFitnessScore: number | null;
  esRespirationBrpm: number | null;
  esHeartRateBpm: number | null;
  esBedTempC: number | null;
  esRoomTempC: number | null;
  raw: Record<string, unknown>;
}

const DEFAULT_CLIENT_ID = "0894c7f33bb94800a03f1f4df13a4f38";
const DEFAULT_CLIENT_SECRET = "f0954a3ed5763ba3d06834c73731a32f15f168f47d4f164751275def86db0c76";

interface EightSleepAuthState {
  accessToken: string;
  userId: string;
}

async function authenticateEightSleep(): Promise<EightSleepAuthState | null> {
  const email = process.env.EIGHT_SLEEP_EMAIL?.trim();
  const password = process.env.EIGHT_SLEEP_PASSWORD;
  if (!email || !password) return null;

  const [cached] = await db
    .select()
    .from(strideOauthToken)
    .where(eq(strideOauthToken.provider, "eight_sleep"));

  const cachedUserId =
    cached?.metaJson && typeof cached.metaJson.userId === "string" ? cached.metaJson.userId : null;
  if (
    cached?.accessToken &&
    cachedUserId &&
    cached.expiresAt &&
    cached.expiresAt.getTime() > Date.now() + 120_000
  ) {
    return { accessToken: cached.accessToken, userId: cachedUserId };
  }

  const clientId = process.env.EIGHT_SLEEP_CLIENT_ID?.trim() || DEFAULT_CLIENT_ID;
  const clientSecret = process.env.EIGHT_SLEEP_CLIENT_SECRET?.trim() || DEFAULT_CLIENT_SECRET;

  const res = await fetch("https://auth-api.8slp.net/v1/tokens", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "password",
      username: email,
      password,
    }),
  });
  if (!res.ok) {
    throw new Error(`Eight Sleep auth failed (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as {
    access_token: string;
    userId?: string;
    expires_in?: number;
  };
  let userId = data.userId;
  if (!userId) {
    const meRes = await fetch("https://client-api.8slp.net/v1/users/me", {
      headers: { authorization: `Bearer ${data.access_token}` },
    });
    if (meRes.ok) {
      const me = (await meRes.json()) as { user?: { userId?: string } };
      userId = me.user?.userId;
    }
  }
  if (!userId) throw new Error("Eight Sleep auth did not return userId.");

  const expiresAt = new Date(Date.now() + (data.expires_in ?? 3600) * 1000);
  await db
    .insert(strideOauthToken)
    .values({
      provider: "eight_sleep",
      accessToken: data.access_token,
      refreshToken: null,
      expiresAt,
      metaJson: { userId },
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: strideOauthToken.provider,
      set: {
        accessToken: data.access_token,
        expiresAt,
        metaJson: { userId },
        updatedAt: new Date(),
      },
    });

  return { accessToken: data.access_token, userId };
}

function asFiniteNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function formatDateInTz(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/**
 * Fetches recent Eight Sleep nights (defaults to last 3 days) from the
 * client-api trends endpoint.
 */
export async function fetchRecentEightSleepNights(
  days = 3,
  timeZone = process.env.PERKS_TIMEZONE ?? "America/New_York",
): Promise<EightSleepNightSummary[]> {
  const auth = await authenticateEightSleep();
  if (!auth) return [];

  const toDate = new Date();
  const fromDate = new Date(Date.now() - Math.max(1, days) * 86_400_000);
  const fromStr = formatDateInTz(fromDate, timeZone);
  const toStr = formatDateInTz(toDate, timeZone);

  const url = new URL(
    `https://client-api.8slp.net/v1/users/${encodeURIComponent(auth.userId)}/trends`,
  );
  url.searchParams.set("tz", timeZone);
  url.searchParams.set("from", fromStr);
  url.searchParams.set("to", toStr);
  url.searchParams.set("include-main", "false");
  url.searchParams.set("include-all-sessions", "true");
  url.searchParams.set("model-version", "v2");

  const res = await fetch(url, {
    headers: { authorization: `Bearer ${auth.accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Eight Sleep trends fetch failed (${res.status}): ${await res.text()}`);
  }
  const payload = (await res.json()) as { days?: Array<Record<string, unknown>> };
  const rows = payload.days ?? [];

  const summaries: EightSleepNightSummary[] = [];
  for (const day of rows) {
    const dayStr = typeof day.day === "string" ? day.day : null;
    if (!dayStr) continue;

    const quality = (day.sleepQualityScore as Record<string, unknown> | undefined) ?? {};
    const hrvObj = (quality.hrv as Record<string, unknown> | undefined) ?? {};
    const hrObj = (quality.heartRate as Record<string, unknown> | undefined) ?? {};
    const respObj = (quality.respiratoryRate as Record<string, unknown> | undefined) ?? {};
    const totalObj = (quality.total as Record<string, unknown> | undefined) ?? {};
    const remObj = (quality.rem as Record<string, unknown> | undefined) ?? {};
    const deepObj = (quality.deep as Record<string, unknown> | undefined) ?? {};
    const lightObj = (quality.light as Record<string, unknown> | undefined) ?? {};
    const awakeObj = (quality.awake as Record<string, unknown> | undefined) ?? {};
    const bedTempObj = (day.bedTemperature as Record<string, unknown> | undefined) ?? {};
    const roomTempObj = (day.roomTemperature as Record<string, unknown> | undefined) ?? {};

    const sleepDurationSec =
      asFiniteNumber(day.sleepDuration) ?? asFiniteNumber(totalObj.current) ?? null;
    const lightSec = asFiniteNumber(day.lightDuration) ?? asFiniteNumber(lightObj.current) ?? null;
    const deepSec = asFiniteNumber(day.deepDuration) ?? asFiniteNumber(deepObj.current) ?? null;
    const remSec = asFiniteNumber(day.remDuration) ?? asFiniteNumber(remObj.current) ?? null;
    const awakeSec = asFiniteNumber(day.awakeDuration) ?? asFiniteNumber(awakeObj.current) ?? null;
    const inBedSec =
      sleepDurationSec !== null && awakeSec !== null
        ? Math.round(sleepDurationSec + awakeSec)
        : asFiniteNumber(day.presenceDuration);
    const efficiency =
      sleepDurationSec !== null && inBedSec && inBedSec > 0
        ? Math.min(1, sleepDurationSec / inBedSec)
        : null;

    const sleepStart = typeof day.presenceStart === "string" ? new Date(day.presenceStart) : null;
    const sleepEnd = typeof day.presenceEnd === "string" ? new Date(day.presenceEnd) : null;

    summaries.push({
      date: dayStr,
      sleepStart: sleepStart && !Number.isNaN(sleepStart.getTime()) ? sleepStart : null,
      sleepEnd: sleepEnd && !Number.isNaN(sleepEnd.getTime()) ? sleepEnd : null,
      inBedSec: inBedSec !== null ? Math.round(inBedSec) : null,
      asleepSec: sleepDurationSec !== null ? Math.round(sleepDurationSec) : null,
      remSec: remSec !== null ? Math.round(remSec) : null,
      coreSec: lightSec !== null ? Math.round(lightSec) : null,
      deepSec: deepSec !== null ? Math.round(deepSec) : null,
      awakeSec: awakeSec !== null ? Math.round(awakeSec) : null,
      efficiency,
      esOvernightHrvMs: asFiniteNumber(day.hrv) ?? asFiniteNumber(hrvObj.current),
      esSleepFitnessScore:
        asFiniteNumber(day.score) !== null ? Math.round(asFiniteNumber(day.score)!) : null,
      esRespirationBrpm: asFiniteNumber(day.respiratoryRate) ?? asFiniteNumber(respObj.current),
      esHeartRateBpm: asFiniteNumber(day.heartRate) ?? asFiniteNumber(hrObj.current),
      esBedTempC: asFiniteNumber(bedTempObj.average) ?? asFiniteNumber(day.bedTemp),
      esRoomTempC: asFiniteNumber(roomTempObj.average) ?? asFiniteNumber(day.roomTemp),
      raw: day,
    });
  }
  return summaries;
}
