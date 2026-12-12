import type { StructuredOfferInput } from "../types";

export const AMEX_OFFERS_URL = "https://global.americanexpress.com/offers/eligible";
export const AMEX_HOME_URL = "https://global.americanexpress.com/dashboard";

export type AmexPageKind = "login" | "offers" | "dashboard" | "other";

export type AmexBridgeCapture =
  | {
      kind: "offers";
      source: "json" | "dom";
      offers: StructuredOfferInput[];
      rawText: string;
      cardHint: string;
      pageUrl: string;
    }
  | {
      kind: "card_hint";
      cardHint: string;
      pageUrl: string;
    };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const EXPIRY_RE =
  /(?:exp(?:ires?|\.)?|ends?|valid (?:through|until)|through)\s*(?:on\s*)?:?\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?|(\d+)\s*d(?:ays?)?\s*left|expires\s+in\s+(\d+)\s+days?|expires\s+(today|tomorrow)|(?:exp(?:ires?)?|ends?)\s+([a-z]{3,9})\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/i;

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

/** Classify the current WebView URL so the sync dock shows contextual guidance. */
export function classifyAmexUrl(url: string): AmexPageKind {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if (!host.endsWith("americanexpress.com")) return "other";
    if (
      path.includes("login") ||
      path.includes("logon") ||
      path.includes("auth") ||
      path.includes("verify") ||
      path.includes("two-step") ||
      path.includes("mfa")
    ) {
      return "login";
    }
    if (path.includes("offer")) return "offers";
    if (path.includes("dashboard") || path.includes("overview") || path.includes("account")) {
      return "dashboard";
    }
    return "other";
  } catch {
    return "other";
  }
}

function firstString(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

function parseOfferRecord(
  item: unknown,
  today: string,
  defaultAdded = false,
): StructuredOfferInput | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const r = item as Record<string, unknown>;
  const statusRaw = firstString(r, [
    "status",
    "enrollment_status",
    "enrollmentStatus",
    "offer_status",
    "offerStatus",
  ]).toUpperCase();
  if (statusRaw === "EXPIRED" || statusRaw === "REDEEMED" || statusRaw === "REMOVED") {
    return null;
  }

  const merchant = firstString(r, [
    "name",
    "merchant",
    "merchant_name",
    "merchantName",
    "title",
    "short_name",
    "shortName",
    "brand",
  ])
    .replace(/\s+/g, " ")
    .slice(0, 120);
  if (!merchant) return null;

  const details = firstString(r, [
    "short_description",
    "shortDescription",
    "details",
    "description",
    "offer_description",
    "offerDescription",
    "subtitle",
    "long_description",
    "longDescription",
  ])
    .replace(/\s+/g, " ")
    .slice(0, 300);

  const expiresRaw =
    r.expiry_date ??
    r.expiryDate ??
    r.expiration_date ??
    r.expirationDate ??
    r.expiresOn ??
    r.expires_on ??
    r.end_date ??
    r.endDate ??
    r.valid_until ??
    r.validUntil;
  const expiresOn = normalizeAmexExpiry(expiresRaw, today);

  const added =
    defaultAdded ||
    r.added === true ||
    r.enrolled === true ||
    r.is_enrolled === true ||
    r.isEnrolled === true ||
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

  return { merchant, details, valueCents, expiresOn, added };
}

