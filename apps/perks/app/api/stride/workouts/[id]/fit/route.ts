import { NextResponse } from "next/server";
import { db, eq, strideWorkout } from "@kch/db";
import { isStrideAuthorized } from "@/lib/stride/auth";
import { loadFitBinary } from "@/lib/stride/gdrive";
import { buildSummaryFallbackFit } from "@/lib/stride/service";

export const dynamic = "force-dynamic";

/**
 * Streams the stored raw or stitched `.fit` binary for a canonical workout so
 * StrideCoach iOS (or desktop/AI workflows) can share or manually upload it to
 * Strava (`https://www.strava.com/upload/select`) without requiring Strava's
 * commercial API.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isStrideAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const [workout] = await db.select().from(strideWorkout).where(eq(strideWorkout.id, id));
  if (!workout) {
    return NextResponse.json({ error: `Workout not found: ${id}` }, { status: 404 });
  }

  const fitBytes =
    (await loadFitBinary({
      fitDriveFileId: workout.fitDriveFileId,
      fitGzipBase64: workout.fitGzipBase64,
    })) ?? buildSummaryFallbackFit(workout);

  const datePrefix = workout.startAt.toISOString().slice(0, 10);
  const cleanTitle = workout.title
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  const filename = `StrideCoach_${datePrefix}_${cleanTitle || workout.id}.fit`;

  return new Response(Buffer.from(fitBytes), {
    status: 200,
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${filename}"`,
      "content-length": String(fitBytes.byteLength),
      "cache-control": "private, no-store",
    },
  });
}
