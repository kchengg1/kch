import { NextResponse } from "next/server";
import { z } from "zod";
import { db, eq, strideRawSegment, strideWorkout } from "@kch/db";
import { decodeBase64Bytes, isStrideAuthorized } from "@/lib/stride/auth";
import { storeFitBinary } from "@/lib/stride/gdrive";
import { uploadFitToIntervals } from "@/lib/stride/intervals";

export const dynamic = "force-dynamic";

const workoutIngestSchema = z.object({
  healthkitUuid: z.string().min(1),
  sport: z.string().min(1),
  title: z.string().min(1),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  movingSec: z.number().nonnegative(),
  elapsedSec: z.number().nonnegative().optional(),
  distanceM: z.number().nonnegative().default(0),
  elevGainM: z.number().nullable().optional(),
  elevLossM: z.number().nullable().optional(),
  avgPaceSecPerMi: z.number().nullable().optional(),
  gapSecPerMi: z.number().nullable().optional(),
  avgHr: z.number().nullable().optional(),
  maxHr: z.number().nullable().optional(),
  avgCadenceSpm: z.number().nullable().optional(),
  avgPowerW: z.number().nullable().optional(),
  maxPowerW: z.number().nullable().optional(),
  gctMs: z.number().nullable().optional(),
  verticalOscCm: z.number().nullable().optional(),
  verticalRatioPct: z.number().nullable().optional(),
  strideLengthIn: z.number().nullable().optional(),
  workoutSteps: z.number().int().nullable().optional(),
  activeKcal: z.number().nullable().optional(),
  weatherTempC: z.number().nullable().optional(),
  weatherHumidityPct: z.number().int().nullable().optional(),
  isIndoor: z.boolean().default(false),
  hrSource: z.string().nullable().optional(),
  isExternalHrStrap: z.boolean().default(false),
  suspectedCadenceLock: z.boolean().default(false),
  cadenceLockReason: z.string().nullable().optional(),
  trainingLoad: z.number().nullable().optional(),
  efGap: z.number().nullable().optional(),
  efPower: z.number().nullable().optional(),
  shoeName: z.string().nullable().optional(),
  rpe: z.number().int().nullable().optional(),
  feel: z.number().int().nullable().optional(),
  pain: z.number().int().nullable().optional(),
  painNotes: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  treadmillDistanceM: z.number().nullable().optional(),
  treadmillInclinePct: z.number().nullable().optional(),
  intervalsActivityId: z.string().nullable().optional(),
  /** Raw FIT binary encoded as base64. */
  fitBase64: z.string().nullable().optional(),
  /** Upload the .fit file directly to Intervals.icu if not already linked. */
  autoSyncIntervals: z.boolean().default(true),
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

  const parsed = workoutIngestSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const body = parsed.data;
  const startAt = new Date(body.startAt);
  const endAt = new Date(body.endAt);
  const elapsedSec =
    body.elapsedSec ?? Math.max(body.movingSec, (endAt.getTime() - startAt.getTime()) / 1000);
  const segId = `seg_${body.healthkitUuid}`;
  const defaultWorkoutId = `hk_${body.healthkitUuid}`;

  // Check if this raw segment already exists (and may already belong to a stitched workout!)
  const [existingSeg] = await db
    .select()
    .from(strideRawSegment)
    .where(eq(strideRawSegment.healthkitUuid, body.healthkitUuid));

  let fitBytes: Uint8Array | null = null;
  let fitRef = {
    fitDriveFileId: existingSeg?.fitDriveFileId ?? null,
    fitGzipBase64: existingSeg?.fitGzipBase64 ?? null,
  };

  if (body.fitBase64) {
    fitBytes = decodeBase64Bytes(body.fitBase64);
    if (!fitRef.fitDriveFileId) {
      const datePrefix = startAt.toISOString().slice(0, 10);
      const filename = `stride_raw_${datePrefix}_${body.healthkitUuid.slice(0, 8)}.fit`;
      fitRef = await storeFitBinary(fitBytes, filename);
    }
  }

  // If this segment is already absorbed into a stitched canonical workout, update only the raw segment!
  if (existingSeg?.canonicalWorkoutId) {
    const [canonical] = await db
      .select()
      .from(strideWorkout)
      .where(eq(strideWorkout.id, existingSeg.canonicalWorkoutId));

    if (canonical?.isStitched) {
      await db
        .update(strideRawSegment)
        .set({
          fitDriveFileId: fitRef.fitDriveFileId,
          fitGzipBase64: fitRef.fitGzipBase64,
        })
        .where(eq(strideRawSegment.id, existingSeg.id));

      return NextResponse.json({
        ok: true,
        segmentId: existingSeg.id,
        workoutId: canonical.id,
        isStitched: true,
        intervalsActivityId: canonical.intervalsActivityId,
        stravaActivityId: canonical.stravaActivityId,
        stravaPublishStatus: canonical.stravaPublishStatus,
      });
    }
  }

  const canonicalId = existingSeg?.canonicalWorkoutId ?? defaultWorkoutId;
  const [existingWorkout] = await db
    .select()
    .from(strideWorkout)
    .where(eq(strideWorkout.id, canonicalId));

  let intervalsActivityId =
    body.intervalsActivityId ?? existingWorkout?.intervalsActivityId ?? null;
  let intervalsSyncedAt = existingWorkout?.intervalsSyncedAt ?? null;
  let intervalsWarning: string | null = null;

  // Auto-upload full .fit to Intervals.icu when not yet linked (replaces HealthFit!)
  if (body.autoSyncIntervals && !intervalsActivityId && fitBytes) {
    try {
      const datePrefix = startAt.toISOString().slice(0, 10);
      const uploaded = await uploadFitToIntervals({
        fitBytes,
        filename: `stride_${datePrefix}_${body.healthkitUuid.slice(0, 8)}.fit`,
        name: body.title,
        description: body.notes ?? undefined,
        externalId: canonicalId,
      });
      if (uploaded) {
        intervalsActivityId = uploaded.id;
        intervalsSyncedAt = new Date();
      }
    } catch (err) {
      intervalsWarning = err instanceof Error ? err.message : String(err);
    }
  }

  const now = new Date();
  await db
    .insert(strideWorkout)
    .values({
      id: canonicalId,
      sport: body.sport,
      title: body.title,
      startAt,
      endAt,
      movingSec: body.movingSec,
      elapsedSec,
      distanceM: body.distanceM,
      elevGainM: body.elevGainM ?? null,
      elevLossM: body.elevLossM ?? null,
      avgPaceSecPerMi: body.avgPaceSecPerMi ?? null,
      gapSecPerMi: body.gapSecPerMi ?? null,
      avgHr: body.avgHr ?? null,
      maxHr: body.maxHr ?? null,
      avgCadenceSpm: body.avgCadenceSpm ?? null,
      avgPowerW: body.avgPowerW ?? null,
      maxPowerW: body.maxPowerW ?? null,
      gctMs: body.gctMs ?? null,
      verticalOscCm: body.verticalOscCm ?? null,
      verticalRatioPct: body.verticalRatioPct ?? null,
      strideLengthIn: body.strideLengthIn ?? null,
      workoutSteps: body.workoutSteps ?? null,
      activeKcal: body.activeKcal ?? null,
      weatherTempC: body.weatherTempC ?? null,
      weatherHumidityPct: body.weatherHumidityPct ?? null,
      isIndoor: body.isIndoor,
      hrSource: body.hrSource ?? null,
      isExternalHrStrap: body.isExternalHrStrap,
      suspectedCadenceLock: body.suspectedCadenceLock,
      cadenceLockReason: body.cadenceLockReason ?? null,
      trainingLoad: body.trainingLoad ?? null,
      efGap: body.efGap ?? null,
      efPower: body.efPower ?? null,
      shoeName: body.shoeName ?? null,
      rpe: body.rpe ?? null,
      feel: body.feel ?? null,
      pain: body.pain ?? null,
      painNotes: body.painNotes ?? null,
      notes: body.notes ?? null,
      treadmillDistanceM: body.treadmillDistanceM ?? null,
      treadmillInclinePct: body.treadmillInclinePct ?? null,
      isStitched: false,
      sourceSegmentIds: [segId],
      fitDriveFileId: fitRef.fitDriveFileId,
      fitGzipBase64: fitRef.fitGzipBase64,
      intervalsActivityId,
      intervalsSyncedAt,
      stravaPublishStatus: existingWorkout?.stravaPublishStatus ?? "draft",
      source: "stridecoach",
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: strideWorkout.id,
      set: {
        sport: body.sport,
        title:
          existingWorkout?.stravaPublishStatus === "published" ? existingWorkout.title : body.title,
        movingSec: body.movingSec,
        elapsedSec,
        distanceM: body.distanceM,
        elevGainM: body.elevGainM ?? existingWorkout?.elevGainM ?? null,
        elevLossM: body.elevLossM ?? existingWorkout?.elevLossM ?? null,
        avgPaceSecPerMi: body.avgPaceSecPerMi ?? existingWorkout?.avgPaceSecPerMi ?? null,
        gapSecPerMi: body.gapSecPerMi ?? existingWorkout?.gapSecPerMi ?? null,
        avgHr: body.avgHr ?? existingWorkout?.avgHr ?? null,
        maxHr: body.maxHr ?? existingWorkout?.maxHr ?? null,
        avgCadenceSpm: body.avgCadenceSpm ?? existingWorkout?.avgCadenceSpm ?? null,
        avgPowerW: body.avgPowerW ?? existingWorkout?.avgPowerW ?? null,
        maxPowerW: body.maxPowerW ?? existingWorkout?.maxPowerW ?? null,
        gctMs: body.gctMs ?? existingWorkout?.gctMs ?? null,
        verticalOscCm: body.verticalOscCm ?? existingWorkout?.verticalOscCm ?? null,
        verticalRatioPct: body.verticalRatioPct ?? existingWorkout?.verticalRatioPct ?? null,
        strideLengthIn: body.strideLengthIn ?? existingWorkout?.strideLengthIn ?? null,
        workoutSteps: body.workoutSteps ?? existingWorkout?.workoutSteps ?? null,
        activeKcal: body.activeKcal ?? existingWorkout?.activeKcal ?? null,
        weatherTempC: body.weatherTempC ?? existingWorkout?.weatherTempC ?? null,
        weatherHumidityPct: body.weatherHumidityPct ?? existingWorkout?.weatherHumidityPct ?? null,
        isIndoor: body.isIndoor,
        hrSource: body.hrSource ?? existingWorkout?.hrSource ?? null,
        isExternalHrStrap: body.isExternalHrStrap,
        suspectedCadenceLock: body.suspectedCadenceLock,
        cadenceLockReason: body.cadenceLockReason ?? existingWorkout?.cadenceLockReason ?? null,
        trainingLoad: body.trainingLoad ?? existingWorkout?.trainingLoad ?? null,
        efGap: body.efGap ?? existingWorkout?.efGap ?? null,
        efPower: body.efPower ?? existingWorkout?.efPower ?? null,
        shoeName: body.shoeName ?? existingWorkout?.shoeName ?? null,
        rpe: body.rpe ?? existingWorkout?.rpe ?? null,
        feel: body.feel ?? existingWorkout?.feel ?? null,
        pain: body.pain ?? existingWorkout?.pain ?? null,
        painNotes: body.painNotes ?? existingWorkout?.painNotes ?? null,
        notes: body.notes ?? existingWorkout?.notes ?? null,
        treadmillDistanceM: body.treadmillDistanceM ?? existingWorkout?.treadmillDistanceM ?? null,
        treadmillInclinePct:
          body.treadmillInclinePct ?? existingWorkout?.treadmillInclinePct ?? null,
        fitDriveFileId: fitRef.fitDriveFileId ?? existingWorkout?.fitDriveFileId ?? null,
        fitGzipBase64: fitRef.fitGzipBase64 ?? existingWorkout?.fitGzipBase64 ?? null,
        intervalsActivityId,
        intervalsSyncedAt,
        updatedAt: now,
      },
    });

  await db
    .insert(strideRawSegment)
    .values({
      id: segId,
      healthkitUuid: body.healthkitUuid,
      canonicalWorkoutId: canonicalId,
      sport: body.sport,
      title: body.title,
      startAt,
      endAt,
      durationSec: body.movingSec,
      distanceM: body.distanceM,
      fitDriveFileId: fitRef.fitDriveFileId,
      fitGzipBase64: fitRef.fitGzipBase64,
      rawMetricsJson: {
        avgHr: body.avgHr,
        maxHr: body.maxHr,
        avgPowerW: body.avgPowerW,
        avgCadenceSpm: body.avgCadenceSpm,
        gctMs: body.gctMs,
        verticalOscCm: body.verticalOscCm,
        strideLengthIn: body.strideLengthIn,
        activeKcal: body.activeKcal,
      },
    })
    .onConflictDoUpdate({
      target: strideRawSegment.healthkitUuid,
      set: {
        canonicalWorkoutId: canonicalId,
        fitDriveFileId: fitRef.fitDriveFileId,
        fitGzipBase64: fitRef.fitGzipBase64,
      },
    });

  return NextResponse.json({
    ok: true,
    segmentId: segId,
    workoutId: canonicalId,
    isStitched: false,
    fitStoredInDrive: Boolean(fitRef.fitDriveFileId),
    intervalsActivityId,
    intervalsWarning,
    stravaActivityId: existingWorkout?.stravaActivityId ?? null,
    stravaPublishStatus: existingWorkout?.stravaPublishStatus ?? "draft",
  });
}
