import { NextResponse } from "next/server";
import { and, db, desc, eq, gte, lte, strideRawSegment, strideWorkout } from "@kch/db";
import { isStrideAuthorized } from "@/lib/stride/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isStrideAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const days = Math.min(3650, Math.max(1, Number(url.searchParams.get("days") ?? 30) || 30));
  const fromParam = url.searchParams.get("from");
  const toParam = url.searchParams.get("to");
  const sport = url.searchParams.get("sport");
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? 100) || 100));
  const includeSegments = url.searchParams.get("includeSegments") === "1";

  const fromDate = fromParam ? new Date(fromParam) : new Date(Date.now() - days * 86_400_000);
  const toDate = toParam ? new Date(toParam) : new Date();

  const conditions = [gte(strideWorkout.startAt, fromDate), lte(strideWorkout.startAt, toDate)];
  if (sport) conditions.push(eq(strideWorkout.sport, sport));

  const rows = await db
    .select()
    .from(strideWorkout)
    .where(and(...conditions))
    .orderBy(desc(strideWorkout.startAt))
    .limit(limit);

  const sanitized = rows.map((row) => {
    const { fitGzipBase64, ...rest } = row;
    return {
      ...rest,
      hasFitFile: Boolean(row.fitDriveFileId || fitGzipBase64),
    };
  });

  if (!includeSegments) {
    return NextResponse.json({ count: sanitized.length, workouts: sanitized });
  }

  const segments = await db
    .select({
      id: strideRawSegment.id,
      healthkitUuid: strideRawSegment.healthkitUuid,
      canonicalWorkoutId: strideRawSegment.canonicalWorkoutId,
      sport: strideRawSegment.sport,
      title: strideRawSegment.title,
      startAt: strideRawSegment.startAt,
      endAt: strideRawSegment.endAt,
      durationSec: strideRawSegment.durationSec,
      distanceM: strideRawSegment.distanceM,
      fitDriveFileId: strideRawSegment.fitDriveFileId,
    })
    .from(strideRawSegment)
    .where(and(gte(strideRawSegment.startAt, fromDate), lte(strideRawSegment.startAt, toDate)))
    .orderBy(desc(strideRawSegment.startAt))
    .limit(limit * 2);

  return NextResponse.json({ count: sanitized.length, workouts: sanitized, segments });
}
