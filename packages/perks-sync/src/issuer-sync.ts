import type { StructuredOfferInput, SyncedPointsBalanceInput } from "@kch/perks-types";

export type SyncIssuer = "amex" | "chase" | "capital-one";

export const AMEX_OFFERS_URL = "https://global.americanexpress.com/offers/eligible";
export const AMEX_HOME_URL = "https://global.americanexpress.com/dashboard";
export const CHASE_OFFERS_URL =
  "https://secure.chase.com/web/auth/dashboard#/dashboard/merchantOffers/offer-hub";
export const CHASE_HOME_URL = "https://secure.chase.com/web/auth/dashboard";
export const CAPITAL_ONE_OFFERS_URL = "https://capitaloneoffers.com/";
export const CAPITAL_ONE_HOME_URL = "https://myaccounts.capitalone.com/accountSummary";

export const ISSUER_SYNC_CONFIG: Record<
  SyncIssuer,
  {
    label: string;
    fullName: string;
    domain: string;
    allowedDomains: string[];
    offersUrl: string;
    homeUrl: string;
    pointsUrl: string;
    defaultProgram: string;
    actionSource: "amex-webview" | "chase-webview" | "capital-one-webview";
  }
> = {
  amex: {
    label: "Amex",
    fullName: "American Express",
    domain: "americanexpress.com",
    allowedDomains: ["americanexpress.com"],
    offersUrl: AMEX_OFFERS_URL,
    homeUrl: AMEX_HOME_URL,
    pointsUrl: AMEX_HOME_URL,
    defaultProgram: "American Express Membership Rewards",
    actionSource: "amex-webview",
  },
  chase: {
    label: "Chase",
    fullName: "Chase",
    domain: "chase.com",
    allowedDomains: ["chase.com"],
    offersUrl: CHASE_OFFERS_URL,
    homeUrl: CHASE_HOME_URL,
    pointsUrl: CHASE_HOME_URL,
    defaultProgram: "Chase Ultimate Rewards",
    actionSource: "chase-webview",
  },
  "capital-one": {
    label: "Capital One",
    fullName: "Capital One",
    domain: "capitalone.com",
    allowedDomains: ["capitalone.com", "capitaloneoffers.com"],
    offersUrl: CAPITAL_ONE_OFFERS_URL,
    homeUrl: CAPITAL_ONE_HOME_URL,
    pointsUrl: CAPITAL_ONE_HOME_URL,
    defaultProgram: "Capital One Venture Rewards",
    actionSource: "capital-one-webview",
  },
};

export type AmexPageKind = "login" | "offers" | "dashboard" | "other";

export type DetectedPointsBalance = SyncedPointsBalanceInput & {
  source: "json" | "dom";
};

export type AmexBridgeCapture =
  | {
      kind: "offers";
      source: "json" | "dom";
      offers: StructuredOfferInput[];
      points: DetectedPointsBalance[];
      rawText: string;
      cardHint: string;
      accountToken: string;
      pageUrl: string;
    }
  | {
      kind: "points";
      source: "json" | "dom";
      points: DetectedPointsBalance[];
      pageUrl: string;
    }
  | {
      kind: "card_hint";
      cardHint: string;
      accountToken: string;
      pageUrl: string;
    }
  | {
      kind: "switcher_result";
      openedInPlace: boolean;
      pageUrl: string;
    };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const EXPIRY_RE =
  /(?:exp(?:ires?|\.)?|ends?|valid (?:through|until)|through)\s*(?:on\s*)?:?\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?|(\d+)\s*d(?:ays?)?\s*left|expires\s+in\s+(\d+)\s+days?|expires\s+(today|tomorrow)|(?:exp(?:ires?)?|ends?)\s+([a-z]{3,9})\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/i;

const SHORT_PROGRAM_LABELS: Record<string, string> = {
  "American Express Membership Rewards": "Amex MR",
  "Chase Ultimate Rewards": "Chase UR",
  "Capital One Venture Rewards": "Cap One Miles",
  "Hilton Honors": "Hilton",
  "Marriott Bonvoy": "Marriott",
  "Delta SkyMiles": "Delta",
  Hyatt: "Hyatt",
  "United MileagePlus": "United",
  "Southwest Rapid Rewards": "Southwest",
  "IHG One Rewards": "IHG",
  Aeroplan: "Aeroplan",
};

export function shortPointsProgramLabel(program: string): string {
  return SHORT_PROGRAM_LABELS[program] ?? program;
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function buildIsoDate(y: number, mo: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt.toISOString().slice(0, 10);
}

export function normalizeAmexExpiry(raw: unknown, today: string): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s) return null;

  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) {
    return buildIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }

  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
  if (slash) {
    const rawY = Number(slash[3]);
    return buildIsoDate(rawY < 100 ? 2000 + rawY : rawY, Number(slash[1]), Number(slash[2]));
  }

  const year = Number(today.slice(0, 4)) || new Date().getUTCFullYear();
  const rollForward = (mo: number, d: number) => {
    const thisYear = buildIsoDate(year, mo, d);
    return thisYear && thisYear < today ? buildIsoDate(year + 1, mo, d) : thisYear;
  };

  const m = EXPIRY_RE.exec(s) ?? EXPIRY_RE.exec(`Expires ${s}`);
  if (!m) return null;
  if (m[1] && m[2]) {
    if (!m[3]) return rollForward(Number(m[1]), Number(m[2]));
    const y = Number(m[3]);
    return buildIsoDate(y < 100 ? 2000 + y : y, Number(m[1]), Number(m[2]));
  }
  if (m[4]) return addDaysIso(today, Number(m[4]));
  if (m[5]) return addDaysIso(today, Number(m[5]));
  if (m[6]) return m[6].toLowerCase() === "today" ? today : addDaysIso(today, 1);
  if (m[7] && m[8]) {
    const mo = MONTHS.indexOf(m[7].slice(0, 3).toLowerCase()) + 1;
    if (mo === 0) return null;
    return m[9] ? buildIsoDate(Number(m[9]), mo, Number(m[8])) : rollForward(mo, Number(m[8]));
  }
  return null;
}

export function extractRewardCents(details: string): number | null {
  const rewards = [
    ...details.matchAll(
      /(?:get|earn|total of|up to)\s+(?:a\s+)?(?:total of\s+)?\$\s?([\d,]+(?:\.\d{1,2})?)/gi,
    ),
    ...details.matchAll(/\$\s?([\d,]+(?:\.\d{1,2})?)\s+(?:back|off|cash back|statement credit)/gi),
  ].map((m) => Math.round(Number(m[1]!.replace(/,/g, "")) * 100));
  return rewards.length > 0 ? Math.max(...rewards) : null;
}

