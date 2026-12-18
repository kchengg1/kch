import { NextResponse } from "next/server";
import { z } from "zod";
import { isStrideAuthorized } from "@/lib/stride/auth";
import { publishWorkoutToStrava } from "@/lib/stride/service";

export const dynamic = "force-dynamic";

const publishSchema = z
  .object({
    title: z.string().min(1).optional(),
    description: z.string().optional(),
  })
  .optional();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isStrideAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  let overrides: { title?: string; description?: string } | undefined;
  try {
    const raw = await request.text();
    if (raw.trim()) {
      const parsed = publishSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Validation failed", details: parsed.error.flatten() },
          { status: 400 },
        );
      }
      overrides = parsed.data;
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const result = await publishWorkoutToStrava(id, overrides);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.startsWith("Workout not found") ? 404 : 502;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
