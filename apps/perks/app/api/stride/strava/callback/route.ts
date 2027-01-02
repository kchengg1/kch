import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { isStravaPublishEnabled } from "@/lib/stride/guardrails";
import { getStravaClientCreds, saveStravaTokenResponse } from "@/lib/stride/strava";

export const dynamic = "force-dynamic";

const STRAVA_STATE_COOKIE = "stride_strava_oauth_state";

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function verifySignedState(state: string, secret: string): boolean {
  const parts = state.split(".");
  if (parts.length !== 3) return false;
  const [nonce, expStr, sig] = parts;
  if (!nonce || !expStr || !sig) return false;
  const expSec = Number(expStr);
  if (!Number.isFinite(expSec) || expSec < Math.floor(Date.now() / 1000)) return false;
  const expectedSig = createHmac("sha256", secret).update(`${nonce}.${expStr}`).digest("hex");
  return safeEqual(sig, expectedSig);
}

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

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? "";
  const cookieState = readCookie(request, STRAVA_STATE_COOKIE) ?? "";
  const signingSecret = process.env.STRIDE_API_KEY;

  if (
    !signingSecret ||
    !state ||
    !cookieState ||
    !safeEqual(state, cookieState) ||
    !verifySignedState(state, signingSecret)
  ) {
    return NextResponse.json({ error: "Invalid or expired OAuth state." }, { status: 401 });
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

  const response = NextResponse.json({
    ok: true,
    message: "Strava connected! StrideCoach can now publish single and stitched runs to Strava.",
    athleteId: data.athlete?.id ?? null,
  });
  response.cookies.delete(STRAVA_STATE_COOKIE);
  return response;
}
