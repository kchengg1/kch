import type { TabKey } from "../types";

export const CREDIT_EXPIRING_CATEGORY_ID = "credit_expiring";
export const MARK_CREDIT_USED_ACTION_ID = "MARK_CREDIT_USED";
export const PUSH_OPT_IN_COOLDOWN_DAYS = 14;

export type DeepLinkTarget =
  | { kind: "card"; cardId: string }
  | { kind: "tab"; tab: TabKey }
  | { kind: "offers" }
  | { kind: "points" }
  | { kind: "people" }
  | { kind: "pick" }
  | { kind: "referrals" }
  | { kind: "certificates" }
  | { kind: "catchUp"; cardId?: string }
  | { kind: "news" }
  | { kind: "settings" }
  | { kind: "notifications" }
  | { kind: "yearEnd"; tab?: "expiring" | "jan1" };

export type QuickActionCreditPayload = {
  benefitId: string;
  periodKey: string;
  amountCents?: number;
};

/**
 * Parses internal web paths (`/dashboard/...`), full `https://...` URLs,
 * or native `perks://...` deep links into a structured navigation target.
 */
export function parseDeepLinkUrl(raw: string | null | undefined): DeepLinkTarget | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let normalizedPath = "";
  let queryString = "";

  if (/^perks:\/\//i.test(trimmed)) {
    const withoutScheme = trimmed.replace(/^perks:\/\//i, "");
    const [pathPart, qs = ""] = withoutScheme.split("?");
    normalizedPath = `/${(pathPart ?? "").replace(/^\/+/, "")}`;
    queryString = qs;
  } else if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      normalizedPath = parsed.pathname;
      queryString = parsed.search.replace(/^\?/, "");
    } catch {
      return null;
    }
  } else if (trimmed.startsWith("/")) {
    const [pathPart, qs = ""] = trimmed.split("?");
    normalizedPath = pathPart ?? "";
    queryString = qs;
  } else {
    return null;
  }

  const cleaned = normalizedPath.replace(/\/+$/, "") || "/";
  const segments = cleaned
    .split("/")
    .filter(Boolean)
    .map((seg) => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    });

  // Strip optional leading "dashboard" prefix so `/dashboard/cards/123` and `perks://cards/123` unify.
  const parts = segments[0]?.toLowerCase() === "dashboard" ? segments.slice(1) : segments;

  if (parts.length === 0) {
    return { kind: "tab", tab: "today" };
  }

  const head = parts[0]!.toLowerCase();
  const second = parts[1];

  const params = new URLSearchParams(queryString);

  switch (head) {
    case "today":
    case "overview":
    case "home":
      return { kind: "tab", tab: "today" };
    case "wallet":
    case "cards":
      if (second) {
        return { kind: "card", cardId: second };
      }
      return { kind: "tab", tab: "wallet" };
    case "insights":
      return { kind: "tab", tab: "insights" };
    case "offers":
      return { kind: "offers" };
    case "people":
    case "friends":
    case "group":
      return { kind: "people" };
    case "points":
      if (second?.toLowerCase() === "certificates") {
        return { kind: "certificates" };
      }
      return { kind: "points" };
    case "certificates":
      return { kind: "certificates" };
    case "pick":
    case "which-card":
      return { kind: "pick" };
    case "bonuses":
    case "referrals":
      return { kind: "referrals" };
    case "catch-up":
    case "catchup":
    case "import": {
      const cardId = second || params.get("cardId") || undefined;
      return cardId ? { kind: "catchUp", cardId } : { kind: "catchUp" };
    }
    case "news":
      return { kind: "news" };
    case "settings":
      return { kind: "settings" };
    case "notifications":
      return { kind: "notifications" };
    case "year-end":
    case "yearend": {
      const tabParam = params.get("tab");
      return {
        kind: "yearEnd",
        tab: tabParam === "jan1" ? "jan1" : "expiring",
      };
    }
    default:
      return null;
  }
}

/**
 * Extracts credit usage info from a notification payload for the
 * iOS Lock Screen `MARK_CREDIT_USED` quick action.
 */
