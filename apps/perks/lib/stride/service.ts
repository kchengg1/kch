import { db, eq, strideDailyMetric, strideSleepNight, strideWorkout } from "@kch/db";
import { encodeFitFile, type FitWorkoutData } from "./fit";
import { loadFitBinary } from "./gdrive";
import { uploadFitToStrava } from "./strava";

export interface DailyIngestItem {
  date: string;
  rhrBpm?: number | null;
  hrvSdnnMs?: number | null;
  respirationBrpm?: number | null;
  spo2Pct?: number | null;
  wristTempC?: number | null;
  totalSteps?: number | null;
  runningSteps?: number | null;
  nonRunSteps?: number | null;
  activeKcal?: number | null;
  exerciseMin?: number | null;
  standHours?: number | null;
  mindfulMin?: number | null;
  weightKg?: number | null;
  vo2Max?: number | null;
  source?: string;
  sleep?: {
    source?: string;
    sleepStart?: string | null;
    sleepEnd?: string | null;
    inBedSec?: number | null;
    asleepSec?: number | null;
    remSec?: number | null;
    coreSec?: number | null;
    deepSec?: number | null;
    awakeSec?: number | null;
    efficiency?: number | null;
    wakeCount?: number | null;
    wasNormalized?: boolean;
    esOvernightHrvMs?: number | null;
    esSleepFitnessScore?: number | null;
    esRespirationBrpm?: number | null;
    esHeartRateBpm?: number | null;
    esBedTempC?: number | null;
    esRoomTempC?: number | null;
    esRawJson?: Record<string, unknown> | null;
  } | null;
}

function definedFields<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null) {
      out[k as keyof T] = v as T[keyof T];
    }
  }
  return out;
}

/**
 * Upserts a daily metric + sleep row while preserving existing non-null fields
 * (so Apple Health updates never clobber native Eight Sleep overnight HRV or
 * Sleep Fitness scores, and vice versa).
 */
export async function upsertDailyAndSleep(item: DailyIngestItem): Promise<void> {
  const now = new Date();
  const nonRun =
    item.nonRunSteps ??
    (item.totalSteps != null && item.runningSteps != null
      ? Math.max(0, item.totalSteps - item.runningSteps)
      : undefined);

  const metricUpdate = definedFields({
    rhrBpm: item.rhrBpm,
    hrvSdnnMs: item.hrvSdnnMs,
    respirationBrpm: item.respirationBrpm,
    spo2Pct: item.spo2Pct,
    wristTempC: item.wristTempC,
    totalSteps: item.totalSteps,
    runningSteps: item.runningSteps,
    nonRunSteps: nonRun,
    activeKcal: item.activeKcal,
    exerciseMin: item.exerciseMin,
    standHours: item.standHours,
    mindfulMin: item.mindfulMin,
    weightKg: item.weightKg,
    vo2Max: item.vo2Max,
    source: item.source ?? "stridecoach",
  });

  if (Object.keys(metricUpdate).length > 0) {
    await db
      .insert(strideDailyMetric)
      .values({
        date: item.date,
        ...metricUpdate,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: strideDailyMetric.date,
        set: {
          ...metricUpdate,
          updatedAt: now,
        },
      });
  }

  if (item.sleep) {
    const s = item.sleep;
    const sleepStart = s.sleepStart ? new Date(s.sleepStart) : undefined;
    const sleepEnd = s.sleepEnd ? new Date(s.sleepEnd) : undefined;
    const sleepUpdate = definedFields({
      source: s.source,
      sleepStart: sleepStart && !Number.isNaN(sleepStart.getTime()) ? sleepStart : undefined,
      sleepEnd: sleepEnd && !Number.isNaN(sleepEnd.getTime()) ? sleepEnd : undefined,
      inBedSec: s.inBedSec != null ? Math.round(s.inBedSec) : undefined,
      asleepSec: s.asleepSec != null ? Math.round(s.asleepSec) : undefined,
      remSec: s.remSec != null ? Math.round(s.remSec) : undefined,
      coreSec: s.coreSec != null ? Math.round(s.coreSec) : undefined,
      deepSec: s.deepSec != null ? Math.round(s.deepSec) : undefined,
      awakeSec: s.awakeSec != null ? Math.round(s.awakeSec) : undefined,
      efficiency: s.efficiency,
      wakeCount: s.wakeCount,
      wasNormalized: s.wasNormalized,
      esOvernightHrvMs: s.esOvernightHrvMs,
      esSleepFitnessScore: s.esSleepFitnessScore,
      esRespirationBrpm: s.esRespirationBrpm,
      esHeartRateBpm: s.esHeartRateBpm,
      esBedTempC: s.esBedTempC,
      esRoomTempC: s.esRoomTempC,
      esRawJson: s.esRawJson,
    });

    if (Object.keys(sleepUpdate).length > 0) {
      await db
        .insert(strideSleepNight)
        .values({
          date: item.date,
          source: s.source ?? "apple_health",
          ...sleepUpdate,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: strideSleepNight.date,
          set: {
            ...sleepUpdate,
            updatedAt: now,
          },
        });
    }
  }
}

export function buildStravaDescription(workout: {
  notes?: string | null;
  shoeName?: string | null;
  rpe?: number | null;
  feel?: number | null;
}): string {
  const lines: string[] = [];
  if (workout.notes?.trim()) lines.push(workout.notes.trim());
  const meta: string[] = [];
  if (workout.rpe != null) meta.push(`RPE ${workout.rpe}/10`);
  if (workout.shoeName?.trim()) meta.push(workout.shoeName.trim());
  if (meta.length > 0) lines.push(meta.join(" · "));
  return lines.join("\n\n");
}

