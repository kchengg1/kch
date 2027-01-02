/**
 * Shared safety guardrails for the Stride Cloud backend:
 * 1. Zero-exceptions block on writing `activity.description` to Intervals.icu.
 * 2. Off-by-default kill switch for direct Strava API publishing & OAuth.
 * 3. Pre-stitch segment sanity validation (same sport, bounded pause gap).
 * 4. 15-minute grace window & Intervals.icu match-before-upload deduplication.
 */

export const MAX_STITCH_GAP_MS = 4 * 60 * 60 * 1000; // 4 hours
export const MAX_STITCH_TOTAL_SPAN_MS = 18 * 60 * 60 * 1000; // 18 hours
export const AUTO_SYNC_INTERVALS_GRACE_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Direct Strava API publishing is disabled by default because manual `.fit`
 * export is the canonical workflow and prevents accidental public posts.
 */
export function isStravaPublishEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.STRIDE_ENABLE_STRAVA_PUBLISH?.trim().toLowerCase() === "true";
}

export function buildSafeIntervalsUploadUrl(params: {
  athleteId: string;
  name?: string;
  externalId?: string;
}): URL {
  const url = new URL(
    `https://intervals.icu/api/v1/athlete/${encodeURIComponent(params.athleteId)}/activities`,
  );
  if (params.name?.trim()) {
    url.searchParams.set("name", params.name.trim());
  }
  if (params.externalId?.trim()) {
    url.searchParams.set("external_id", params.externalId.trim());
  }
  // Guardrail: NEVER set `description` on Intervals.icu activity uploads.
  url.searchParams.delete("description");
  return url;
}

export interface SafeIntervalsActivityPatch {
  name?: string;
  icu_rpe?: number;
  feel?: number;
}

/**
 * Runtime transport-layer sanitizer guaranteeing `description` is never sent
 * in `PUT /api/v1/activity/{id}` even if passed through untyped callers.
 */
export function sanitizeIntervalsActivityPatch(
  payload: Record<string, unknown>,
): SafeIntervalsActivityPatch {
  const clean: SafeIntervalsActivityPatch = {};
  if (typeof payload.name === "string" && payload.name.trim().length > 0) {
    clean.name = payload.name.trim();
  }
  if (typeof payload.icu_rpe === "number" && Number.isFinite(payload.icu_rpe)) {
    clean.icu_rpe = Math.round(payload.icu_rpe);
  }
  if (typeof payload.feel === "number" && Number.isFinite(payload.feel)) {
    clean.feel = Math.round(payload.feel);
  }
  return clean;
}

export interface StitchSegmentCheckInput {
  id: string;
  sport: string;
  startAt: Date;
  endAt: Date;
}

export type StitchValidationResult = { ok: true } | { ok: false; error: string };

/**
 * Validates that candidate stitch segments share one sport and represent a
 * plausible single interrupted session rather than mismatched activities.
 */
export function validateStitchSegments(
  segments: StitchSegmentCheckInput[],
  options?: { maxGapMs?: number; maxTotalSpanMs?: number },
): StitchValidationResult {
  if (segments.length < 2) {
    return { ok: false, error: "Select at least 2 workout segments to stitch." };
  }

  const maxGapMs = options?.maxGapMs ?? MAX_STITCH_GAP_MS;
  const maxTotalSpanMs = options?.maxTotalSpanMs ?? MAX_STITCH_TOTAL_SPAN_MS;

  const normalizedSports = new Set(segments.map((s) => s.sport.trim().toLowerCase()));
  if (normalizedSports.size > 1) {
    return {
      ok: false,
      error: `Cannot stitch different sports together (${[...normalizedSports].join(", ")}).`,
    };
  }

  const ordered = [...segments].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1]!;
    const curr = ordered[i]!;
    const gapMs = curr.startAt.getTime() - prev.endAt.getTime();
    if (gapMs > maxGapMs) {
      const gapHours = Math.round((gapMs / 3_600_000) * 10) / 10;
      return {
        ok: false,
        error: `Gap between segments (${gapHours}h) exceeds the ${Math.round(maxGapMs / 3_600_000)}h maximum stitch limit.`,
      };
    }
  }

  const first = ordered[0]!;
  const last = ordered[ordered.length - 1]!;
  const totalSpanMs = last.endAt.getTime() - first.startAt.getTime();
  if (totalSpanMs > maxTotalSpanMs) {
    const spanHours = Math.round((totalSpanMs / 3_600_000) * 10) / 10;
    return {
      ok: false,
      error: `Total stitched workout span (${spanHours}h) exceeds the ${Math.round(maxTotalSpanMs / 3_600_000)}h maximum limit.`,
    };
  }

  return { ok: true };
}

