import { NextResponse } from "next/server";
import { getStravaClientCreds } from "@/lib/stride/strava";

export const dynamic = "force-dynamic";

/**
 * One-time browser OAuth starter for Strava.
 * Visit `/api/stride/strava/auth?key=<STRIDE_API_KEY>` once to grant
 * `activity:write,activity:read_all` and persist the refresh token to Postgres.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key") ?? "";
  if (!process.env.STRIDE_API_KEY || key !== process.env.STRIDE_API_KEY) {
    return NextResponse.json({ error: "Pass ?key=<STRIDE_API_KEY>" }, { status: 401 });
  }

  const creds = getStravaClientCreds();
  if (!creds) {
    return NextResponse.json(
      { error: "STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET must be set in Vercel env vars." },
      { status: 500 },
    );
  }

  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || url.origin;
  const redirectUri = `${origin}/api/stride/strava/callback`;
  const authUrl = new URL("https://www.strava.com/oauth/authorize");
  authUrl.searchParams.set("client_id", creds.clientId);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("approval_prompt", "force");
  authUrl.searchParams.set("scope", "activity:write,activity:read_all");
  authUrl.searchParams.set("state", key);

  return NextResponse.redirect(authUrl);
}
