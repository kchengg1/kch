import { NextResponse } from "next/server";
import { z } from "zod";
import {
  and,
  db,
  desc,
  eq,
  gte,
  inArray,
  strideRawSegment,
  strideStrengthLog,
  strideWorkout,
} from "@kch/db";
import { isStrideAuthorized } from "@/lib/stride/auth";
import { findDuplicateRunGroups } from "@/lib/stride/dedup";
import { intervalsActivityExists } from "@/lib/stride/intervals";

export const dynamic = "force-dynamic";

const dedupRequestSchema = z.object({
  days: z.number().int().min(1).max(3650).default(365),
  dryRun: z.boolean().default(false),
});

/**
 * Scans `stride_workout` for overlapping duplicate runs (e.g., Strava/HealthFit
 * writebacks duplicating an Apple Watch or stitched run), merges any missing
 * metadata onto the canonical winner, repoints `stride_raw_segment` rows so
 * future syncs stay deduplicated, and deletes the redundant rows.
 */
export async function POST(request: Request) {
  if (!isStrideAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown = {};
  const text = await request.text();
  if (text.trim().length > 0) {
    try {
      json = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
  }

  const parsed = dedupRequestSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const { days, dryRun } = parsed.data;
  const sinceDate = new Date(Date.now() - days * 86_400_000);

  const runs = await db
    .select()
    .from(strideWorkout)
    .where(and(eq(strideWorkout.sport, "run"), gte(strideWorkout.startAt, sinceDate)))
    .orderBy(desc(strideWorkout.startAt));

  const wrapped = runs.map((row) => ({
    ...row,
    hasFit: Boolean(row.fitDriveFileId || row.fitGzipBase64),
  }));

  const groups = findDuplicateRunGroups(wrapped);
  const actions: Array<{
    keptId: string;
    keptTitle: string;
    removedIds: string[];
    intervalsActivityId: string | null;
  }> = [];

  for (const { winner, losers } of groups) {
    const loserIds = losers.map((l) => l.id);

    // Resolve the live Intervals.icu activity ID when winner and loser point to different IDs
    let resolvedIntervalsId = winner.intervalsActivityId;
    let resolvedTrainingLoad = winner.trainingLoad;
    const loserIntervalsCandidate = losers.find(
      (l) => l.intervalsActivityId && l.intervalsActivityId !== winner.intervalsActivityId,
    );
    if (!resolvedIntervalsId && loserIntervalsCandidate?.intervalsActivityId) {
      resolvedIntervalsId = loserIntervalsCandidate.intervalsActivityId;
      if (resolvedTrainingLoad == null && loserIntervalsCandidate.trainingLoad != null) {
        resolvedTrainingLoad = loserIntervalsCandidate.trainingLoad;
      }
    } else if (resolvedIntervalsId && loserIntervalsCandidate?.intervalsActivityId) {
      const [winnerAlive, loserAlive] = await Promise.all([
        intervalsActivityExists(resolvedIntervalsId),
        intervalsActivityExists(loserIntervalsCandidate.intervalsActivityId),
      ]);
      if (winnerAlive === false && loserAlive === true) {
        resolvedIntervalsId = loserIntervalsCandidate.intervalsActivityId;
        if (loserIntervalsCandidate.trainingLoad != null) {
          resolvedTrainingLoad = loserIntervalsCandidate.trainingLoad;
        }
      }
    }

    if (!dryRun) {
      const metadataPatch: Partial<typeof strideWorkout.$inferInsert> = {};
      if (resolvedIntervalsId !== winner.intervalsActivityId) {
        metadataPatch.intervalsActivityId = resolvedIntervalsId;
      }
      if (resolvedTrainingLoad !== winner.trainingLoad) {
        metadataPatch.trainingLoad = resolvedTrainingLoad;
      }
      const stravaFromLoser = losers.find((l) => l.stravaActivityId)?.stravaActivityId ?? null;
      if (!winner.stravaActivityId && stravaFromLoser) {
        metadataPatch.stravaActivityId = stravaFromLoser;
        metadataPatch.stravaPublishStatus = "published";
      }
      if (winner.rpe == null) {
        const val = losers.find((l) => l.rpe != null)?.rpe;
        if (val != null) metadataPatch.rpe = val;
      }
      if (winner.feel == null) {
        const val = losers.find((l) => l.feel != null)?.feel;
        if (val != null) metadataPatch.feel = val;
      }
      if (winner.pain == null) {
        const val = losers.find((l) => l.pain != null)?.pain;
        if (val != null) metadataPatch.pain = val;
      }
      if (!winner.notes?.trim()) {
        const val = losers.find((l) => l.notes?.trim())?.notes;
        if (val) metadataPatch.notes = val;
      }
      if (!winner.shoeName) {
        const val = losers.find((l) => l.shoeName)?.shoeName;
        if (val) metadataPatch.shoeName = val;
      }

      if (Object.keys(metadataPatch).length > 0) {
        metadataPatch.updatedAt = new Date();
        await db.update(strideWorkout).set(metadataPatch).where(eq(strideWorkout.id, winner.id));
      }

      await db
        .update(strideRawSegment)
        .set({ canonicalWorkoutId: winner.id })
        .where(inArray(strideRawSegment.canonicalWorkoutId, loserIds));

      await db
        .update(strideStrengthLog)
        .set({ workoutId: winner.id })
        .where(inArray(strideStrengthLog.workoutId, loserIds));

      await db.delete(strideWorkout).where(inArray(strideWorkout.id, loserIds));
    }

    actions.push({
      keptId: winner.id,
      keptTitle: winner.title,
      removedIds: loserIds,
      intervalsActivityId: resolvedIntervalsId ?? null,
    });
  }

  return NextResponse.json({
    ok: true,
    dryRun,
    scannedRuns: runs.length,
    duplicateGroupsFound: groups.length,
    removedCount: actions.reduce((sum, a) => sum + a.removedIds.length, 0),
    actions,
  });
}
