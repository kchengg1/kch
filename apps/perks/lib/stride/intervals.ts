/**
 * Server-side Intervals.icu API helper for uploading native `.fit` activities,
 * replacing fragmented runs after stitching, migrating private activity messages,
 * and pushing enriched wellness data (including native Eight Sleep overnight HRV).
 *
 * Guardrail: NEVER writes to `activity.description` (prevents mirroring internal
 * notes onto public Strava descriptions). Any notes go strictly to private
 * Intervals.icu Activity Messages (`/api/v1/activity/{id}/messages`).
 */

import {
  buildSafeIntervalsUploadUrl,
  matchIntervalsActivityCandidate,
  sanitizeIntervalsActivityPatch,
  type IntervalsActivityCandidate,
} from "./guardrails";

const INTERVALS_UA = "curl/8.7.1";

function getIntervalsAuth(): { athleteId: string; authHeader: string } | null {
  const athleteId = process.env.INTERVALS_ATHLETE_ID?.trim();
  const apiKey = process.env.INTERVALS_API_KEY?.trim();
  if (!athleteId || !apiKey) return null;
  const encoded = Buffer.from(`API_KEY:${apiKey}`).toString("base64");
  return { athleteId, authHeader: `Basic ${encoded}` };
}

export interface IntervalsUploadResult {
  id: string;
  name?: string;
}

export interface IntervalsActivityMessage {
  id: number;
  content?: string | null;
  deleted?: string | null;
}

export async function uploadFitToIntervals(params: {
  fitBytes: Uint8Array;
  filename: string;
  name?: string;
  externalId?: string;
}): Promise<IntervalsUploadResult | null> {
  const auth = getIntervalsAuth();
  if (!auth) return null;

  const url = buildSafeIntervalsUploadUrl({
    athleteId: auth.athleteId,
    name: params.name,
    externalId: params.externalId,
  });

  const form = new FormData();
  const copy = new Uint8Array(params.fitBytes);
  form.append(
    "file",
    new Blob([copy], { type: "application/octet-stream" }),
    params.filename.endsWith(".fit") ? params.filename : `${params.filename}.fit`,
  );

  const res = await fetch(url, {
    method: "POST",
    headers: {
      authorization: auth.authHeader,
      "user-agent": INTERVALS_UA,
    },
    body: form,
  });

  if (!res.ok) {
    throw new Error(`Intervals.icu .fit upload failed (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as { id?: string; icu_activity_id?: string; name?: string };
  const id = data.id ?? data.icu_activity_id;
  if (!id) throw new Error("Intervals.icu upload succeeded without activity id.");
  return { id: String(id), name: data.name };
}

/**
 * Searches Intervals.icu activities around `startAt` to avoid uploading duplicate
 * `.fit` files when Strava or HealthFit already synced the workout.
 * Fails closed (`lookupSucceeded: false`) on any network/API error.
 */
export async function findMatchingIntervalsActivity(params: {
  sport: string;
  startAt: Date;
  movingSec: number;
  distanceM: number;
}): Promise<{ lookupSucceeded: boolean; matched: IntervalsActivityCandidate | null }> {
  const auth = getIntervalsAuth();
  if (!auth) return { lookupSucceeded: false, matched: null };

  const oldest = new Date(params.startAt.getTime() - 24 * 3_600_000).toISOString().slice(0, 10);
  const newest = new Date(params.startAt.getTime() + 24 * 3_600_000).toISOString().slice(0, 10);
  const url = new URL(
    `https://intervals.icu/api/v1/athlete/${encodeURIComponent(auth.athleteId)}/activities`,
  );
  url.searchParams.set("oldest", oldest);
  url.searchParams.set("newest", newest);

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        authorization: auth.authHeader,
        "user-agent": INTERVALS_UA,
      },
    });
    if (!res.ok) {
      return { lookupSucceeded: false, matched: null };
    }
    const candidates = (await res.json()) as IntervalsActivityCandidate[];
    if (!Array.isArray(candidates)) {
      return { lookupSucceeded: false, matched: null };
    }
    return {
      lookupSucceeded: true,
      matched: matchIntervalsActivityCandidate(params, candidates),
    };
  } catch {
    return { lookupSucceeded: false, matched: null };
  }
}

