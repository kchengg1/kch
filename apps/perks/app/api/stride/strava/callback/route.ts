import { NextResponse } from "next/server";
import { getStravaClientCreds, saveStravaTokenResponse } from "@/lib/stride/strava";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? "";
  if (!process.env.STRIDE_API_KEY || state !== process.env.STRIDE_API_KEY) {
    return NextResponse.json({ error: "Invalid OAuth state." }, { status: 401 });
  }
  if (!code) {
    return NextResponse.json({ error: "Missing Strava OAuth code." }, { status: 400 });
  }

  const creds = getStravaClientCreds();
  if (!creds) {
    return NextResponse.json({ error: "Strava client credentials missing." }, { status: 500 });
  }

  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      code,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) {
    return NextResponse.json(
      { error: `Strava token exchange failed (${res.status})`, details: await res.text() },
      { status: 502 },
    );
  }
  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_at?: number;
    athlete?: Record<string, unknown>;
  };
  await saveStravaTokenResponse(data);

  return NextResponse.json({
    ok: true,
    message: "Strava connected! StrideCoach can now publish single and stitched runs to Strava.",
    athleteId: data.athlete?.id ?? null,
  });
}