/** Classify the current WebView URL for Amex, Chase, or Capital One so the sync dock shows contextual guidance. */
export function classifyIssuerUrl(url: string, issuer: SyncIssuer = "amex"): AmexPageKind {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const route = `${parsed.pathname}${parsed.hash}`.toLowerCase();
    const allowedDomains = ISSUER_SYNC_CONFIG[issuer].allowedDomains;
    const hostMatches = allowedDomains.some((d) => host === d || host.endsWith(`.${d}`));
    if (!hostMatches) return "other";
    if (
      route.includes("login") ||
      route.includes("logon") ||
      route.includes("auth/logon") ||
      route.includes("verify") ||
      route.includes("two-step") ||
      route.includes("mfa") ||
      route.includes("signin") ||
      host.startsWith("verified.")
    ) {
      return "login";
    }
    if (host.endsWith("capitaloneoffers.com") || route.includes("offer")) return "offers";
    if (
      route.includes("dashboard") ||
      route.includes("overview") ||
      route.includes("account") ||
      route.includes("summary") ||
      route.includes("reward") ||
      route.includes("ultimate")
    ) {
      return "dashboard";
    }
    return "other";
  } catch {
    return "other";
  }
}

export function classifyAmexUrl(url: string): AmexPageKind {
  return classifyIssuerUrl(url, "amex");
}

function firstString(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

const DEAL_RE =
  /(\bspend \$|\bget \$|\bearn |\$\s?\d[\d,.]* (back|off|cash back|statement credit)|\d+(?:\.\d+)?% (cash )?back|\d+(?:\.\d+)?x\s*(?:miles|points|\b)|points? per|membership rewards|statement credit|cash back)/i;

/** Decode HTML entities Amex embeds in JSON titles/descriptions (e.g. `&#174;`, `&amp;`). */
export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;|&rsquo;|&lsquo;/gi, "'")
    .replace(/&ndash;|&mdash;/gi, "-")
    .replace(/&nbsp;/gi, " ")
    .replace(/&reg;/gi, "®")
    .replace(/&trade;/gi, "™")
    .replace(/\s+/g, " ")
    .trim();
}

const CHASE_NOISE_LINE_RE =
  /^(add(ed)?( to card)?|add offer|offer added|view (details|offer|all)|terms( apply| & conditions)?|details|new|exclusive|vip|featured|offer details|shop now|activate|activated|save offer|saved|expiring soon|in-store|online|online only|in-store & online|all|shopping|travel|food & drink|all deals|offer status|not added|ways to shop|brand|sort by|recommended|back|sign out|home|offers|\+|\d+\s+results?|\d+)$/i;
const CHASE_ADDED_LINE_RE = /^(added( to card)?|offer added|activated|saved)$/i;
const CHASE_BARE_DEAL_RE =
  /^(?:up to )?(?:\$\s?[\d,]+(?:\.\d{1,2})?|\d+(?:\.\d+)?%) (?:cash )?back$/i;
const CHASE_EXPIRY_LINE_RE =
  /(?:exp(?:ires?|\.)?|ends?|valid (?:through|until)|through)\s*(?:on\s*)?:?\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?|(\d+)\s*d(?:ays?)?\s*left|expires\s+in\s+(\d+)\s+days?|expires\s+(today|tomorrow)/i;

function splitGluedChaseLine(line: string): string[] | null {
  const tail = /expiring soon$/i.exec(line);
  const body = tail ? line.slice(0, tail.index) : line;
  if (!/back$/i.test(body)) return null;
  for (let i = 1; i < body.length; i++) {
    const merchant = body.slice(0, i);
    const deal = body.slice(i);
    if (/\s$/.test(merchant) || !CHASE_BARE_DEAL_RE.test(deal)) continue;
    const pct = /(\d+(?:\.\d+)?)%/.exec(deal);
    if (pct && Number(pct[1]) > 100) continue;
    if (DEAL_RE.test(merchant) || CHASE_NOISE_LINE_RE.test(merchant)) return null;
    const cleanedMerchant = /^New[A-Z]/.test(merchant) ? merchant.slice(3) : merchant;
    return tail ? [cleanedMerchant, deal, "Expiring soon"] : [cleanedMerchant, deal];
  }
  return null;
}

/**
 * Parses Chase (or Amex) offers directly from rendered `document.body.innerText`
 * so multi-column mobile grids like Chase's Sapphire Reserve offers hub capture
 * every visible offer tile even when Chase's custom web components or JSON schema vary.
 */
export function parseIssuerOffersFromRawText(
  rawText: string,
  today: string,
): StructuredOfferInput[] {
  if (!rawText.trim()) return [];
  const rawLines = rawText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const lines = rawLines.flatMap((line) => splitGluedChaseLine(line) ?? [line]);
  const found: StructuredOfferInput[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!DEAL_RE.test(line) || CHASE_EXPIRY_LINE_RE.test(line)) continue;
    // Skip introductory marketing sentences like "Get cash back with these VIP-level offers."
    if (
      /these\s+[\w-]+\s+offers|earn\s+statement\s+credit\s+or\s+points\s+on\s+qualifying/i.test(
        line,
      )
    ) {
      continue;
    }

    // Merchant is the nearest non-noise, non-deal, non-expiry line above the deal (within 4 lines).
    let merchant = "";
    let merchantIdx = -1;
    let added = false;
    for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
      const prev = lines[j]!;
      if (CHASE_ADDED_LINE_RE.test(prev)) {
        added = true;
        continue;
      }
      if (DEAL_RE.test(prev) || CHASE_EXPIRY_LINE_RE.test(prev)) break;
      if (CHASE_NOISE_LINE_RE.test(prev)) continue;
      if (prev.length <= 90) {
        merchant = prev;
        merchantIdx = j;
        break;
      }
    }
    if (!merchant) continue;
    // Also check 1 line immediately above the merchant for a top-left tile badge ("Added").
    if (!added && merchantIdx > 0 && CHASE_ADDED_LINE_RE.test(lines[merchantIdx - 1]!)) {
      added = true;
    }

    // Check up to 3 lines below the deal for expiry or trailing Added status,
    // stopping before the next offer tile begins.
    let expiresOn: string | null = null;
    for (let k = i + 1; k < Math.min(lines.length, i + 4); k++) {
      const next = lines[k]!;
      if (DEAL_RE.test(next)) break;
      if (!expiresOn && CHASE_EXPIRY_LINE_RE.test(next)) {
        expiresOn = normalizeAmexExpiry(next, today);
        continue;
      }
      if (CHASE_ADDED_LINE_RE.test(next)) {
        // If "Added" sits immediately before "<NextMerchant>\n<NextDeal>", it's the next tile's badge.
        const afterNext = lines[k + 1] ?? "";
        const afterAfter = lines[k + 2] ?? "";
        if (afterNext && !CHASE_NOISE_LINE_RE.test(afterNext) && DEAL_RE.test(afterAfter)) {
          break;
        }
        added = true;
        continue;
      }
      if (!CHASE_NOISE_LINE_RE.test(next)) break;
    }

    const details = line.slice(0, 300);
    found.push({
      merchant: merchant.slice(0, 120),
      details,
      valueCents: extractRewardCents(details),
      expiresOn,
      added,
    });
  }

  return mergeCapturedOffers([], found);
}

