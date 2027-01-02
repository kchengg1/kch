import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, eq, inArray, strideRawSegment, strideWorkout } from "@kch/db";
import { isStrideAuthorized } from "@/lib/stride/auth";
import { stitchFitFiles } from "@/lib/stride/fit";
import { loadFitBinary, storeFitBinary } from "@/lib/stride/gdrive";
import { isStravaPublishEnabled, validateStitchSegments } from "@/lib/stride/guardrails";
import {
  deleteIntervalsActivity,
  fetchIntervalsActivityMessages,
  postIntervalsActivityMessage,
  uploadFitToIntervals,
} from "@/lib/stride/intervals";
import { buildSummaryFallbackFit, publishWorkoutToStrava } from "@/lib/stride/service";

export const dynamic = "force-dynamic";

const stitchSchema = z
  .object({
    /** Canonical workout IDs (e.g., ["hk_uuid1", "hk_uuid2"]) or raw HealthKit UUIDs. */
    workoutIds: z.array(z.string().min(1)).min(2).max(10).optional(),
    /** Raw segment IDs (e.g., ["seg_uuid1", "seg_uuid2"]). */
    segmentIds: z.array(z.string().min(1)).min(2).max(10).optional(),
    title: z.string().min(1).optional(),
    notes: z.string().optional(),
    shoeName: z.string().optional(),
    syncIntervals: z.boolean().default(true),
    publishToStrava: z.boolean().default(false),
  })
  .refine((d) => Boolean(d.workoutIds?.length || d.segmentIds?.length), {
    message: "Provide at least 2 workoutIds or segmentIds to stitch.",
  });

