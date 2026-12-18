import { NextResponse } from "next/server";
import { z } from "zod";
import { db, strideStrengthLog, strideWorkout } from "@kch/db";
import { isStrideAuthorized } from "@/lib/stride/auth";
import { upsertDailyAndSleep } from "@/lib/stride/service";

export const dynamic = "force-dynamic";

const backfillWorkoutSchema = z.object({
  id: z.string().min(1),
  sport: z.string().min(1),
  title: z.string().min(1),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  movingSec: z.number().nonnegative(),
  elapsedSec: z.number().nonnegative(),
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
  trainingLoad: z.number().nullable().optional(),
  fitDriveFileId: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  source: z.string().default("healthfit_backfill"),
});

const backfillDailySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rhrBpm: z.number().nullable().optional(),
  hrvSdnnMs: z.number().nullable().optional(),
  respirationBrpm: z.number().nullable().optional(),
  spo2Pct: z.number().nullable().optional(),
  wristTempC: z.number().nullable().optional(),
  totalSteps: z.number().int().nullable().optional(),
  runningSteps: z.number().int().nullable().optional(),
  nonRunSteps: z.number().int().nullable().optional(),
  activeKcal: z.number().nullable().optional(),
  exerciseMin: z.number().int().nullable().optional(),
  standHours: z.number().int().nullable().optional(),
  mindfulMin: z.number().int().nullable().optional(),
  weightKg: z.number().nullable().optional(),
  vo2Max: z.number().nullable().optional(),
  source: z.string().default("healthfit_backfill"),
  sleep: z
    .object({
      source: z.string().default("healthfit_backfill"),
      sleepStart: z.string().nullable().optional(),
      sleepEnd: z.string().nullable().optional(),
      inBedSec: z.number().nullable().optional(),
      asleepSec: z.number().nullable().optional(),
      remSec: z.number().nullable().optional(),
      coreSec: z.number().nullable().optional(),
      deepSec: z.number().nullable().optional(),
      awakeSec: z.number().nullable().optional(),
      efficiency: z.number().nullable().optional(),
      wakeCount: z.number().int().nullable().optional(),
      wasNormalized: z.boolean().optional(),
    })
    .nullable()
    .optional(),
});

const backfillStrengthSchema = z.object({
  id: z.string().min(1),
  workoutId: z.string().nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  templateName: z.string().nullable().optional(),
  exercise: z.string().min(1),
  sets: z.number().int().nullable().optional(),
  reps: z.string().nullable().optional(),
  weightLb: z.number().nullable().optional(),
  notes: z.string().nullable().optional(),
});

const bodySchema = z.object({
  daily: z.array(backfillDailySchema).max(500).optional(),
  workouts: z.array(backfillWorkoutSchema).max(500).optional(),
  strengthLogs: z.array(backfillStrengthSchema).max(500).optional(),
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

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  let dailyCount = 0;
  for (const d of parsed.data.daily ?? []) {
    await upsertDailyAndSleep(d);
    dailyCount++;
  }

  let workoutCount = 0;
  for (const w of parsed.data.workouts ?? []) {
    await db
      .insert(strideWorkout)
      .values({
        id: w.id,
        sport: w.sport,
        title: w.title,
        startAt: new Date(w.startAt),
        endAt: new Date(w.endAt),
        movingSec: w.movingSec,
        elapsedSec: w.elapsedSec,
        distanceM: w.distanceM,
        elevGainM: w.elevGainM ?? null,
        elevLossM: w.elevLossM ?? null,
        avgPaceSecPerMi: w.avgPaceSecPerMi ?? null,
        gapSecPerMi: w.gapSecPerMi ?? null,
        avgHr: w.avgHr ?? null,
        maxHr: w.maxHr ?? null,
        avgCadenceSpm: w.avgCadenceSpm ?? null,
        avgPowerW: w.avgPowerW ?? null,
        maxPowerW: w.maxPowerW ?? null,
        gctMs: w.gctMs ?? null,
        verticalOscCm: w.verticalOscCm ?? null,
        verticalRatioPct: w.verticalRatioPct ?? null,
        strideLengthIn: w.strideLengthIn ?? null,
        workoutSteps: w.workoutSteps ?? null,
        activeKcal: w.activeKcal ?? null,
        weatherTempC: w.weatherTempC ?? null,
        weatherHumidityPct: w.weatherHumidityPct ?? null,
        isIndoor: w.isIndoor,
        trainingLoad: w.trainingLoad ?? null,
        fitDriveFileId: w.fitDriveFileId ?? null,
        notes: w.notes ?? null,
        stravaPublishStatus: "skipped",
        source: w.source,
      })
      .onConflictDoNothing({ target: strideWorkout.id });
    workoutCount++;
  }

  let strengthCount = 0;
  for (const l of parsed.data.strengthLogs ?? []) {
    await db
      .insert(strideStrengthLog)
      .values({
        id: l.id,
        workoutId: l.workoutId ?? null,
        date: l.date,
        templateName: l.templateName ?? null,
        exercise: l.exercise,
        sets: l.sets ?? null,
        reps: l.reps ?? null,
        weightLb: l.weightLb ?? null,
        notes: l.notes ?? null,
      })
      .onConflictDoNothing({ target: strideStrengthLog.id });
    strengthCount++;
  }

  return NextResponse.json({
    ok: true,
    dailyCount,
    workoutCount,
    strengthCount,
  });
}