export function isPastIntervalsGraceWindow(
  endAt: Date,
  now: Date = new Date(),
  graceMs: number = AUTO_SYNC_INTERVALS_GRACE_MS,
): boolean {
  return now.getTime() - endAt.getTime() >= graceMs;
}

export interface IntervalsActivityCandidate {
  id: string;
  name?: string | null;
  type?: string | null;
  start_date_local?: string | null;
  start_date?: string | null;
  moving_time?: number | null;
  elapsed_time?: number | null;
  distance?: number | null;
  strava_id?: string | null;
}

function normalizeSportCategory(raw: string | null | undefined): string {
  const lower = (raw ?? "").trim().toLowerCase();
  if (lower === "run" || lower === "virtualrun" || lower === "trailrun" || lower === "running") {
    return "run";
  }
  if (lower === "weighttraining" || lower === "strength") {
    return "strength";
  }
  if (lower === "yoga" || lower === "mobility" || lower === "flexibility") {
    return "mobility";
  }
  return lower || "other";
}

function parseIntervalsTimestampMs(candidate: IntervalsActivityCandidate): number | null {
  // Prefer UTC ISO `start_date` when available; fall back to `start_date_local` with Z if needed.
  if (candidate.start_date) {
    const ms = Date.parse(candidate.start_date);
    if (Number.isFinite(ms)) return ms;
  }
  if (candidate.start_date_local) {
    const ms = Date.parse(candidate.start_date_local);
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

/**
 * Matches a local workout against remote Intervals.icu activities by sport,
 * start time (±10 min), and distance (±8%) or duration (±15%) to prevent
 * duplicate `.fit` uploads when Strava/HealthFit already synced the session.
 */
export function matchIntervalsActivityCandidate(
  target: {
    sport: string;
    startAt: Date;
    movingSec: number;
    distanceM: number;
  },
  candidates: IntervalsActivityCandidate[],
): IntervalsActivityCandidate | null {
  const targetSport = normalizeSportCategory(target.sport);
  const targetStartMs = target.startAt.getTime();
  const maxStartDiffMs = 10 * 60 * 1000;

  let best: { candidate: IntervalsActivityCandidate; score: number } | null = null;

  for (const candidate of candidates) {
    if (!candidate.id) continue;
    if (candidate.type && normalizeSportCategory(candidate.type) !== targetSport) {
      continue;
    }

    const candStartMs = parseIntervalsTimestampMs(candidate);
    if (candStartMs === null) continue;
    const startDiffMs = Math.abs(candStartMs - targetStartMs);
    if (startDiffMs > maxStartDiffMs) continue;

    let score = startDiffMs / 1000;
    const candDist = typeof candidate.distance === "number" ? candidate.distance : 0;
    if (target.distanceM > 200 && candDist > 200) {
      const distRatio =
        Math.abs(candDist - target.distanceM) / Math.max(candDist, target.distanceM);
      if (distRatio > 0.08) continue;
      score += distRatio * 1000;
    } else {
      const candDur = candidate.moving_time ?? candidate.elapsed_time ?? 0;
      if (target.movingSec > 60 && candDur > 60) {
        const durRatio = Math.abs(candDur - target.movingSec) / Math.max(candDur, target.movingSec);
        if (durRatio > 0.15) continue;
        score += durRatio * 1000;
      }
    }

    if (!best || score < best.score) {
      best = { candidate, score };
    }
  }

  return best?.candidate ?? null;
}