function parseOfferRecord(
  item: unknown,
  today: string,
  defaultAdded = false,
): StructuredOfferInput | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const r = item as Record<string, unknown>;
  const merchantObj =
    r.merchantDetails && typeof r.merchantDetails === "object" && !Array.isArray(r.merchantDetails)
      ? (r.merchantDetails as Record<string, unknown>)
      : r.merchant && typeof r.merchant === "object" && !Array.isArray(r.merchant)
        ? (r.merchant as Record<string, unknown>)
        : null;
  const offerObj =
    r.offerDetails && typeof r.offerDetails === "object" && !Array.isArray(r.offerDetails)
      ? (r.offerDetails as Record<string, unknown>)
      : null;

  const statusRaw = (
    firstString(r, [
      "status",
      "enrollment_status",
      "enrollmentStatus",
      "offer_status",
      "offerStatus",
      "offerStatusName",
    ]) || (offerObj ? firstString(offerObj, ["status", "offerStatus", "offerStatusName"]) : "")
  ).toUpperCase();
  if (statusRaw === "EXPIRED" || statusRaw === "REDEEMED" || statusRaw === "REMOVED") {
    return null;
  }

  const merchantRaw =
    firstString(r, [
      "name",
      "merchant",
      "merchant_name",
      "merchantName",
      "merchantDisplayName",
      "offerDisplayName",
      "title",
      "short_name",
      "shortName",
      "brand",
    ]) ||
    (merchantObj
      ? firstString(merchantObj, ["merchantName", "merchantDisplayName", "name", "dbaName"])
      : "") ||
    (offerObj ? firstString(offerObj, ["merchantName", "offerDisplayName", "title"]) : "");
  const merchant = decodeHtmlEntities(merchantRaw).slice(0, 120);
  if (!merchant) return null;

  const detailsRaw =
    firstString(r, [
      "short_description",
      "shortDescription",
      "details",
      "description",
      "offer_description",
      "offerDescription",
      "offerText",
      "rewardText",
      "subtitle",
      "long_description",
      "longDescription",
    ]) ||
    (offerObj
      ? firstString(offerObj, [
          "offerText",
          "shortDescription",
          "offerDescription",
          "description",
          "rewardText",
        ])
      : "");
  let details = decodeHtmlEntities(detailsRaw).slice(0, 300);

  if (!details) {
    const src = offerObj ?? r;
    const pct =
      typeof src.percentBack === "number"
        ? src.percentBack
        : typeof src.cashBackPercent === "number"
          ? src.cashBackPercent
          : null;
    const cash =
      typeof src.cashBackAmount === "number"
        ? src.cashBackAmount
        : typeof src.offerValue === "number"
          ? src.offerValue
          : null;
    if (pct && pct > 0 && pct <= 100) {
      details = `${pct}% cash back`;
    } else if (cash && cash > 0) {
      details = `$${cash} cash back`;
    }
  }

  const expiresRaw =
    r.expiry_date ??
    r.expiryDate ??
    r.expiration_date ??
    r.expirationDate ??
    r.offerEndDate ??
    r.offer_end_date ??
    r.expiresOn ??
    r.expires_on ??
    r.end_date ??
    r.endDate ??
    r.valid_until ??
    r.validUntil ??
    offerObj?.expirationDate ??
    offerObj?.offerEndDate ??
    offerObj?.endDate;
  const expiresOn = normalizeAmexExpiry(expiresRaw, today);

  const added =
    defaultAdded ||
    r.added === true ||
    r.enrolled === true ||
    r.activated === true ||
    r.is_enrolled === true ||
    r.isEnrolled === true ||
    offerObj?.activated === true ||
    statusRaw === "ENROLLED" ||
    statusRaw === "ADDED" ||
    statusRaw === "SAVED" ||
    statusRaw === "ACTIVATED";

  if (!details && !added) return null;

  const valueCents =
    typeof r.valueCents === "number" && Number.isInteger(r.valueCents) && r.valueCents >= 0
      ? r.valueCents
      : details
        ? extractRewardCents(details)
        : null;

  // Filter out issuer cross-sell ads (e.g. Amex High Yield Savings, Travel Insurance)
  // that carry neither an expiry date nor real spend/earn deal terms.
  if (!added && !expiresOn && valueCents === null && !DEAL_RE.test(details)) {
    return null;
  }

  return { merchant, details, valueCents, expiresOn, added };
}

export function structuredOfferKey(o: StructuredOfferInput): string {
  return `${o.merchant.trim().toLowerCase()}|${o.details.trim().toLowerCase()}|${o.expiresOn ?? ""}`;
}

/**
 * Stable fingerprint of a captured offer batch so background re-fetches of the
 * exact card just saved do not immediately pop back up as unsaved offers.
 */
export function offerBatchFingerprint(offers: StructuredOfferInput[], accountToken = ""): string {
  const keys = offers.map((o) => `${structuredOfferKey(o)}|${o.added ? "1" : "0"}`).sort();
  return `${accountToken.trim()}|${keys.length}|${keys.slice(0, 12).join(";")}`;
}

export function mergeCapturedOffers(
  existing: StructuredOfferInput[],
  incoming: StructuredOfferInput[],
): StructuredOfferInput[] {
  const byKey = new Map<string, StructuredOfferInput>();
  const byMerchantExpiry = new Map<string, string>();

  const upsert = (o: StructuredOfferInput) => {
    const key = structuredOfferKey(o);
    const merchantExpKey = `${o.merchant.trim().toLowerCase()}|${o.expiresOn ?? ""}`;
    const existingExact = byKey.get(key);
    if (existingExact) {
      byKey.set(key, {
        ...existingExact,
        details: existingExact.details || o.details,
        valueCents: existingExact.valueCents ?? o.valueCents ?? null,
        added: Boolean(existingExact.added || o.added),
      });
      return;
    }

    // Collapse an "Added to Card" summary entry (blank details) into its full offer when present.
    const priorKey = byMerchantExpiry.get(merchantExpKey);
    if (priorKey) {
      const prior = byKey.get(priorKey);
      if (prior && (!prior.details || !o.details)) {
        const merged: StructuredOfferInput = {
          merchant: prior.merchant,
          details: o.details || prior.details,
          valueCents: o.valueCents ?? prior.valueCents ?? null,
          expiresOn: prior.expiresOn ?? o.expiresOn ?? null,
          added: Boolean(prior.added || o.added),
        };
        const mergedKey = structuredOfferKey(merged);
        byKey.delete(priorKey);
        byKey.set(mergedKey, merged);
        byMerchantExpiry.set(merchantExpKey, mergedKey);
        return;
      }
    }

    byKey.set(key, o);
    if (!byMerchantExpiry.has(merchantExpKey)) {
      byMerchantExpiry.set(merchantExpKey, key);
    }
  };

  for (const o of existing) upsert(o);
  for (const o of incoming) upsert(o);
  return [...byKey.values()];
}

