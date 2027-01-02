import { db, eq, strideOauthToken } from "@kch/db";
import { isStravaPublishEnabled } from "./guardrails";

/**
 * Server-side Strava API v3 client.
 * Manages OAuth token refresh (persisting rotated refresh tokens to Postgres)
 * and publishes single or stitched `.fit` files via `POST /api/v3/uploads`.
 */

interface StravaClientCreds {
  clientId: string;
  clientSecret: string;
}

export function getStravaClientCreds(): StravaClientCreds | null {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export async function saveStravaTokenResponse(data: {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  athlete?: Record<string, unknown>;
}): Promise<string> {
  const expiresAt = data.expires_at
    ? new Date(data.expires_at * 1000)
    : new Date(Date.now() + 5 * 3600 * 1000);

  await db
    .insert(strideOauthToken)
    .values({
      provider: "strava",
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? null,
      expiresAt,
      metaJson: data.athlete ?? null,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: strideOauthToken.provider,
      set: {
        accessToken: data.access_token,
        ...(data.refresh_token ? { refreshToken: data.refresh_token } : {}),
        expiresAt,
        ...(data.athlete ? { metaJson: data.athlete } : {}),
        updatedAt: new Date(),
      },
    });
  return data.access_token;
}

export async function getStravaAccessToken(): Promise<string> {
  const creds = getStravaClientCreds();
  if (!creds) {
    throw new Error(
      "Strava API credentials (STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET) are missing.",
    );
  }

  const [row] = await db
    .select()
    .from(strideOauthToken)
    .where(eq(strideOauthToken.provider, "strava"));

  if (row?.accessToken && row.expiresAt && row.expiresAt.getTime() > Date.now() + 120_000) {
    return row.accessToken;
  }

  const refreshToken = row?.refreshToken ?? process.env.STRAVA_REFRESH_TOKEN?.trim();
  if (!refreshToken) {
    throw new Error(
      "Strava is not connected yet. Authorize once at /api/stride/strava/auth or set STRAVA_REFRESH_TOKEN.",
    );
  }

  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });
  if (!res.ok) {
    throw new Error(`Strava token refresh failed (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_at?: number;
  };
  return saveStravaTokenResponse(data);
}

export function mapSportToStravaType(sport: string): string {
  switch (sport.toLowerCase()) {
    case "run":
      return "Run";
    case "strength":
      return "WeightTraining";
    case "mobility":
      return "Yoga";
    case "cycle":
      return "Ride";
    case "swim":
      return "Swim";
    case "walk":
      return "Walk";
    case "ski":
      return "AlpineSki";
    default:
      return "Workout";
  }
}

export interface StravaUploadStatus {
  uploadId: string;
  activityId: string | null;
  status: string;
  error: string | null;
}

export async function uploadFitToStrava(params: {
  fitBytes: Uint8Array;
  filename: string;
  name: string;
  sport: string;
  isIndoor?: boolean;
  externalId: string;
}): Promise<StravaUploadStatus> {
  if (!isStravaPublishEnabled()) {
    throw new Error(
      "Strava direct API publishing is disabled (set STRIDE_ENABLE_STRAVA_PUBLISH=true to override, or export the .fit file manually).",
    );
  }
  const token = await getStravaAccessToken();
  const form = new FormData();
  const copy = new Uint8Array(params.fitBytes);
  form.append(
    "file",
    new Blob([copy], { type: "application/octet-stream" }),
    params.filename.endsWith(".fit") ? params.filename : `${params.filename}.fit`,
  );
  form.append("data_type", "fit");
  form.append("name", params.name);
  // Guardrail: NEVER write a description into Strava uploads.
  form.append("sport_type", mapSportToStravaType(params.sport));
  form.append("trainer", params.isIndoor ? "1" : "0");
  form.append("external_id", params.externalId);

  const res = await fetch("https://www.strava.com/api/v3/uploads", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });

  if (!res.ok) {
    throw new Error(`Strava upload failed (${res.status}): ${await res.text()}`);
  }
  let payload = (await res.json()) as {
    id: number;
    id_str?: string;
    activity_id?: number | null;
    status?: string;
    error?: string | null;
  };
  const uploadId = payload.id_str ?? String(payload.id);

  // Brief poll (up to ~6s) so synchronous callers immediately receive activity_id when ready.
  for (let attempt = 0; attempt < 4 && !payload.activity_id && !payload.error; attempt++) {
    await new Promise((r) => setTimeout(r, 1500));
    const poll = await fetch(`https://www.strava.com/api/v3/uploads/${uploadId}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!poll.ok) break;
    payload = (await poll.json()) as typeof payload;
  }

  return {
    uploadId,
    activityId: payload.activity_id ? String(payload.activity_id) : null,
    status: payload.status ?? "processing",
    error: payload.error ?? null,
  };
}
