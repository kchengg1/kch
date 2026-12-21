/**
 * Server-side Intervals.icu API helper for uploading native `.fit` activities,
 * replacing fragmented runs after stitching, and pushing enriched wellness data
 * (including native Eight Sleep overnight HRV and Sleep Fitness score).
 */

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

export async function uploadFitToIntervals(params: {
  fitBytes: Uint8Array;
  filename: string;
  name?: string;
  description?: string;
  externalId?: string;
}): Promise<IntervalsUploadResult | null> {
  const auth = getIntervalsAuth();
  if (!auth) return null;

  const url = new URL(
    `https://intervals.icu/api/v1/athlete/${encodeURIComponent(auth.athleteId)}/activities`,
  );
  if (params.name) url.searchParams.set("name", params.name);
  if (params.description) url.searchParams.set("description", params.description);
  if (params.externalId) url.searchParams.set("external_id", params.externalId);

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
    description?: string;
    icu_rpe?: number;
    feel?: number;
  },
): Promise<void> {
  const auth = getIntervalsAuth();
  if (!auth || !activityId) return;

  const res = await fetch(
    `https://intervals.icu/api/v1/activity/${encodeURIComponent(activityId)}`,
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