/**
 * Extracts structured offers from an intercepted Amex or Chase JSON response
 * (e.g. `ReadCardAccountOffersList.v1` or Chase `merchantOffers`) or DOM offer list.
 */
export function parseAmexOffersPayload(raw: unknown, today: string): StructuredOfferInput[] {
  const buckets: { list: unknown[]; defaultAdded: boolean }[] = [];
  const collect = (node: unknown, depth = 0) => {
    if (!node || typeof node !== "object" || depth > 6) return;
    if (Array.isArray(node)) {
      buckets.push({ list: node, defaultAdded: false });
      for (const el of node.slice(0, 40)) {
        if (el && typeof el === "object") collect(el, depth + 1);
      }
      return;
    }
    const obj = node as Record<string, unknown>;
    const arrayKeys: { key: string; defaultAdded: boolean }[] = [
      { key: "offers", defaultAdded: false },
      { key: "offerList", defaultAdded: false },
      { key: "merchantOffers", defaultAdded: false },
      { key: "merchantOfferList", defaultAdded: false },
      { key: "cardOffers", defaultAdded: false },
      { key: "customerOffers", defaultAdded: false },
      { key: "rewardOffers", defaultAdded: false },
      { key: "featuredOffers", defaultAdded: false },
      { key: "vipOffers", defaultAdded: false },
      { key: "eligibleOffers", defaultAdded: false },
      { key: "eligible_offers", defaultAdded: false },
      { key: "availableOffers", defaultAdded: false },
      { key: "available_offers", defaultAdded: false },
      { key: "enrolledOffers", defaultAdded: true },
      { key: "enrolled_offers", defaultAdded: true },
      { key: "addedOffers", defaultAdded: true },
      { key: "added_offers", defaultAdded: true },
      { key: "activatedOffers", defaultAdded: true },
      { key: "items", defaultAdded: false },
    ];
    for (const { key, defaultAdded } of arrayKeys) {
      if (Array.isArray(obj[key])) {
        buckets.push({ list: obj[key] as unknown[], defaultAdded });
      }
    }
    for (const nestedKey of [
      "data",
      "result",
      "response",
      "payload",
      "body",
      "customerOffers",
      "offerCategories",
      "categories",
      "offerDetails",
    ]) {
      if (obj[nestedKey] && typeof obj[nestedKey] === "object") {
        collect(obj[nestedKey], depth + 1);
      }
    }
  };
  collect(raw, 0);

  const parsed: StructuredOfferInput[] = [];
  for (const { list, defaultAdded } of buckets) {
    for (const entry of list) {
      const offer = parseOfferRecord(entry, today, defaultAdded);
      if (offer) parsed.push(offer);
    }
  }
  return mergeCapturedOffers([], parsed);
}

const POINTS_BALANCE_KEYS = [
  "membership_rewards_points",
  "membershipRewardsPoints",
  "ultimateRewardsPoints",
  "ultimate_rewards_points",
  "available_points",
  "availablePoints",
  "total_points",
  "totalPoints",
  "points_balance",
  "pointsBalance",
  "rewards_balance",
  "rewardsBalance",
  "totalRewardsPoints",
  "availableRewardsPoints",
  "rewardsPointsBalance",
  "point_balance",
  "pointBalance",
  "current_points",
  "currentPoints",
  "mr_points",
  "ur_points",
  "available_miles",
  "availableMiles",
  "total_miles",
  "totalMiles",
  "miles_balance",
  "milesBalance",
  "rewards_miles",
  "rewardsMiles",
  "reward_miles",
  "rewardMiles",
  "ventureMiles",
] as const;

const POINTS_OFFER_EXCLUDE_KEYS = [
  "short_description",
  "shortDescription",
  "expiry_date",
  "expiryDate",
  "offer_id",
  "offerId",
  "merchant_name",
  "merchantName",
];

function inferPointsProgram(hint: string, issuer: SyncIssuer): string {
  const h = hint.toLowerCase();
  if (/hilton/.test(h)) return "Hilton Honors";
  if (/marriott|bonvoy/.test(h)) return "Marriott Bonvoy";
  if (/delta|skymiles/.test(h)) return "Delta SkyMiles";
  if (/hyatt/.test(h)) return "Hyatt";
  if (/united|mileageplus/.test(h)) return "United MileagePlus";
  if (/southwest|rapid rewards/.test(h)) return "Southwest Rapid Rewards";
  if (/\bihg\b/.test(h)) return "IHG One Rewards";
  if (/aeroplan/.test(h)) return "Aeroplan";
  if (/capital one|venture/.test(h)) return "Capital One Venture Rewards";
  if (/ultimate rewards|\bur\b|chase/.test(h)) return "Chase Ultimate Rewards";
  if (/membership rewards|\bmr\b|amex|american express/.test(h)) {
    return "American Express Membership Rewards";
  }
  return ISSUER_SYNC_CONFIG[issuer].defaultProgram;
}

function parsePointsInteger(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) {
    const n = Math.round(v);
    return n >= 100 && n <= 50_000_000 ? n : null;
  }
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (!/^[\d,]+(?:\.\d+)?$/.test(trimmed)) return null;
    const n = Math.round(Number(trimmed.replace(/,/g, "")));
    return Number.isFinite(n) && n >= 100 && n <= 50_000_000 ? n : null;
  }
  return null;
}

/**
 * Extracts loyalty points balances from Amex or Chase JSON responses while
 * ignoring individual offer objects so promo copy never pollutes balances.
 */