export function structuredOfferKey(o: StructuredOfferInput): string {
  return `${o.merchant.trim().toLowerCase()}|${o.details.trim().toLowerCase()}|${o.expiresOn ?? ""}`;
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
 * Extracts structured offers from an intercepted Amex JSON response (e.g.
 * `ReadCardAccountOffersList.v1`) or normalized DOM offer list.
 */
export function parseAmexOffersPayload(raw: unknown, today: string): StructuredOfferInput[] {
  const buckets: { list: unknown[]; defaultAdded: boolean }[] = [];
  const collect = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      buckets.push({ list: node, defaultAdded: false });
      return;
    }
    const obj = node as Record<string, unknown>;
    const arrayKeys: { key: string; defaultAdded: boolean }[] = [
      { key: "offers", defaultAdded: false },
      { key: "eligibleOffers", defaultAdded: false },
      { key: "eligible_offers", defaultAdded: false },
      { key: "availableOffers", defaultAdded: false },
      { key: "available_offers", defaultAdded: false },
      { key: "enrolledOffers", defaultAdded: true },
      { key: "enrolled_offers", defaultAdded: true },
      { key: "addedOffers", defaultAdded: true },
      { key: "added_offers", defaultAdded: true },
      { key: "items", defaultAdded: false },
    ];
    for (const { key, defaultAdded } of arrayKeys) {
      if (Array.isArray(obj[key])) {
        buckets.push({ list: obj[key] as unknown[], defaultAdded });
      }
    }
    for (const nestedKey of ["data", "result", "response", "payload", "body"]) {
      if (obj[nestedKey] && typeof obj[nestedKey] === "object") {
        collect(obj[nestedKey]);
      }
    }
  };
  collect(raw);

  const parsed: StructuredOfferInput[] = [];
  for (const { list, defaultAdded } of buckets) {
    for (const entry of list) {
      const offer = parseOfferRecord(entry, today, defaultAdded);
      if (offer) parsed.push(offer);
    }
  }
  return mergeCapturedOffers([], parsed);
}

/** Parse a `postMessage` JSON string sent from `AMEX_WEBVIEW_BRIDGE_JS`. */
export function parseAmexBridgeMessage(rawData: string, today: string): AmexBridgeCapture | null {
  let msg: unknown;
  try {
    msg = JSON.parse(rawData);
  } catch {
    return null;
  }
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return null;
  const r = msg as Record<string, unknown>;
  const kind = typeof r.kind === "string" ? r.kind : "";
  const cardHint = typeof r.cardHint === "string" ? r.cardHint.trim().slice(0, 600) : "";
  const pageUrl = typeof r.pageUrl === "string" ? r.pageUrl : "";

  if (kind === "amex_json") {
    const offers = parseAmexOffersPayload(r.payload, today);
    if (offers.length === 0) return null;
    return {
      kind: "offers",
      source: "json",
      offers,
      rawText: "",
      cardHint,
      pageUrl,
    };
  }

  if (kind === "amex_dom") {
    const offers = parseAmexOffersPayload(r.offers, today);
    const rawText = typeof r.rawText === "string" ? r.rawText.trim() : "";
    if (offers.length === 0 && !rawText) return null;
    return {
      kind: "offers",
      source: "dom",
      offers,
      rawText,
      cardHint,
      pageUrl,
    };
  }

  if (kind === "amex_card_hint" && cardHint) {
    return { kind: "card_hint", cardHint, pageUrl };
  }

  return null;
}

/**
 * Injected before page scripts execute inside the Amex WebView.
 * Passively reads Amex's own offers JSON responses (`ReadCardAccountOffersList.v1`)
 * and exposes `window.__perksCaptureAmex()` for on-demand DOM/text capture.
 * Never reads passwords or form inputs.
 */
