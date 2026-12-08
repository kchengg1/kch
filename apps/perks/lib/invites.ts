/** Pure helpers for friend invitations: email validation, URLs, and share copy. */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Normalises and validates an email address. Returns null when invalid. */
export function normalizeInviteEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return null;
  return email;
}

/** Normalises an optional friend name for display and pre-filling sign-up. */
export function normalizeInviteName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, 80);
}

/** Builds a personalised sign-up URL from the app base URL and invite token. */
export function buildInviteUrl(baseUrl: string, token: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "");
  return `${cleanBase}/signup?invite=${encodeURIComponent(token)}`;
}

/** Normalises an optional TestFlight URL (must be https://). */
export function normalizeTestflightUrl(raw: string | undefined | null): string | null {
  const val = raw?.trim();
  if (!val) return null;
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/** Short shareable message for iMessage / WhatsApp / clipboard. */
export function buildInviteShareText(p: {
  appName: string;
  inviteeName?: string;
  signupUrl: string;
  testflightUrl?: string | null;
}): string {
  const first = p.inviteeName?.trim().split(/\s+/)[0] || "";
  const greeting = first ? `Hey ${first}, ` : "";
  const ios = p.testflightUrl ? `\n\niPhone app (TestFlight): ${p.testflightUrl}` : "";
  return `${greeting}join me on ${p.appName} to track credit card perks and offers: ${p.signupUrl}${ios}`;
}
