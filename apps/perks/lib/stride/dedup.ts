/**
 * Overlapping-run deduplication logic for Stride Cloud.
 *
 * Prevents double-counting mileage when an external app (e.g., Strava, HealthFit,
 * RunGap) writes a combined or duplicate run back into Apple Health with a new
 * HealthKit UUID overlapping an existing Apple Watch or stitched workout.
 */

export interface DeduplicableWorkout {
  id: string;
  sport: string;
  startAt: Date;
  endAt: Date;
  movingSec: number;
  distanceM: number;
  isStitched: boolean;
  avgHr?: number | null;
  avgPowerW?: number | null;
  gctMs?: number | null;
  verticalOscCm?: number | null;
  strideLengthIn?: number | null;
  weatherTempC?: number | null;
  rpe?: number | null;
  feel?: number | null;
  pain?: number | null;
  notes?: string | null;
  stravaActivityId?: string | null;
  intervalsActivityId?: string | null;
  hasFit?: boolean;
  createdAt?: Date | null;
}

/**
 * Returns true if two `run` workouts represent the same physical run recorded
 * under different HealthKit UUIDs (e.g., Strava writeback duplicating a native
 * Apple Watch or stitched run, or a stray raw fragment overlapping a stitched run).
 *
 * Legitimate sequential segments (e.g., 1.3 mi + 5.4 mi with a 1-min gap) or
 * morning/evening doubles have zero wall-clock overlap and always return false.
 */
export function areOverlappingDuplicateRuns(
  a: Pick<
    DeduplicableWorkout,
    "id" | "sport" | "startAt" | "endAt" | "movingSec" | "distanceM" | "isStitched"
  >,
  b: Pick<
    DeduplicableWorkout,
    "id" | "sport" | "startAt" | "endAt" | "movingSec" | "distanceM" | "isStitched"
  >,
): boolean {
  if (a.id === b.id) return false;
  if (a.sport !== "run" || b.sport !== "run") return false;

  const startA = a.startAt.getTime();
  const endA = Math.max(startA + 1000, a.endAt.getTime());
  const startB = b.startAt.getTime();
  const endB = Math.max(startB + 1000, b.endAt.getTime());

  const overlapMs = Math.max(0, Math.min(endA, endB) - Math.max(startA, startB));
  if (overlapMs <= 0) return false;

  const spanA = endA - startA;
  const spanB = endB - startB;
  const minSpan = Math.max(1000, Math.min(spanA, spanB));
  const overlapRatio = overlapMs / minSpan;

  const maxDist = Math.max(a.distanceM, b.distanceM);
  const distDiff = Math.abs(a.distanceM - b.distanceM);
  const startDiffMs = Math.abs(startA - startB);

  // Case 1: Same full run (e.g., Strava writeback duplicating a stitched or raw Watch run)
  if (overlapRatio >= 0.8 && startDiffMs <= 120_000) {
    if (maxDist < 100) {
      // Zero/near-zero distance indoor treadmill runs: match by duration
      const maxDur = Math.max(a.movingSec, b.movingSec, 1);
      const durDiff = Math.abs(a.movingSec - b.movingSec);
      if (durDiff <= Math.max(120, maxDur * 0.12)) {
        return true;
      }
    } else if (distDiff <= Math.max(150, maxDist * 0.05)) {
      return true;
    }
  }

  // Case 2: Unstitched raw segment still sitting inside an already-stitched run's window
  if (a.isStitched !== b.isStitched && overlapRatio >= 0.85) {
    const stitched = a.isStitched ? a : b;
    const raw = a.isStitched ? b : a;
    if (raw.distanceM <= stitched.distanceM * 1.05 + 150) {
      return true;
    }
  }

  return false;
}

/**
 * Scores telemetry completeness and canonical priority so native Apple Watch /
 * stitched runs always beat stripped external writebacks (e.g., Strava → Apple Health).
 */
export function scoreWorkoutRichness(w: DeduplicableWorkout): number {
  let score = 0;
  if (w.isStitched) score += 100;
  if (w.avgHr != null) score += 40;
  if (w.avgPowerW != null) score += 20;
  if (w.gctMs != null || w.verticalOscCm != null || w.strideLengthIn != null) score += 15;
  if (w.weatherTempC != null) score += 5;
  if (w.rpe != null || w.feel != null || w.pain != null || Boolean(w.notes?.trim())) score += 10;
  if (w.stravaActivityId) score += 10;
  if (w.hasFit) score += 5;
  return score;
}

export function pickCanonicalWorkout<T extends DeduplicableWorkout>(
  a: T,
  b: T,
): { winner: T; loser: T } {
  const scoreA = scoreWorkoutRichness(a);
  const scoreB = scoreWorkoutRichness(b);
  if (scoreA !== scoreB) {
    return scoreA > scoreB ? { winner: a, loser: b } : { winner: b, loser: a };
  }
  if (a.distanceM !== b.distanceM) {
    return a.distanceM > b.distanceM ? { winner: a, loser: b } : { winner: b, loser: a };
  }
  const createdA = a.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const createdB = b.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  if (createdA !== createdB) {
    return createdA < createdB ? { winner: a, loser: b } : { winner: b, loser: a };
  }
  return a.id <= b.id ? { winner: a, loser: b } : { winner: b, loser: a };
}

export interface DuplicateGroup<T extends DeduplicableWorkout> {
  winner: T;
  losers: T[];
}

/**
 * Partitions a list of workouts into connected components of overlapping duplicate
 * runs and returns every group that has at least one duplicate loser to remove.
 */
export function findDuplicateRunGroups<T extends DeduplicableWorkout>(
  workouts: T[],
): Array<DuplicateGroup<T>> {
  const runs = workouts.filter((w) => w.sport === "run");
  const visited = new Set<string>();
  const groups: Array<DuplicateGroup<T>> = [];

  for (let i = 0; i < runs.length; i++) {
    const seed = runs[i]!;
    if (visited.has(seed.id)) continue;

    const component: T[] = [seed];
    visited.add(seed.id);

    for (let cursor = 0; cursor < component.length; cursor++) {
      const current = component[cursor]!;
      for (const candidate of runs) {
        if (visited.has(candidate.id)) continue;
        if (areOverlappingDuplicateRuns(current, candidate)) {
          visited.add(candidate.id);
          component.push(candidate);
        }
      }
    }

    if (component.length > 1) {
      let winner = component[0]!;
      for (let j = 1; j < component.length; j++) {
        winner = pickCanonicalWorkout(winner, component[j]!).winner;
      }
      const losers = component.filter((w) => w.id !== winner.id);
      groups.push({ winner, losers });
    }
  }

  return groups;
}
