import type { MobileActionPayload, MobileActionResponse, MobileBootstrap } from "@kch/perks-types";

export type BootstrapFetchResult =
  | { status: "ok"; bootstrap: MobileBootstrap }
  | { status: "unauthorized" }
  | { status: "error"; message: string };

export type ActionPostResult =
  | { status: "ok"; response: MobileActionResponse }
  | { status: "unauthorized" }
  | { status: "error"; message: string };

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const json = (await res.json()) as { error?: string; message?: string };
    if (typeof json.error === "string" && json.error.trim()) return json.error.trim();
    if (typeof json.message === "string" && json.message.trim()) return json.message.trim();
  } catch {
    // Ignore JSON parse error
  }
  return fallback;
}

export async function fetchPerksBootstrap(serverUrl: string): Promise<BootstrapFetchResult> {
  try {
    const res = await fetch(`${serverUrl}/api/mobile/bootstrap`, {
      method: "GET",
      credentials: "include",
      headers: { accept: "application/json" },
    });
    if (res.status === 401 || res.status === 403) {
      return { status: "unauthorized" };
    }
    if (!res.ok) {
      return {
        status: "error",
        message: await readErrorMessage(res, `Perks returned HTTP ${res.status}.`),
      };
    }
    const bootstrap = (await res.json()) as MobileBootstrap;
    return { status: "ok", bootstrap };
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Could not reach Perks server.",
    };
  }
}

export async function postPerksAction(
  serverUrl: string,
  payload: MobileActionPayload,
): Promise<ActionPostResult> {
  try {
    const res = await fetch(`${serverUrl}/api/mobile/action`, {
      method: "POST",
      credentials: "include",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (res.status === 401 || res.status === 403) {
      return { status: "unauthorized" };
    }
    if (!res.ok) {
      return {
        status: "error",
        message: await readErrorMessage(res, `Sync failed (HTTP ${res.status}).`),
      };
    }
    const response = (await res.json()) as MobileActionResponse;
    return { status: "ok", response };
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Network error while syncing to Perks.",
    };
  }
}