export function extractPointsBalancesFromJson(
  raw: unknown,
  issuer: SyncIssuer,
): DetectedPointsBalance[] {
  const out = new Map<string, DetectedPointsBalance>();

  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 6) return;
    if (Array.isArray(node)) {
      for (const item of node.slice(0, 60)) walk(item, depth + 1);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (POINTS_OFFER_EXCLUDE_KEYS.some((k) => k in obj)) return;

    const currency = firstString(obj, ["currency", "currencyCode", "unit", "rewardUnit"]);
    const isCashCurrency = /^(usd|\$|cash|dollars?)$/i.test(currency);
    if (!isCashCurrency) {
      const hint = [
        firstString(obj, [
          "program",
          "programName",
          "program_name",
          "loyaltyProgram",
          "loyalty_program",
          "rewardProgram",
          "reward_program",
          "rewardType",
          "reward_type",
          "description",
          "productName",
          "product_name",
        ]),
        currency,
      ]
        .filter(Boolean)
        .join(" ");

      for (const key of POINTS_BALANCE_KEYS) {
        if (!(key in obj)) continue;
        const balance = parsePointsInteger(obj[key]);
        if (balance === null) continue;
        const program = inferPointsProgram(`${hint} ${key}`, issuer);
        out.set(program, { program, balance, source: "json" });
        break;
      }
    }

    for (const val of Object.values(obj).slice(0, 40)) {
      if (val && typeof val === "object") walk(val, depth + 1);
    }
  };

  walk(raw, 0);
  return [...out.values()];
}

const OFFER_CONTEXT_BEFORE_RE =
  /(?:spend|earn|get|bonus|offer|up to|after you spend|\$|worth|\+)\s*[^.\n]{0,28}$/i;

/**
 * Extracts high-confidence points balances from visible Amex or Chase page text,
 * rejecting promotional offer sentences like "Spend $500, earn 2,500 points".
 */
export function extractPointsBalancesFromText(
  text: string,
  issuer: SyncIssuer,
): DetectedPointsBalance[] {
  if (!text.trim()) return [];
  const normalized = text.replace(/\r\n?/g, "\n");
  const out = new Map<string, DetectedPointsBalance>();

  const patterns: { re: RegExp; program: string }[] =
    issuer === "chase"
      ? [
          {
            re: /Ultimate Rewards[®™]?\s*(?:Points|Balance)?\s*[:\-\n]\s*([\d,]{3,10})\b/gi,
            program: "Chase Ultimate Rewards",
          },
          {
            re: /\b([\d,]{3,10})\s*(?:Ultimate Rewards[®™]?|UR)\s*(?:Points|pts)\b/gi,
            program: "Chase Ultimate Rewards",
          },
          {
            re: /Available\s+Points\s*[:\-\n]\s*([\d,]{3,10})\b/gi,
            program: "Chase Ultimate Rewards",
          },
        ]
      : issuer === "capital-one"
        ? [
            {
              re: /(?:Venture\s*(?:Miles|Rewards)?|Rewards\s*Miles|Available\s*Miles)\s*[:\-\n]\s*([\d,]{3,10})\b/gi,
              program: "Capital One Venture Rewards",
            },
            {
              re: /\b([\d,]{3,10})\s*(?:Venture\s*)?Miles\b/gi,
              program: "Capital One Venture Rewards",
            },
            {
              re: /Rewards\s+Balance\s*[:\-\n]\s*([\d,]{3,10})\s*(?:miles|pts|points)?\b/gi,
              program: "Capital One Venture Rewards",
            },
          ]
        : [
            {
              re: /Membership Rewards[®™]?\s*(?:Points|Balance)?\s*[:\-\n]\s*([\d,]{3,10})\b/gi,
              program: "American Express Membership Rewards",
            },
            {
              re: /\b([\d,]{3,10})\s*(?:Membership Rewards[®™]?|MR)\s*(?:Points|pts)\b/gi,
              program: "American Express Membership Rewards",
            },
            {
              re: /Available\s+Points\s*[:\-\n]\s*([\d,]{3,10})\b/gi,
              program: "American Express Membership Rewards",
            },
          ];

  for (const { re, program } of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(normalized)) !== null) {
      const before = normalized.slice(Math.max(0, m.index - 40), m.index);
      if (OFFER_CONTEXT_BEFORE_RE.test(before)) continue;
      const balance = parsePointsInteger(m[1]);
      if (balance === null) continue;
      if (!out.has(program)) {
        out.set(program, { program, balance, source: "dom" });
      }
    }
  }
  return [...out.values()];
}

export function mergeDetectedPoints(
  existing: DetectedPointsBalance[],
  incoming: DetectedPointsBalance[],
): DetectedPointsBalance[] {
  const byProgram = new Map<string, DetectedPointsBalance>();
  for (const item of existing) {
    byProgram.set(item.program, item);
  }
  for (const item of incoming) {
    const prior = byProgram.get(item.program);
    if (!prior || item.source === "json" || prior.source === "dom") {
      byProgram.set(item.program, item);
    }
  }
  return [...byProgram.values()];
}

export function detectIssuerFromUrl(url: string): SyncIssuer | null {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === "chase.com" || host.endsWith(".chase.com")) return "chase";
    if (
      host === "capitalone.com" ||
      host.endsWith(".capitalone.com") ||
      host === "capitaloneoffers.com" ||
      host.endsWith(".capitaloneoffers.com")
    ) {
      return "capital-one";
    }
    if (host === "americanexpress.com" || host.endsWith(".americanexpress.com")) return "amex";
    return null;
  } catch {
    return null;
  }
}

function inferIssuerFromUrl(url: string, fallback: SyncIssuer): SyncIssuer {
  return detectIssuerFromUrl(url) ?? fallback;
}

/** Parse a `postMessage` JSON string sent from `AMEX_WEBVIEW_BRIDGE_JS`. */
export function parseAmexBridgeMessage(
  rawData: string,
  today: string,
  issuer: SyncIssuer = "amex",
): AmexBridgeCapture | null {
  let msg: unknown;
  try {
    msg = JSON.parse(rawData);
  } catch {
    return null;
  }
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return null;
  const r = msg as Record<string, unknown>;
  const kind = typeof r.kind === "string" ? r.kind : "";
  const cardHint = typeof r.cardHint === "string" ? r.cardHint.trim().slice(0, 400) : "";
  const accountToken =
    typeof r.accountToken === "string" ? r.accountToken.trim().slice(0, 120) : "";
  const pageUrl = typeof r.pageUrl === "string" ? r.pageUrl : "";
  const activeIssuer = inferIssuerFromUrl(pageUrl, issuer);

  if (kind === "amex_json") {
    const offers = parseAmexOffersPayload(r.payload, today);
    const points = extractPointsBalancesFromJson(r.payload, activeIssuer);
    if (offers.length === 0 && points.length === 0) return null;
    if (offers.length === 0 && points.length > 0) {
      return { kind: "points", source: "json", points, pageUrl };
    }
    return {
      kind: "offers",
      source: "json",
      offers,
      points,
      rawText: "",
      cardHint,
      accountToken,
      pageUrl,
    };
  }

  if (kind === "points_json") {
    const points = extractPointsBalancesFromJson(r.payload, activeIssuer);
    if (points.length === 0) return null;
    return { kind: "points", source: "json", points, pageUrl };
  }

  if (kind === "amex_dom") {
    const domOffers = parseAmexOffersPayload(r.offers, today);
    const rawText = typeof r.rawText === "string" ? r.rawText.trim() : "";
    const textOffers = rawText ? parseIssuerOffersFromRawText(rawText, today) : [];
    const offers = mergeCapturedOffers(domOffers, textOffers);
    const points = extractPointsBalancesFromText(rawText, activeIssuer);
    if (offers.length === 0 && !rawText && points.length === 0) return null;
    return {
      kind: "offers",
      source: "dom",
      offers,
      points,
      rawText,
      cardHint,
      accountToken,
      pageUrl,
    };
  }

  if (kind === "amex_card_hint" && (cardHint || accountToken)) {
    return { kind: "card_hint", cardHint, accountToken, pageUrl };
  }

  if (kind === "amex_switcher_result") {
    return {
      kind: "switcher_result",
      openedInPlace: Boolean(r.openedInPlace),
      pageUrl,
    };
  }

  return null;
}

