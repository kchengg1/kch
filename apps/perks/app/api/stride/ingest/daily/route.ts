import { NextResponse } from "next/server";
import { z } from "zod";
import { isStrideAuthorized } from "@/lib/stride/auth";
import { upsertDailyAndSleep } from "@/lib/stride/service";

export const dynamic = "force-dynamic";

const sleepSchema = z.object({
  source: z.string().optional(),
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
  esOvernightHrvMs: z.number().nullable().optional(),
  esSleepFitnessScore: z.number().int().nullable().optional(),
  esRespirationBrpm: z.number().nullable().optional(),
  esHeartRateBpm: z.number().nullable().optional(),
  esBedTempC: z.number().nullable().optional(),
  esRoomTempC: z.number().nullable().optional(),
  esRawJson: z.record(z.string(), z.unknown()).nullable().optional(),
});

const dailyItemSchema = z.object({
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
  source: z.string().optional(),
  sleep: sleepSchema.nullable().optional(),
});

const bodySchema = z.union([
  dailyItemSchema,
  z.object({ days: z.array(dailyItemSchema).min(1).max(366) }),
]);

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

  const items = "days" in parsed.data ? parsed.data.days : [parsed.data];
  for (const item of items) {
    await upsertDailyAndSleep(item);
  }

  return NextResponse.json({ ok: true, upserted: items.length });
}