export const AMEX_WEBVIEW_BRIDGE_JS = `
(function() {
  if (window.__perksAmexBridgeInstalled) return;
  window.__perksAmexBridgeInstalled = true;

  function isAmexHost() {
    try {
      return /(^|\\.)americanexpress\\.com$/i.test(window.location.hostname);
    } catch (_) {
      return false;
    }
  }

  function post(data) {
    try {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === "function") {
        window.ReactNativeWebView.postMessage(JSON.stringify(data));
      }
    } catch (_) {}
  }

  function readCardHint() {
    try {
      var parts = [];
      var selectors = [
        '[data-testid*="card-selector"]',
        '[data-testid*="cardSwitcher"]',
        '[data-testid*="account-switcher"]',
        '[aria-label*="Card"]',
        '[class*="card-switcher"]',
        '[class*="account-switcher"]',
        'header',
        'h1',
        'h2'
      ];
      for (var i = 0; i < selectors.length; i++) {
        var nodes = document.querySelectorAll(selectors[i]);
        for (var j = 0; j < nodes.length && j < 4; j++) {
          var t = (nodes[j].innerText || nodes[j].getAttribute("aria-label") || "").trim();
          if (t && t.length <= 240) parts.push(t);
        }
      }
      if (document.body && document.body.innerText) {
        var topLines = document.body.innerText.split(/\\r?\\n/).map(function(l) { return l.trim(); }).filter(Boolean).slice(0, 25);
        parts.push(topLines.join("\\n"));
      }
      return parts.join("\\n").slice(0, 600);
    } catch (_) {
      return "";
    }
  }

  function looksLikeOffersJson(url, data) {
    if (!data || typeof data !== "object") return false;
    if (/ReadCardAccountOffersList|offers/i.test(String(url || ""))) {
      if (Array.isArray(data)) return data.length > 0;
      if (
        Array.isArray(data.offers) ||
        Array.isArray(data.eligibleOffers) ||
        Array.isArray(data.enrolledOffers) ||
        Array.isArray(data.availableOffers) ||
        Array.isArray(data.addedOffers) ||
        (data.data && Array.isArray(data.data.offers))
      ) {
        return true;
      }
    }
    var list = Array.isArray(data.offers)
      ? data.offers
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
      (first.short_description || first.shortDescription || first.expiry_date || first.expiryDate || first.offer_id)
    );
  }

  function inspectJson(url, data) {
    if (!isAmexHost()) return;
    if (!looksLikeOffersJson(url, data)) return;
    post({
      kind: "amex_json",
      url: String(url || ""),
      payload: data,
      cardHint: readCardHint(),
      pageUrl: window.location.href
    });
  }

  if (typeof window.fetch === "function") {
    var origFetch = window.fetch;
    window.fetch = function() {
      var args = arguments;
      var reqUrl = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
      return origFetch.apply(this, args).then(function(res) {
        try {
          if (isAmexHost() && res && res.ok) {
            var ct = (res.headers && res.headers.get && res.headers.get("content-type")) || "";
            if (/json/i.test(ct) || /ReadCardAccountOffersList|offer/i.test(reqUrl)) {
              res.clone().json().then(function(json) {
                inspectJson(reqUrl, json);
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
    XMLHttpRequest.prototype.send = function() {
      this.addEventListener("load", function() {
        try {
          if (!isAmexHost()) return;
          var url = this.__perksUrl || this.responseURL || "";
          if (!/ReadCardAccountOffersList|offer/i.test(url)) return;
          var text = typeof this.responseText === "string" ? this.responseText : "";
          if (!text || (text[0] !== "{" && text[0] !== "[")) return;
          var json = JSON.parse(text);
          inspectJson(url, json);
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
      var noiseRe = /^(add(ed)? to card|add offer|added|view (details|offer)|terms( apply| & conditions)?|details|new|offer details|shop now|activate|activated|save offer|saved|expiring soon|in-store|online|online only|in-store & online|\\+)$/i;
      var addedRe = /^(added( to card)?|activated|saved)$/i;

      var cards = document.querySelectorAll('[data-testid*="offer"], [class*="offer-row"], [class*="OfferRow"], article, li');
      var seen = {};
      for (var i = 0; i < cards.length && offers.length < 300; i++) {
        var el = cards[i];
        var txt = (el.innerText || "").trim();
        if (!txt || txt.length > 700 || !dealRe.test(txt)) continue;
        var lines = txt.split(/\\r?\\n/).map(function(l) { return l.trim(); }).filter(Boolean);
        if (lines.length < 2 || lines.length > 14) continue;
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
    if (!isAmexHost()) return;
    var offers = extractDomOffers();
    var rawText = "";
    try {
      rawText = (document.body && document.body.innerText) ? document.body.innerText.slice(0, 120000) : "";
    } catch (_) {}
    post({
      kind: "amex_dom",
      offers: offers,
      rawText: rawText,
      cardHint: readCardHint(),
      pageUrl: window.location.href
    });
  };
})();
true;
`;

export const AMEX_CAPTURE_SCRIPT =
  "if (typeof window.__perksCaptureAmex === 'function') { window.__perksCaptureAmex(); } true;";
