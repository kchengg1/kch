import { timingSafeEqual } from "node:crypto";
import { runDailyEngagementCron } from "@/lib/notifications";
import { today } from "@/lib/perks";

export const dynamic = "force-dynamic";

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Called once a day by the scheduler (see vercel.json).
 * Runs the full Perks engagement & notification engine (Day-1 resets, Last-48h rescues,
 * 5% rotating activations, 30-day annual fee scorecards, personalized card news, stale
 * offers sync, MSR pace/milestones, Monthly Wrapped recap, Win-back) PLUS the
 * Monday + 25th weekly email digest — honoring user preferences, quiet hours, deduping,
 * and the max-1-automated-push/day cap.
 *
 * Pass ?force=1 to bypass day-of-week, dedupe, and quiet-hour gates for testing.
 */
export async function GET(request: Request) {
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  const now = today();
  const force = new URL(request.url).searchParams.get("force") === "1";
  const result = await runDailyEngagementCron({ today: now, force });
  return Response.json({
    ...result,
    /** Legacy field preserved for existing cron monitors. */
    sent: result.digestsSent + result.pushesSent,
  });
}
