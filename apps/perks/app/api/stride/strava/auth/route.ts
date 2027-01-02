import { createHmac, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { isStrideAuthorized } from "@/lib/stride/auth";
import { isStravaPublishEnabled } from "@/lib/stride/guardrails";
import { getStravaClientCreds } from "@/lib/stride/strava";

export const dynamic = "force-dynamic";

const STRAVA_STATE_COOKIE = "stride_strava_oauth_state";

/**
 * Disabled by default (`STRIDE_ENABLE_STRAVA_PUBLISH !== "true"`).
 * When explicitly enabled, requires `Authorization: Bearer <STRIDE_API_KEY>` and
 * uses an ephemeral HMAC-signed CSRF nonce in `state` — NEVER `STRIDE_API_KEY`.
 */
export async function GET(request: Request) {
  if (!isStravaPublishEnabled()) {
    return NextResponse.json(
      {
        error:
          "Strava OAuth & direct publishing are disabled. Export .fit files manually from StrideCoach.",
      },
      { status: 410 },
    );
  }

  if (!isStrideAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const creds = getStravaClientCreds();
  const signingSecret = process.env.STRIDE_API_KEY;
  if (!creds || !signingSecret) {
    return NextResponse.json(
      { error: "STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET must be set in Vercel env vars." },
      { status: 500 },
    );
  }

  const url = new URL(request.url);
  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || url.origin;
  const redirectUri = `${origin}/api/stride/strava/callback`;

  const nonce = randomBytes(24).toString("hex");
  const expiresAtSec = Math.floor(Date.now() / 1000) + 600;
  const payload = `${nonce}.${expiresAtSec}`;
  const sig = createHmac("sha256", signingSecret).update(payload).digest("hex");
  const state = `${payload}.${sig}`;

  const authUrl = new URL("https://www.strava.com/oauth/authorize");
  authUrl.searchParams.set("client_id", creds.clientId);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("approval_prompt", "force");
  authUrl.searchParams.set("scope", "activity:write,activity:read_all");
  authUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(STRAVA_STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 600,
    path: "/api/stride/strava",
  });
  return response;
}