export async function POST(request: Request) {
  if (!isStrideAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = stitchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const body = parsed.data;

  // Resolve target workouts & raw segments cleanly
  const candidateWorkoutIds = new Set<string>();
  for (const id of body.workoutIds ?? []) {
    candidateWorkoutIds.add(id);
    if (!id.startsWith("hk_") && !id.startsWith("stitch_")) {
      candidateWorkoutIds.add(`hk_${id}`);
    }
  }

  let segments: Array<typeof strideRawSegment.$inferSelect> = [];
  if (body.segmentIds?.length) {
    const normalizedSegIds = body.segmentIds.flatMap((id) =>
      id.startsWith("seg_") ? [id] : [id, `seg_${id}`],
    );
    segments = await db
      .select()
      .from(strideRawSegment)
      .where(inArray(strideRawSegment.id, normalizedSegIds));
  }

  const workouts =
    candidateWorkoutIds.size > 0
      ? await db
          .select()
          .from(strideWorkout)
          .where(inArray(strideWorkout.id, [...candidateWorkoutIds]))
      : [];

  if (segments.length === 0 && workouts.length > 0) {
    segments = await db
      .select()
      .from(strideRawSegment)
      .where(
        inArray(
          strideRawSegment.canonicalWorkoutId,
          workouts.map((w) => w.id),
        ),
      );
  }

  // Gather all FIT buffers (from raw segments first, falling back to canonical workouts)
  const fitBuffers: Uint8Array[] = [];
  const affectedWorkoutIds = new Set<string>(workouts.map((w) => w.id));
  const usedSegmentIds: string[] = [];

  const orderedSegments = [...segments].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());

  for (const seg of orderedSegments) {
    usedSegmentIds.push(seg.id);
    if (seg.canonicalWorkoutId) affectedWorkoutIds.add(seg.canonicalWorkoutId);
    const bytes = await loadFitBinary({
      fitDriveFileId: seg.fitDriveFileId,
      fitGzipBase64: seg.fitGzipBase64,
    });
    if (bytes) fitBuffers.push(bytes);
  }

  // Fallback if caller passed canonical workouts that have no separate raw segments (e.g. backfilled rows)
  const orderedWorkouts = [...workouts].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  if (fitBuffers.length < 2) {
    fitBuffers.length = 0;
    for (const w of orderedWorkouts) {
      const bytes =
        (await loadFitBinary({
          fitDriveFileId: w.fitDriveFileId,
          fitGzipBase64: w.fitGzipBase64,
        })) ?? buildSummaryFallbackFit(w);
      fitBuffers.push(bytes);
    }
  }

  if (fitBuffers.length < 2) {
    return NextResponse.json(
      { error: "Could not find at least 2 matching workout segments with FIT data to stitch." },
      { status: 400 },
    );
  }

  // Guardrail: reject stitching mismatched sports or segments separated by excessive time gaps.
  const sanityTargets =
    orderedSegments.length >= 2
      ? orderedSegments.map((s) => ({
          id: s.id,
          sport: s.sport,
          startAt: s.startAt,
          endAt: s.endAt,
        }))
      : orderedWorkouts.map((w) => ({
          id: w.id,
          sport: w.sport,
          startAt: w.startAt,
          endAt: w.endAt,
        }));
  const stitchCheck = validateStitchSegments(sanityTargets);
  if (!stitchCheck.ok) {
    return NextResponse.json({ error: stitchCheck.error }, { status: 400 });
  }

  const { workout: stitchedFit, fitBytes } = stitchFitFiles(fitBuffers);

  const primaryWorkout = orderedWorkouts[0];
  const stitchedId = `stitch_${randomUUID().slice(0, 12)}`;
  const startAt = new Date(stitchedFit.startTimeMs);
  const endAt = new Date(stitchedFit.endTimeMs);
  const datePrefix = startAt.toISOString().slice(0, 10);
  const title = body.title?.trim() || primaryWorkout?.title || `Stitched ${stitchedFit.sport}`;

  const fitRef = await storeFitBinary(fitBytes, `stride_stitched_${datePrefix}_${stitchedId}.fit`);

  const avgPaceSecPerMi =
    stitchedFit.totalDistanceM > 50 && stitchedFit.totalTimerSec > 0
      ? stitchedFit.totalTimerSec / (stitchedFit.totalDistanceM / 1609.344)
      : null;

  // Fetch all affected old canonical workouts so we can clean up Intervals.icu duplicates
  const oldWorkouts =
    affectedWorkoutIds.size > 0
      ? await db
          .select()
          .from(strideWorkout)
          .where(inArray(strideWorkout.id, [...affectedWorkoutIds]))
      : [];

  let intervalsActivityId: string | null = null;
  let intervalsSyncedAt: Date | null = null;
  let intervalsWarning: string | null = null;

  if (body.syncIntervals) {
    // Guardrail: Upload the stitched `.fit` FIRST (with zero `description`), migrate any private
    // Activity Messages, and ONLY delete old fragmented Intervals.icu activities after upload succeeds.
    const oldIntervalsIds = [
      ...new Set(
        oldWorkouts
          .map((w) => w.intervalsActivityId)
          .filter((id): id is string => Boolean(id && id.trim())),
      ),
    ];

    const migratedMessages: string[] = [];
    for (const oldId of oldIntervalsIds) {
      const msgs = await fetchIntervalsActivityMessages(oldId);
      for (const msg of msgs) {
        const text = msg.content?.trim();
        if (text && !migratedMessages.includes(text)) {
          migratedMessages.push(text);
        }
      }
    }

    try {
      const uploaded = await uploadFitToIntervals({
        fitBytes,
        filename: `stride_stitched_${datePrefix}_${stitchedId}.fit`,
        name: title,
        externalId: stitchedId,
      });
      if (uploaded) {
        intervalsActivityId = uploaded.id;
        intervalsSyncedAt = new Date();

        // Migrate preserved private messages & optional stitch note privately (never `description`).
        const stitchNote = body.notes?.trim();
        if (stitchNote && !migratedMessages.some((m) => m.includes(stitchNote))) {
          migratedMessages.push(stitchNote);
        }
        for (const msgText of migratedMessages) {
          await postIntervalsActivityMessage(uploaded.id, msgText).catch((err) => {
            console.error("[stride/stitch] failed migrating private Intervals message:", err);
          });
        }

        for (const oldId of oldIntervalsIds) {
          if (oldId === uploaded.id) continue;
          await deleteIntervalsActivity(oldId).catch((err) => {
            console.error("[stride/stitch] failed deleting old Intervals activity:", err);
          });
        }
      }
    } catch (err) {
      intervalsWarning = err instanceof Error ? err.message : String(err);
    }
  }

  const combinedLoad = oldWorkouts.reduce((sum, w) => sum + (w.trainingLoad ?? 0), 0) || null;
  const combinedSteps = oldWorkouts.reduce((sum, w) => sum + (w.workoutSteps ?? 0), 0) || null;
  const shoeName = body.shoeName ?? oldWorkouts.find((w) => w.shoeName)?.shoeName ?? null;
  const hrSource = oldWorkouts.find((w) => w.hrSource)?.hrSource ?? null;
  const isExternalHrStrap = oldWorkouts.some((w) => w.isExternalHrStrap);

  await db.insert(strideWorkout).values({
    id: stitchedId,
    sport: stitchedFit.sport,
    title,
    startAt,
    endAt,
    movingSec: stitchedFit.totalTimerSec,
    elapsedSec: stitchedFit.totalElapsedSec,
    distanceM: stitchedFit.totalDistanceM,
    elevGainM: stitchedFit.totalAscentM ?? null,
    elevLossM: stitchedFit.totalDescentM ?? null,
    avgPaceSecPerMi,
    avgHr: stitchedFit.avgHeartRate ?? null,
    maxHr: stitchedFit.maxHeartRate ?? null,
    avgCadenceSpm: stitchedFit.avgCadenceSpm ?? null,
    avgPowerW: stitchedFit.avgPowerWatts ?? null,
    maxPowerW: stitchedFit.maxPowerWatts ?? null,
    gctMs: stitchedFit.avgStanceTimeMs ?? null,
    verticalOscCm: stitchedFit.avgVerticalOscillationCm ?? null,
    strideLengthIn: stitchedFit.avgStepLengthMm ? stitchedFit.avgStepLengthMm / 25.4 : null,
    workoutSteps: combinedSteps,
    activeKcal: stitchedFit.totalCalories ?? null,
    weatherTempC: primaryWorkout?.weatherTempC ?? null,
    weatherHumidityPct: primaryWorkout?.weatherHumidityPct ?? null,
    isIndoor: Boolean(stitchedFit.isIndoor),
    hrSource,
    isExternalHrStrap,
    suspectedCadenceLock: oldWorkouts.some((w) => w.suspectedCadenceLock),
    trainingLoad: combinedLoad,
    shoeName,
    rpe: oldWorkouts.find((w) => w.rpe != null)?.rpe ?? null,
    feel: oldWorkouts.find((w) => w.feel != null)?.feel ?? null,
    pain: oldWorkouts.reduce<number | null>(
      (maxP, w) => (w.pain != null ? Math.max(maxP ?? 0, w.pain) : maxP),
      null,
    ),
    notes:
      body.notes ??
      oldWorkouts
        .map((w) => w.notes)
        .filter(Boolean)
        .join("\n") ??
      null,
    isStitched: true,
    sourceSegmentIds: usedSegmentIds,
    fitDriveFileId: fitRef.fitDriveFileId,
    fitGzipBase64: fitRef.fitGzipBase64,
    intervalsActivityId,
    intervalsSyncedAt,
    stravaPublishStatus: "draft",
    source: "stitched",
  });

  // Repoint raw segments to the new canonical stitched workout, then remove superseded single-segment workouts
  if (usedSegmentIds.length > 0) {
    await db
      .update(strideRawSegment)
      .set({ canonicalWorkoutId: stitchedId })
      .where(inArray(strideRawSegment.id, usedSegmentIds));
  }
  const supersededIds = [...affectedWorkoutIds].filter((id) => id !== stitchedId);
  if (supersededIds.length > 0) {
    await db.delete(strideWorkout).where(inArray(strideWorkout.id, supersededIds));
  }

  let strava: Awaited<ReturnType<typeof publishWorkoutToStrava>> | null = null;
  let stravaError: string | null = null;
  if (body.publishToStrava) {
    if (!isStravaPublishEnabled()) {
      stravaError =
        "Strava direct API publishing is disabled. Export the .fit file manually instead.";
    } else {
      try {
        strava = await publishWorkoutToStrava(stitchedId, { title });
      } catch (err) {
        stravaError = err instanceof Error ? err.message : String(err);
      }
    }
  }

  return NextResponse.json({
    ok: true,
    workoutId: stitchedId,
    title,
    sport: stitchedFit.sport,
    movingSec: stitchedFit.totalTimerSec,
    elapsedSec: stitchedFit.totalElapsedSec,
    distanceM: stitchedFit.totalDistanceM,
    avgPaceSecPerMi,
    avgHr: stitchedFit.avgHeartRate ?? null,
    segmentCount: fitBuffers.length,
    supersededWorkoutIds: supersededIds,
    intervalsActivityId,
    intervalsWarning,
    strava,
    stravaError,
  });
}
