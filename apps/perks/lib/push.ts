import "server-only";
import webpush from "web-push";
import {
  and,
  db,
  eq,
  isNull,
  perksMobilePushToken,
  perksNotification,
  perksPushSubscription,
  perksVapid,
  sql,
} from "@kch/db";
import { appConfig } from "../app.config";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_BATCH_SIZE = 100;

/**
 * Web push. The signing keys (VAPID) are created the first time they are
 * needed and kept in the database, so there is nothing to set up in Vercel.
 */
async function vapidKeys() {
  const [row] = await db.select().from(perksVapid).where(eq(perksVapid.id, 1)).limit(1);
  if (row) return row;
  const keys = webpush.generateVAPIDKeys();
  await db
    .insert(perksVapid)
    .values({ id: 1, publicKey: keys.publicKey, privateKey: keys.privateKey })
    .onConflictDoNothing();
  // Re-read in case another request created the keys at the same moment.
  const [saved] = await db.select().from(perksVapid).where(eq(perksVapid.id, 1)).limit(1);
  return saved!;
}

export async function vapidPublicKey(): Promise<string> {
  return (await vapidKeys()).publicKey;
}

export type PushMessage = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  badge?: number;
  /** iOS Notification Action Category identifier (e.g. "credit_expiring"). */
  categoryId?: string;
  /** Extra payload forwarded to native clients inside notification data. */
  data?: Record<string, unknown>;
};

export type ExpoPushTicket = {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: { error?: string };
};

export function isExpoPushToken(token: string): boolean {
  return /^(Exponent|Expo)PushToken\[[^\]]+\]$/.test(token.trim());
}

/** Sends a batch of native Expo push notifications and returns delivered count + stale token IDs. */
export async function sendExpoPushBatch(
  tokens: { id: string; token: string }[],
  message: PushMessage,
  options?: { fetchImpl?: typeof fetch; badge?: number },
): Promise<{ delivered: number; invalidTokenIds: string[] }> {
  const validTokens = tokens.filter((t) => isExpoPushToken(t.token));
  if (validTokens.length === 0) return { delivered: 0, invalidTokenIds: [] };

  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  const badge = typeof message.badge === "number" ? message.badge : options?.badge;
  const url = message.url ?? "/dashboard";
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Encoding": "gzip, deflate",
    "Content-Type": "application/json",
  };
  if (process.env.EXPO_ACCESS_TOKEN) {
    headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  }

  let delivered = 0;
  const invalidTokenIds: string[] = [];

  for (let i = 0; i < validTokens.length; i += EXPO_BATCH_SIZE) {
    const chunk = validTokens.slice(i, i + EXPO_BATCH_SIZE);
    const payload = chunk.map((t) => ({
      to: t.token,
      title: message.title,
      body: message.body,
      sound: "default",
      ...(typeof badge === "number" ? { badge } : {}),
      ...(message.categoryId ? { categoryId: message.categoryId } : {}),
      data: {
        ...(message.data ?? {}),
        url,
        ...(message.tag ? { tag: message.tag } : {}),
      },
    }));

    try {
      const res = await fetchFn(EXPO_PUSH_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        console.error("[push] expo push HTTP error", res.status);
        continue;
      }
      const json = (await res.json()) as { data?: ExpoPushTicket[] };
      const tickets = Array.isArray(json.data) ? json.data : [];
      for (let idx = 0; idx < chunk.length; idx++) {
        const ticket = tickets[idx];
        if (!ticket) continue;
        if (ticket.status === "ok") {
          delivered++;
        } else if (ticket.details?.error === "DeviceNotRegistered") {
          invalidTokenIds.push(chunk[idx]!.id);
        } else {
          console.error("[push] expo ticket error", ticket.details?.error ?? ticket.message);
        }
      }
    } catch (err) {
      console.error("[push] expo push request failed", err);
    }
  }

  return { delivered, invalidTokenIds };
}

/**
 * Sends to every Web Push subscription AND native Expo mobile push token
 * the user turned notifications on for. Returns total devices delivered to.
 */
export async function sendPush(userId: string, message: PushMessage): Promise<number> {
  const [webSubs, mobileTokens] = await Promise.all([
    db.select().from(perksPushSubscription).where(eq(perksPushSubscription.userId, userId)),
    db.select().from(perksMobilePushToken).where(eq(perksMobilePushToken.userId, userId)),
  ]);

  if (webSubs.length === 0 && mobileTokens.length === 0) return 0;

  let delivered = 0;

  // 1. Web Push fan-out
  if (webSubs.length > 0) {
    const keys = await vapidKeys();
    const contact = process.env.EMAIL_FROM?.match(/<([^>]+)>/)?.[1] ?? appConfig.supportEmail;
    for (const s of webSubs) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({
            title: message.title,
            body: message.body,
            url: message.url ?? "/dashboard",
            tag: message.tag,
          }),
          {
            vapidDetails: {
              subject: `mailto:${contact}`,
              publicKey: keys.publicKey,
              privateKey: keys.privateKey,
            },
            TTL: 60 * 60 * 24,
          },
        );
        delivered++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // The browser dropped this subscription (app removed, permission revoked): forget it.
        if (status === 404 || status === 410) {
          await db
            .delete(perksPushSubscription)
            .where(
              and(eq(perksPushSubscription.id, s.id), eq(perksPushSubscription.userId, userId)),
            );
        } else {
          console.error("[push] web send failed", status ?? err);
        }
      }
    }
  }

  // 2. Native Expo Push fan-out
  if (mobileTokens.length > 0) {
    let badge = message.badge;
    if (typeof badge !== "number") {
      try {
        const [countRow] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(perksNotification)
          .where(
            and(
              eq(perksNotification.userId, userId),
              isNull(perksNotification.readAt),
              isNull(perksNotification.dismissedAt),
            ),
          );
        badge = countRow?.count ?? 0;
      } catch {
        badge = undefined;
      }
    }

    const expoRes = await sendExpoPushBatch(mobileTokens, message, { badge });
    delivered += expoRes.delivered;

    // Clean up any stale tokens Expo flagged as DeviceNotRegistered.
    for (const tokenId of expoRes.invalidTokenIds) {
      await db
        .delete(perksMobilePushToken)
        .where(and(eq(perksMobilePushToken.id, tokenId), eq(perksMobilePushToken.userId, userId)))
        .catch((err) => console.error("[push] stale token cleanup failed", err));
    }
  }

  return delivered;
}
