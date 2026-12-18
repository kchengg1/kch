import { db, eq, strideOauthToken } from "@kch/db";
import { compressFitToBase64, decompressFitFromBase64 } from "./auth";

interface DriveConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  folderId?: string;
}

async function resolveDriveConfig(): Promise<DriveConfig | null> {
  const clientId = process.env.STRIDE_GDRIVE_CLIENT_ID ?? process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.STRIDE_GDRIVE_CLIENT_SECRET ?? process.env.GOOGLE_CLIENT_SECRET;
  const folderId = process.env.STRIDE_GDRIVE_FIT_FOLDER_ID;
  let refreshToken = process.env.STRIDE_GDRIVE_REFRESH_TOKEN;

  if (!refreshToken) {
    const [row] = await db
      .select()
      .from(strideOauthToken)
      .where(eq(strideOauthToken.provider, "google_drive"));
    refreshToken = row?.refreshToken ?? undefined;
  }

  if (!clientId || !clientSecret || !refreshToken) return null;
  return { clientId, clientSecret, refreshToken, folderId };
}

async function getDriveAccessToken(config: DriveConfig): Promise<string> {
  const [cached] = await db
    .select()
    .from(strideOauthToken)
    .where(eq(strideOauthToken.provider, "google_drive"));

  if (cached?.accessToken && cached.expiresAt && cached.expiresAt.getTime() > Date.now() + 60_000) {
    return cached.accessToken;
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    throw new Error(`Google Drive token refresh failed (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as { access_token: string; expires_in?: number };
  const expiresAt = new Date(Date.now() + (data.expires_in ?? 3500) * 1000);

  await db
    .insert(strideOauthToken)
    .values({
      provider: "google_drive",
      accessToken: data.access_token,
      refreshToken: config.refreshToken,
      expiresAt,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: strideOauthToken.provider,
      set: {
        accessToken: data.access_token,
        refreshToken: config.refreshToken,
        expiresAt,
        updatedAt: new Date(),
      },
    });

  return data.access_token;
}

export interface StoredFitReference {
  fitDriveFileId: string | null;
  fitGzipBase64: string | null;
}

/**
 * Stores a `.fit` binary in Google Drive when configured; otherwise falls back to
 * a gzipped base64 blob so stitching, Intervals.icu upload, and Strava publish
 * work immediately even before Google Drive OAuth is added to Vercel.
 */
export async function storeFitBinary(
  fitBytes: Uint8Array,
  filename: string,
): Promise<StoredFitReference> {
  const config = await resolveDriveConfig();
  if (!config) {
    return { fitDriveFileId: null, fitGzipBase64: compressFitToBase64(fitBytes) };
  }

  try {
    const token = await getDriveAccessToken(config);
    const boundary = `stride_fit_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const metadata: Record<string, unknown> = {
      name: filename,
      mimeType: "application/octet-stream",
    };
    if (config.folderId) {
      metadata.parents = [config.folderId];
    }

    const preamble = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
        metadata,
      )}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`,
      "utf8",
    );
    const epilogue = Buffer.from(`\r\n--${boundary}--`, "utf8");
    const body = Buffer.concat([preamble, Buffer.from(fitBytes), epilogue]);

    const res = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": `multipart/related; boundary=${boundary}`,
        },
        body,
      },
    );
    if (!res.ok) {
      throw new Error(`Drive upload failed (${res.status}): ${await res.text()}`);
    }
    const json = (await res.json()) as { id: string };
    return { fitDriveFileId: json.id, fitGzipBase64: null };
  } catch (err) {
    console.error("[stride/gdrive] upload failed, falling back to gzip cache:", err);
    return { fitDriveFileId: null, fitGzipBase64: compressFitToBase64(fitBytes) };
  }
}

/**
 * Loads a `.fit` binary from Google Drive or falls back to the gzipped DB cache.
 */
export async function loadFitBinary(ref: {
  fitDriveFileId?: string | null;
  fitGzipBase64?: string | null;
}): Promise<Uint8Array | null> {
  if (ref.fitGzipBase64) {
    return decompressFitFromBase64(ref.fitGzipBase64);
  }
  if (!ref.fitDriveFileId) return null;

  const config = await resolveDriveConfig();
  if (!config) {
    throw new Error("Google Drive credentials not configured to download stored .fit file.");
  }
  const token = await getDriveAccessToken(config);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(ref.fitDriveFileId)}?alt=media`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (!res.ok) {
    throw new Error(`Drive download failed (${res.status}): ${await res.text()}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}
