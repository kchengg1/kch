import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, eq, strideStrengthLog, strideWorkout } from "@kch/db";
import { isStrideAuthorized } from "@/lib/stride/auth";
import { isStravaPublishEnabled } from "@/lib/stride/guardrails";
import { updateIntervalsActivity } from "@/lib/stride/intervals";
import { publishWorkoutToStrava } from "@/lib/stride/service";

export const dynamic = "force-dynamic";

const liftLogSchema = z.object({
  templateName: z.string().nullable().optional(),
  exercise: z.string().min(1),
  sets: z.number().int().nullable().optional(),
  reps: z.string().nullable().optional(),
  weightLb: z.number().nullable().optional(),
  notes: z.string().nullable().optional(),
});

const checkinSchema = z.object({
  title: z.string().min(1).optional(),
  rpe: z.number().int().min(1).max(10).nullable().optional(),
  feel: z.number().int().min(1).max(5).nullable().optional(),
  pain: z.number().int().min(0).max(10).nullable().optional(),
  painNotes: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  shoeName: z.string().nullable().optional(),
  treadmillDistanceM: z.number().nullable().optional(),
  treadmillInclinePct: z.number().nullable().optional(),
  liftLogs: z.array(liftLogSchema).optional(),
  /** Trigger 1-tap Strava publish right after saving check-in. */
  publishToStrava: z.boolean().default(false),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isStrideAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const [existing] = await db.select().from(strideWorkout).where(eq(strideWorkout.id, id));
  if (!existing) {
    return NextResponse.json({ error: `Workout not found: ${id}` }, { status: 404 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = checkinSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const body = parsed.data;

  const updates: Partial<typeof strideWorkout.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (body.title !== undefined) updates.title = body.title;
  if (body.rpe !== undefined) updates.rpe = body.rpe;
  if (body.feel !== undefined) updates.feel = body.feel;
  if (body.pain !== undefined) updates.pain = body.pain;
  if (body.painNotes !== undefined) updates.painNotes = body.painNotes;
  if (body.notes !== undefined) updates.notes = body.notes;
  if (body.shoeName !== undefined) updates.shoeName = body.shoeName;
  if (body.treadmillDistanceM !== undefined) updates.treadmillDistanceM = body.treadmillDistanceM;
  if (body.treadmillInclinePct !== undefined)
    updates.treadmillInclinePct = body.treadmillInclinePct;

  const [updated] = await db
    .update(strideWorkout)
    .set(updates)
    .where(eq(strideWorkout.id, id))
    .returning();

  if (body.liftLogs) {
    await db.delete(strideStrengthLog).where(eq(strideStrengthLog.workoutId, id));
    const dateStr = existing.startAt.toISOString().slice(0, 10);
    if (body.liftLogs.length > 0) {
      await db.insert(strideStrengthLog).values(
        body.liftLogs.map((log) => ({
          id: `lift_${randomUUID()}`,
          workoutId: id,
          date: dateStr,
          templateName: log.templateName ?? null,
          exercise: log.exercise,
          sets: log.sets ?? null,
          reps: log.reps ?? null,
          weightLb: log.weightLb ?? null,
          notes: log.notes ?? null,
        })),
      );
    }
  }

  // Mirror numeric check-in fields to Intervals.icu when linked.
  // Never send `description` here: StrideCoach iOS is the single writer of the structured
  // `--- StrideCoach Check-In ---` / `--- StrideCoach Lift Log ---` / `--- StrideCoach Telemetry ---` blocks.
  if (updated?.intervalsActivityId) {
    const intervalsPatch: { icu_rpe?: number; feel?: number } = {};
    if (updated.rpe != null) intervalsPatch.icu_rpe = updated.rpe;
    if (updated.feel != null) intervalsPatch.feel = updated.feel;
    if (Object.keys(intervalsPatch).length > 0) {
      await updateIntervalsActivity(updated.intervalsActivityId, intervalsPatch).catch((err) =>
        console.error("[stride/checkin] intervals update failed:", err),
      );
    }
  }

  let strava: Awaited<ReturnType<typeof publishWorkoutToStrava>> | null = null;
  let stravaError: string | null = null;
  if (body.publishToStrava) {
    if (!isStravaPublishEnabled()) {
      stravaError =
        "Strava direct API publishing is disabled. Export the .fit file manually instead.";
    } else {
      try {
        strava = await publishWorkoutToStrava(id, {
          title: updated?.title,
        });
      } catch (err) {
        stravaError = err instanceof Error ? err.message : String(err);
      }
    }
  }

  return NextResponse.json({
    ok: true,
    workoutId: id,
    strava,
    stravaError,
  });
}