export function extractQuickActionCredit(
  data: Record<string, unknown> | null | undefined,
): QuickActionCreditPayload | null {
  if (!data || typeof data !== "object") return null;
  const benefitId = typeof data.benefitId === "string" ? data.benefitId.trim() : "";
  const periodKey = typeof data.periodKey === "string" ? data.periodKey.trim() : "";
  if (!benefitId || !periodKey) return null;

  let amountCents: number | undefined;
  if (
    typeof data.amountCents === "number" &&
    Number.isFinite(data.amountCents) &&
    data.amountCents > 0
  ) {
    amountCents = Math.round(data.amountCents);
  } else if (typeof data.amount === "number" && Number.isFinite(data.amount) && data.amount > 0) {
    amountCents = Math.round(data.amount);
  }

  return amountCents !== undefined
    ? { benefitId, periodKey, amountCents }
    : { benefitId, periodKey };
}

/**
 * Contextual opt-in banner guard: never prompt cold on login.
 * Show only when the user has >= 1 open card, hasn't enabled native push yet,
 * and hasn't dismissed the prompt within the cooldown window.
 */
export function shouldShowPushOptInBanner(input: {
  openCardCount: number;
  hasRegisteredDevice: boolean;
  permissionStatus: "granted" | "denied" | "undetermined" | "unavailable";
  dismissedAtIso: string | null;
  now?: Date;
}): boolean {
  if (input.openCardCount < 1) return false;
  if (input.hasRegisteredDevice) return false;
  if (input.permissionStatus === "unavailable" || input.permissionStatus === "denied") {
    return false;
  }
  if (input.dismissedAtIso) {
    const dismissedAt = new Date(input.dismissedAtIso);
    if (!Number.isNaN(dismissedAt.getTime())) {
      const now = input.now ?? new Date();
      const elapsedMs = now.getTime() - dismissedAt.getTime();
      const cooldownMs = PUSH_OPT_IN_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
      if (elapsedMs < cooldownMs) return false;
    }
  }
  return true;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Compact relative timestamp for the Notification Center ("Just now", "12m ago", "3h ago", "Nov 15"). */
export function formatRelativeNotificationTime(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const diff = Math.max(0, now.getTime() - at.getTime());
  if (diff < MINUTE_MS) return "Just now";
  if (diff < HOUR_MS) return `${Math.floor(diff / MINUTE_MS)}m ago`;
  if (diff < DAY_MS) return `${Math.floor(diff / HOUR_MS)}h ago`;
  if (diff < 7 * DAY_MS) return `${Math.floor(diff / DAY_MS)}d ago`;
  return at.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Formats an hour (0..23) as "12:00 AM", "9:00 AM", "10:00 PM". */
export function formatHourLabel(hour: number): string {
  const normalized = ((Math.round(hour) % 24) + 24) % 24;
  if (normalized === 0) return "12:00 AM";
  if (normalized === 12) return "12:00 PM";
  return normalized < 12 ? `${normalized}:00 AM` : `${normalized - 12}:00 PM`;
}

export function getDeviceTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && tz.trim().length > 0 ? tz : "America/New_York";
  } catch {
    return "America/New_York";
  }
}

export const MONTHLY_RECAP_WINDOW_DAYS = 7;

/**
 * Resolves whether the Monthly Wrapped recap card should render collapsed:
 * - Days 1–7 of the month: expanded by default (`false`), unless explicitly closed.
 * - Days 8–31 of the month: collapsed pill by default (`true`), unless explicitly opened.
 */
export function isWrappedCollapsed(
  today: string,
  monthKey: string,
  storedPref: string | null,
): boolean {
  if (storedPref === `open:${monthKey}`) return false;
  if (storedPref === `closed:${monthKey}` || storedPref === monthKey) return true;
  const day = Number(today.slice(8, 10));
  if (!Number.isFinite(day) || day < 1) return true;
  return day > MONTHLY_RECAP_WINDOW_DAYS;
}

/** Computes the next persisted preference token when toggling Monthly Wrapped open/closed. */
export function nextWrappedPref(monthKey: string, currentlyCollapsed: boolean): string {
  return currentlyCollapsed ? `open:${monthKey}` : `closed:${monthKey}`;
}