export async function fetchIntervalsActivityMessages(
  activityId: string,
): Promise<IntervalsActivityMessage[]> {
  const auth = getIntervalsAuth();
  if (!auth || !activityId) return [];

  try {
    const res = await fetch(
      `https://intervals.icu/api/v1/activity/${encodeURIComponent(activityId)}/messages`,
      {
        method: "GET",
        headers: {
          authorization: auth.authHeader,
          "user-agent": INTERVALS_UA,
        },
      },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as IntervalsActivityMessage[];
    return Array.isArray(data) ? data.filter((m) => !m.deleted && Boolean(m.content?.trim())) : [];
  } catch {
    return [];
  }
}

export async function postIntervalsActivityMessage(
  activityId: string,
  content: string,
): Promise<void> {
  const auth = getIntervalsAuth();
  const trimmed = content.trim();
  if (!auth || !activityId || !trimmed) return;

  const res = await fetch(
    `https://intervals.icu/api/v1/activity/${encodeURIComponent(activityId)}/messages`,
    {
      method: "POST",
      headers: {
        authorization: auth.authHeader,
        "user-agent": INTERVALS_UA,
        "content-type": "application/json",
      },
      body: JSON.stringify({ content: trimmed }),
    },
  );
  if (!res.ok) {
    throw new Error(`Intervals.icu message POST failed (${res.status}): ${await res.text()}`);
  }
}

export async function intervalsActivityExists(activityId: string): Promise<boolean | null> {
  const auth = getIntervalsAuth();
  if (!auth || !activityId) return null;

  try {
    const res = await fetch(
      `https://intervals.icu/api/v1/activity/${encodeURIComponent(activityId)}`,
      {
        method: "GET",
        headers: {
          authorization: auth.authHeader,
          "user-agent": INTERVALS_UA,
        },
      },
    );
    if (res.ok) return true;
    if (res.status === 404 || res.status === 410) return false;
    return null;
  } catch {
    return null;
  }
}

export async function deleteIntervalsActivity(activityId: string): Promise<void> {
  const auth = getIntervalsAuth();
  if (!auth || !activityId) return;

  const res = await fetch(
    `https://intervals.icu/api/v1/activity/${encodeURIComponent(activityId)}`,
    {
      method: "DELETE",
      headers: {
        authorization: auth.authHeader,
        "user-agent": INTERVALS_UA,
      },
    },
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Intervals.icu delete failed (${res.status}): ${await res.text()}`);
  }
}

export async function updateIntervalsActivity(
  activityId: string,
  payload: {
    name?: string;
    icu_rpe?: number;
    feel?: number;
  },
): Promise<void> {
  const auth = getIntervalsAuth();
  if (!auth || !activityId) return;

  const safePayload = sanitizeIntervalsActivityPatch(payload as Record<string, unknown>);
  if (Object.keys(safePayload).length === 0) return;

  const res = await fetch(
    `https://intervals.icu/api/v1/activity/${encodeURIComponent(activityId)}`,
    {
      method: "PUT",
      headers: {
        authorization: auth.authHeader,
        "user-agent": INTERVALS_UA,
        "content-type": "application/json",
      },
      body: JSON.stringify(safePayload),
    },
  );
  if (!res.ok) {
    throw new Error(`Intervals.icu update failed (${res.status}): ${await res.text()}`);
  }
}

export async function putIntervalsWellness(
  dateKey: string,
  payload: {
    sleepSecs?: number;
    sleepScore?: number;
    restingHR?: number;
    hrv?: number;
    respiration?: number;
    weight?: number;
    steps?: number;
    comments?: string;
  },
): Promise<void> {
  const auth = getIntervalsAuth();
  if (!auth) return;

  const res = await fetch(
    `https://intervals.icu/api/v1/athlete/${encodeURIComponent(auth.athleteId)}/wellness/${encodeURIComponent(dateKey)}`,
    {
      method: "PUT",
      headers: {
        authorization: auth.authHeader,
        "user-agent": INTERVALS_UA,
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    throw new Error(`Intervals.icu wellness PUT failed (${res.status}): ${await res.text()}`);
  }
}