/**
 * Injected before page scripts execute inside the Amex / Chase WebView.
 * - Passively indexes accountToken -> card product name from issuer account JSON
 *   so switching cards always identifies the single active card cleanly.
 * - Passively captures offers JSON AND loyalty points balances (Amex MR, Chase UR,
 *   and co-brand balances) from issuer API responses.
 * - Exposes `window.__perksCaptureAmex()` for on-demand DOM/text/points capture
 *   and `window.__perksOpenAmexCardSwitcher()` for 1-tap card switching.
 * Never reads passwords or form inputs.
 */
export const AMEX_WEBVIEW_BRIDGE_JS = `
(function() {
  if (window.__perksAmexBridgeInstalled) return;
  window.__perksAmexBridgeInstalled = true;

  var accountMap = {};
  var lastActiveToken = "";

  function currentIssuerHost() {
    try {
      var h = window.location.hostname || "";
      if (/(^|\\.)americanexpress\\.com$/i.test(h)) return "amex";
      if (/(^|\\.)chase\\.com$/i.test(h)) return "chase";
      if (/(^|\\.)capitalone(offers)?\\.com$/i.test(h)) return "capital-one";
      return "";
    } catch (_) {
      return "";
    }
  }

  function post(data) {
    try {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === "function") {
        window.ReactNativeWebView.postMessage(JSON.stringify(data));
      }
    } catch (_) {}
  }

  function extractTokenFromObject(obj) {
    if (!obj || typeof obj !== "object") return "";
    var keys = [
      "accountNumberProxy",
      "account_number_proxy",
      "account_token",
      "accountToken",
      "cardAccountToken",
      "account_key",
      "accountKey",
      "accountId",
      "proxyId"
    ];
    for (var i = 0; i < keys.length; i++) {
      var v = obj[keys[i]];
      if (typeof v === "string" && v.trim()) return v.trim();
      if (typeof v === "number" && isFinite(v)) return String(v);
    }
    return "";
  }

  function extractTokenFromRequest(url, body) {
    try {
      if (typeof body === "string" && body.trim() && (body.trim()[0] === "{" || body.trim()[0] === "[")) {
        var parsed = JSON.parse(body);
        var fromBody = extractTokenFromObject(parsed);
        if (fromBody) return fromBody;
      }
    } catch (_) {}
    try {
      var fullUrl = String(url || "");
      var m = /[?&#](?:account_token|accountNumberProxy|account_key|accountKey|accountId)=([^&#]+)/i.exec(fullUrl);
      if (m && m[1]) return decodeURIComponent(m[1]);
    } catch (_) {}
    try {
      var loc = String(window.location.href || "");
      var lm = /[?&#](?:account_token|accountNumberProxy|account_key|accountKey|accountId)=([^&#]+)/i.exec(loc);
      if (lm && lm[1]) return decodeURIComponent(lm[1]);
    } catch (_) {}
    return "";
  }

  function extractCardNameFromAccount(item) {
    if (!item || typeof item !== "object") return "";
    var name = "";
    if (typeof item.product === "string" && item.product.trim()) {
      name = item.product.trim();
    } else if (item.product && typeof item.product === "object") {
      name = String(item.product.description || item.product.name || item.product.product_name || "").trim();
    }
    if (!name) {
      var keys = ["product_name", "productName", "card_name", "cardName", "account_name", "accountName", "nickname", "description", "title"];
      for (var i = 0; i < keys.length; i++) {
        if (typeof item[keys[i]] === "string" && item[keys[i]].trim()) {
          name = item[keys[i]].trim();
          break;
        }
      }
    }
    if (!name) return "";
    var num = String(item.display_account_number || item.displayAccountNumber || item.mask || "").trim();
    return num ? name + " (-" + num + ")" : name;
  }

  function indexAccounts(node, depth) {
    if (!node || typeof node !== "object" || depth > 5) return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length && i < 60; i++) {
        indexAccounts(node[i], depth + 1);
      }
      return;
    }
    var tok = extractTokenFromObject(node);
    if (tok) {
      var label = extractCardNameFromAccount(node);
      if (label && /card|amex|express|chase|capital one|venture|savor|quicksilver|sapphire|freedom|ink|platinum|gold|green|blue|business|hilton|marriott|delta|hyatt|united|southwest|aeroplan|everyday|cash/i.test(label)) {
        accountMap[tok] = label;
      }
    }
    var keys = Object.keys(node);
    for (var k = 0; k < keys.length && k < 40; k++) {
      var val = node[keys[k]];
      if (val && typeof val === "object") {
        indexAccounts(val, depth + 1);
      }
    }
  }

  function isVisibleElement(el) {
    if (!el || !(el instanceof HTMLElement)) return false;
    try {
      if (el.closest('[role="listbox"], [role="menu"], [role="dialog"]')) return false;
      var style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
      var rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    } catch (_) {
      return false;
    }
  }

  function readElementCardLabel(el) {
    if (!el) return "";
    var pieces = [];
    var text = (el.innerText || "").trim();
    if (text) pieces.push(text);
    var aria = (el.getAttribute && el.getAttribute("aria-label") || "").trim();
    if (aria && aria !== text) pieces.push(aria);
    try {
      var imgs = el.querySelectorAll ? el.querySelectorAll("img[alt]") : [];
      for (var i = 0; i < imgs.length && i < 2; i++) {
        var alt = (imgs[i].getAttribute("alt") || "").trim();
        if (alt) pieces.push(alt);
      }
    } catch (_) {}
    return pieces.join(" ").replace(/\\s+/g, " ").trim();
  }

  function looksLikeSingleCardText(text) {
    var clean = String(text || "").trim();
    if (!clean || clean.length > 160) return false;
    var lines = clean.split(/\\r?\\n/).map(function(l) { return l.trim(); }).filter(Boolean);
    if (lines.length === 0 || lines.length > 3) return false;
    return /\\b(card|american express|amex|chase|capital one|venture|savor|quicksilver|sapphire|freedom|ink|platinum|gold|green|blue|business|hilton|marriott|delta|hyatt|united|southwest|aeroplan|everyday|cash)\\b|[-•·]\\d{4,5}\\b/i.test(clean);
  }

  function readActiveCardHint(reqToken) {
    var tok = reqToken || lastActiveToken || extractTokenFromRequest("", "");
    if (tok && accountMap[tok]) {
      return accountMap[tok];
    }
    try {
      var selectors = [
        '[data-testid*="card-selector"] button',
        '[data-testid*="cardSwitcher"] button',
        '[data-testid*="account-switcher"] button',
        '[class*="selected-card"]',
        '[class*="active-card"]',
        '[aria-selected="true"]',
        '[aria-current="true"]',
        'button[aria-haspopup][aria-label*="Card"]',
        'button[aria-expanded]',
        'button'
      ];
      for (var i = 0; i < selectors.length; i++) {
        var nodes = document.querySelectorAll(selectors[i]);
        var maxNodes = selectors[i] === 'button' ? 16 : 6;
        for (var j = 0; j < nodes.length && j < maxNodes; j++) {
          var el = nodes[j];
          if (!isVisibleElement(el)) continue;
          var label = readElementCardLabel(el);
          if (selectors[i] === 'button' && !/[-•·]\\d{4,5}\\b/.test(label)) continue;
          if (looksLikeSingleCardText(label)) {
            return label;
          }
        }
      }
      var headings = document.querySelectorAll("h1, h2");
      for (var h = 0; h < headings.length && h < 5; h++) {
        if (!isVisibleElement(headings[h])) continue;
        var ht = (headings[h].innerText || "").trim();
        if (looksLikeSingleCardText(ht)) return ht.replace(/\\s+/g, " ");
      }
    } catch (_) {}
    return "";
  }

  function looksLikeOffersJson(url, data) {
    if (!data || typeof data !== "object") return false;
    var u = String(url || "");
    if (/ReadCardAccountOffersList|merchantOffers|card-offers|merchant-offers|offer/i.test(u)) {
      if (Array.isArray(data)) return data.length > 0;
      try {
        var preview = JSON.stringify(data).slice(0, 6000);
        if (/(offers|offerList|merchantOffers|customerOffers|cardOffers|eligibleOffers|enrolledOffers|availableOffers|activatedOffers|merchantName|merchantDisplayName|short_description|percentBack|cashBack)/i.test(preview)) {
          return true;
        }
      } catch (_) {}
    }
    var list = Array.isArray(data.offers)
      ? data.offers
      : Array.isArray(data.merchantOffers)
        ? data.merchantOffers
        : Array.isArray(data.eligibleOffers)
          ? data.eligibleOffers
          : Array.isArray(data.enrolledOffers)
            ? data.enrolledOffers
            : null;
    if (!list || list.length === 0) return false;
    var first = list[0];
    return Boolean(
      first &&
      typeof first === "object" &&
      (first.short_description || first.shortDescription || first.expiry_date || first.expiryDate || first.offer_id || first.merchantDisplayName || first.percentBack)
    );
  }

  function looksLikePointsJson(url, data) {
    if (!data || typeof data !== "object") return false;
    var text = "";
    try {
      if (/loyalty|reward|point|mile|ultimate|summary|dashboard|overview|account/i.test(String(url || ""))) {
        text = JSON.stringify(data);
        return /(membership_rewards_points|membershipRewardsPoints|ultimateRewardsPoints|available_points|availablePoints|total_points|totalPoints|points_balance|pointsBalance|rewards_balance|rewardsBalance|totalRewardsPoints|point_balance|pointBalance|current_points|currentPoints|available_miles|availableMiles|total_miles|totalMiles|miles_balance|milesBalance|ventureMiles)/i.test(text);
      }
    } catch (_) {}
    return false;
  }

  function inspectJson(url, data, reqToken) {
    if (!currentIssuerHost()) return;
    try {
      indexAccounts(data, 0);
    } catch (_) {}
    if (looksLikeOffersJson(url, data)) {
      var token = reqToken || extractTokenFromObject(data) || lastActiveToken || "";
      if (token) lastActiveToken = token;
      post({
        kind: "amex_json",
        url: String(url || ""),
        payload: data,
        accountToken: token,
        cardHint: readActiveCardHint(token),
        pageUrl: window.location.href
      });
      return;
    }
    if (looksLikePointsJson(url, data)) {
      post({
        kind: "points_json",
        url: String(url || ""),
        payload: data,
        pageUrl: window.location.href
      });
    }
  }

  if (typeof window.fetch === "function") {
    var origFetch = window.fetch;
    window.fetch = function() {
      var args = arguments;
      var reqUrl = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
      var reqBody = args[1] && typeof args[1].body === "string" ? args[1].body : "";
      var reqToken = extractTokenFromRequest(reqUrl, reqBody);
      return origFetch.apply(this, args).then(function(res) {
        try {
          if (currentIssuerHost() && res && res.ok) {
            var ct = (res.headers && res.headers.get && res.headers.get("content-type")) || "";
            if (/json/i.test(ct) || /ReadCardAccountOffersList|offer|deal|merchant|account|loyalty|reward|point|mile|ultimate|summary|dashboard/i.test(reqUrl)) {
              res.clone().json().then(function(json) {
                inspectJson(reqUrl, json, reqToken);
              }).catch(function() {});
            }
          }
        } catch (_) {}
        return res;
      });
    };
  }

  if (typeof XMLHttpRequest !== "undefined") {
    var origOpen = XMLHttpRequest.prototype.open;
    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function(method, url) {
      this.__perksUrl = String(url || "");
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function(body) {
      this.__perksToken = extractTokenFromRequest(this.__perksUrl || "", typeof body === "string" ? body : "");
      this.addEventListener("load", function() {
        try {
          if (!currentIssuerHost()) return;
          var url = this.__perksUrl || this.responseURL || "";
          if (!/ReadCardAccountOffersList|offer|deal|merchant|account|loyalty|reward|point|mile|ultimate|summary|dashboard/i.test(url)) return;
          var text = typeof this.responseText === "string" ? this.responseText : "";
          if (!text || (text[0] !== "{" && text[0] !== "[")) return;
          var json = JSON.parse(text);
          inspectJson(url, json, this.__perksToken || "");
        } catch (_) {}
      });
      return origSend.apply(this, arguments);
    };
  }

  function extractDomOffers() {
    var offers = [];
    try {
      var dealRe = /(\\bspend \\$|\\bget \\$|\\bearn |\\$\\s?\\d[\\d,.]* (back|off|cash back|statement credit)|\\d+(\\.\\d+)?% (cash )?back|\\d+x\\b|points? per|membership rewards)/i;
      var expRe = /(?:exp(?:ires?|\\.)?|ends?|valid (?:through|until))\\s*(?:on\\s*)?:?\\s*\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?|\\d+\\s*d(?:ays?)?\\s*left|expires\\s+(?:today|tomorrow|in\\s+\\d+\\s+days?)/i;
      var noiseRe = /^(add(ed)?( to card)?|add offer|offer added|view (details|offer)|terms( apply| & conditions)?|details|new|exclusive|vip|featured|offer details|shop now|activate|activated|save offer|saved|expiring soon|in-store|online|online only|in-store & online|\\+)$/i;
      var addedRe = /^(added( to card)?|offer added|activated|saved)$/i;

      var cards = document.querySelectorAll('[data-testid*="commerce-tile"], [data-testid*="offer-tile"], [data-testid*="offer-card"], [data-testid*="offer"], [class*="offer-tile"], [class*="offer-card"], [class*="OfferTile"], [class*="OfferCard"], [class*="offer-row"], [class*="OfferRow"], [role="button"], button, a, article, li');
      var seen = {};
      for (var i = 0; i < cards.length && offers.length < 300; i++) {
        var el = cards[i];
        var txt = (el.innerText || "").trim();
        if (!txt || txt.length > 360 || !dealRe.test(txt)) continue;
        var lines = txt.split(/\\r?\\n/).map(function(l) { return l.trim(); }).filter(Boolean);
        if (lines.length < 2 || lines.length > 10) continue;
        // Skip multi-card wrapper containers that hold more than one deal line.
        var dealCount = 0;
        for (var d = 0; d < lines.length; d++) {
          if (dealRe.test(lines[d]) && !expRe.test(lines[d])) dealCount++;
        }
        if (dealCount !== 1) continue;
        var deal = "";
        var exp = "";
        var merchant = "";
        var added = false;
        for (var k = 0; k < lines.length; k++) {
          var line = lines[k];
          if (addedRe.test(line)) { added = true; continue; }
          if (!exp && expRe.test(line)) { exp = line; continue; }
          if (!deal && dealRe.test(line)) { deal = line; continue; }
          if (!merchant && !noiseRe.test(line) && !expRe.test(line) && !dealRe.test(line)) {
            merchant = line;
          }
        }
        if (!merchant || !deal) continue;
        var key = merchant.toLowerCase() + "|" + deal.toLowerCase() + "|" + exp.toLowerCase();
        if (seen[key]) continue;
        seen[key] = true;
        offers.push({ merchant: merchant, details: deal, expiresOn: exp || null, added: added });
      }
    } catch (_) {}
    return offers;
  }

  window.__perksCaptureAmex = function() {
    if (!currentIssuerHost()) return;
    var offers = extractDomOffers();
    var rawText = "";
    try {
      rawText = (document.body && document.body.innerText) ? document.body.innerText.slice(0, 120000) : "";
    } catch (_) {}
    var tok = lastActiveToken || extractTokenFromRequest("", "");
    post({
      kind: "amex_dom",
      offers: offers,
      rawText: rawText,
      accountToken: tok,
      cardHint: readActiveCardHint(tok),
      pageUrl: window.location.href
    });
  };
  window.__perksCaptureIssuer = window.__perksCaptureAmex;

  window.__perksOpenAmexCardSwitcher = function() {
    var issuer = currentIssuerHost();
    if (!issuer) return;
    var fallbackHome =
      issuer === "chase"
        ? "${CHASE_HOME_URL}"
        : issuer === "capital-one"
          ? "${CAPITAL_ONE_HOME_URL}"
          : "${AMEX_HOME_URL}";
    try {
      window.scrollTo({ top: 0, behavior: "smooth" });
      var selectors = [
        '[data-testid*="card-selector"] button',
        '[data-testid*="cardSwitcher"] button',
        '[data-testid*="account-switcher"] button',
        'button[data-testid*="card-selector"]',
        'button[data-testid*="cardSwitcher"]',
        'button[data-testid*="account-switcher"]',
        'button[aria-label*="Switch"]',
        'button[aria-label*="Change card"]',
        'button[aria-label*="Select card"]',
        'button[aria-haspopup][aria-label*="Card"]'
      ];
      for (var i = 0; i < selectors.length; i++) {
        var btn = document.querySelector(selectors[i]);
        if (btn && isVisibleElement(btn)) {
          btn.click();
          post({ kind: "amex_switcher_result", openedInPlace: true, pageUrl: window.location.href });
          return;
        }
      }
      var headerBtns = document.querySelectorAll("header button, nav button, button");
      for (var j = 0; j < headerBtns.length && j < 20; j++) {
        var hb = headerBtns[j];
        if (!isVisibleElement(hb)) continue;
        var lbl = readElementCardLabel(hb);
        if (/[-•·]\\d{4,5}\\b|switch|cards/i.test(lbl)) {
          hb.click();
          post({ kind: "amex_switcher_result", openedInPlace: true, pageUrl: window.location.href });
          return;
        }
      }
    } catch (_) {}
    window.location.href = fallbackHome;
    post({ kind: "amex_switcher_result", openedInPlace: false, pageUrl: fallbackHome });
  };
  window.__perksOpenCardSwitcher = window.__perksOpenAmexCardSwitcher;

  // On Chase & Capital One offers pages, lazy-loaded tiles appear as you scroll;
  // gently re-scan after scrolling settles so all visible tiles get merged live.
  var scrollTimer = null;
  window.addEventListener("scroll", function() {
    var issuer = currentIssuerHost();
    if (issuer !== "chase" && issuer !== "capital-one") return;
    if (!/offer/i.test(window.location.href)) return;
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function() {
      if (typeof window.__perksCaptureAmex === "function") {
        window.__perksCaptureAmex();
      }
    }, 900);
  }, { passive: true });
})();
true;
`;

export const ISSUER_WEBVIEW_BRIDGE_JS = AMEX_WEBVIEW_BRIDGE_JS;

export const AMEX_CAPTURE_SCRIPT =
  "if (typeof window.__perksCaptureAmex === 'function') { window.__perksCaptureAmex(); } true;";

export const AMEX_SWITCH_CARD_SCRIPT =
  "if (typeof window.__perksOpenAmexCardSwitcher === 'function') { window.__perksOpenAmexCardSwitcher(); } else { window.location.href = " +
  JSON.stringify(AMEX_HOME_URL) +
  "; } true;";