/**
 * Synthesizes a minimal valid FIT binary from summary fields if a workout has
 * no stored raw FIT stream (e.g. phone-guided strength/mobility or manual run).
 */
export function buildSummaryFallbackFit(workout: typeof strideWorkout.$inferSelect): Uint8Array {
  const startMs = workout.startAt.getTime();
  const endMs = Math.max(startMs + 60_000, workout.endAt.getTime());
  const movingSec = Math.max(1, workout.movingSec);
  const distanceM = Math.max(0, workout.treadmillDistanceM ?? workout.distanceM);
  const avgSpeed = distanceM > 0 ? distanceM / movingSec : undefined;

  const data: FitWorkoutData = {
    sport: workout.sport,
    isIndoor: workout.isIndoor,
    startTimeMs: startMs,
    endTimeMs: endMs,
    totalElapsedSec: Math.max(movingSec, workout.elapsedSec),
    totalTimerSec: movingSec,
    totalDistanceM: distanceM,
    totalCalories: workout.activeKcal ?? undefined,
    totalAscentM: workout.elevGainM ?? undefined,
    totalDescentM: workout.elevLossM ?? undefined,
    avgSpeedMps: avgSpeed,
    avgHeartRate: workout.avgHr ?? undefined,
    maxHeartRate: workout.maxHr ?? undefined,
    avgCadenceSpm: workout.avgCadenceSpm ?? undefined,
    avgPowerWatts: workout.avgPowerW ?? undefined,
    maxPowerWatts: workout.maxPowerW ?? undefined,
    avgStanceTimeMs: workout.gctMs ?? undefined,
    avgVerticalOscillationCm: workout.verticalOscCm ?? undefined,
    avgStepLengthMm: workout.strideLengthIn ? workout.strideLengthIn * 25.4 : undefined,
    records: [
      {
        timestampMs: startMs,
        distanceM: 0,
        speedMps: avgSpeed,
        heartRateBpm: workout.avgHr ?? undefined,
        cadenceSpm: workout.avgCadenceSpm ?? undefined,
        powerWatts: workout.avgPowerW ?? undefined,
      },
      {
        timestampMs: endMs,
        distanceM,
        speedMps: avgSpeed,
        heartRateBpm: workout.avgHr ?? undefined,
        cadenceSpm: workout.avgCadenceSpm ?? undefined,
        powerWatts: workout.avgPowerW ?? undefined,
      },
    ],
    laps: [],
    events: [
      { timestampMs: startMs, event: 0, eventType: 0 },
      { timestampMs: endMs, event: 0, eventType: 4 },
    ],
  };
  return encodeFitFile(data);
}

/**
 * Publishes a canonical workout to Strava via `POST /api/v3/uploads` and
 * persists the resulting upload/activity status on `stride_workout`.
 */
export async function publishWorkoutToStrava(
  workoutId: string,
  overrides?: { title?: string; description?: string },
) {
  const [workout] = await db.select().from(strideWorkout).where(eq(strideWorkout.id, workoutId));
  if (!workout) {
    throw new Error(`Workout not found: ${workoutId}`);
  }
  if (workout.stravaPublishStatus === "published" && workout.stravaActivityId) {
    return {
      alreadyPublished: true,
      workoutId: workout.id,
      stravaActivityId: workout.stravaActivityId,
      stravaUploadId: workout.stravaUploadId,
      status: "published",
    };
  }

  const fitBytes =
    (await loadFitBinary({
      fitDriveFileId: workout.fitDriveFileId,
      fitGzipBase64: workout.fitGzipBase64,
    })) ?? buildSummaryFallbackFit(workout);

  const title = overrides?.title?.trim() || workout.title;
  const description = overrides?.description ?? buildStravaDescription(workout);
  const datePrefix = workout.startAt.toISOString().slice(0, 10);
  const filename = `stride_${datePrefix}_${workout.id.replace(/[^a-zA-Z0-9_-]/g, "")}.fit`;

  try {
    const upload = await uploadFitToStrava({
      fitBytes,
      filename,
      name: title,
      description,
      sport: workout.sport,
      isIndoor: workout.isIndoor,
      externalId: `stride_${workout.id}`,
    });

    const isError = Boolean(upload.error);
    const isPublished = Boolean(upload.activityId) && !isError;
    const nextStatus = isError ? "error" : isPublished ? "published" : "uploading";

    await db
      .update(strideWorkout)
      .set({
        title,
        stravaUploadId: upload.uploadId,
        stravaActivityId: upload.activityId ?? workout.stravaActivityId,
        stravaPublishStatus: nextStatus,
        stravaError: upload.error,
        stravaPublishedAt: isPublished ? new Date() : workout.stravaPublishedAt,
        updatedAt: new Date(),
      })
      .where(eq(strideWorkout.id, workout.id));

    return {
      alreadyPublished: false,
      workoutId: workout.id,
      stravaUploadId: upload.uploadId,
      stravaActivityId: upload.activityId,
      status: nextStatus,
      error: upload.error,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db
      .update(strideWorkout)
      .set({
        stravaPublishStatus: "error",
        stravaError: message,
        updatedAt: new Date(),
      })
      .where(eq(strideWorkout.id, workout.id));
    throw err;
  }
}
