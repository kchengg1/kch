import { timingSafeEqual } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

function constantTimeMatch(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Authorizes private Stride API requests via `Authorization: Bearer <STRIDE_API_KEY>`.
 * Cron routes may additionally accept `CRON_SECRET`.
 */
export function isStrideAuthorized(
  request: Request,
  options?: { allowCronSecret?: boolean },
): boolean {
  const header = request.headers.get("authorization") ?? "";
  const apiKey = process.env.STRIDE_API_KEY;
  if (apiKey && constantTimeMatch(header, `Bearer ${apiKey}`)) {
    return true;
  }
  if (options?.allowCronSecret) {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret && constantTimeMatch(header, `Bearer ${cronSecret}`)) {
      return true;
    }
  }
  return false;
}

export function compressFitToBase64(fitBytes: Uint8Array): string {
  return gzipSync(Buffer.from(fitBytes), { level: 9 }).toString("base64");
}

export function decompressFitFromBase64(encoded: string): Uint8Array {
  return new Uint8Array(gunzipSync(Buffer.from(encoded, "base64")));
}

export function decodeBase64Bytes(encoded: string): Uint8Array {
  return new Uint8Array(Buffer.from(encoded, "base64"));
}
