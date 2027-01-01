/**
 * MAIN-world passive read-only page hook for Amex, Chase, and Capital One.
 * Runs at `document_start` before bank scripts load so `fetch` and `XMLHttpRequest`
 * responses carrying offers or points balances are observed passively.
 *
 * Strictly read-only: never reads passwords or form inputs, never clicks buttons.
 */

export {};

const HOOK_SOURCE = "perks-extension-page-hook";
const RELAY_SOURCE = "perks-extension-relay";

type BridgeWindow = Window & {
  __perksExtensionHookInstalled?: boolean;
};

type TaggedXhr = XMLHttpRequest & {
  __perksUrl?: string;
  __perksToken?: string;
};

(function installPerksPageHook() {
  const win = window as BridgeWindow;
  if (win.__perksExtensionHookInstalled) return;
  win.__perksExtensionHookInstalled = true;

  const accountMap: Record<string, string> = {};
  let lastActiveToken = "";

  function currentIssuerHost(): "amex" | "chase" | "capital-one" | "" {
    try {
      const h = window.location.hostname || "";
      if (/(^|\.)americanexpress\.com$/i.test(h)) return "amex";
      if (/(^|\.)chase\.com$/i.test(h)) return "chase";
      if (/(^|\.)capitalone(offers)?\.com$/i.test(h)) return "capital-one";
      return "";
    } catch {
      return "";
    }
  }

  function post(payload: Record<string, unknown>) {
    try {
      window.postMessage({ source: HOOK_SOURCE, message: payload }, window.location.origin);
    } catch {
      // Ignore postMessage failures on opaque origins
    }
  }

  function extractTokenFromObject(obj: unknown): string {
    if (!obj || typeof obj !== "object") return "";
    const rec = obj as Record<string, unknown>;
    const keys = [
      "accountNumberProxy",
      "account_number_proxy",
      "account_token",
      "accountToken",
      "cardAccountToken",
      "account_key",
      "accountKey",
      "accountId",
      "proxyId",
    ];
    for (const k of keys) {
      const v = rec[k];
      if (typeof v === "string" && v.trim()) return v.trim();
      if (typeof v === "number" && Number.isFinite(v)) return String(v);
    }
    return "";
  }

  function extractTokenFromRequest(url: string, body: string): string {
    try {
      const trimmed = body.trim();
      if (trimmed && (trimmed[0] === "{" || trimmed[0] === "[")) {
        const parsed: unknown = JSON.parse(trimmed);
        const fromBody = extractTokenFromObject(parsed);
        if (fromBody) return fromBody;
      }
    } catch {
      // Ignore non-JSON request body
    }
    try {
      const m =
        /[?&#](?:account_token|accountNumberProxy|account_key|accountKey|accountId)=([^&#]+)/i.exec(
          url,
        );
      if (m?.[1]) return decodeURIComponent(m[1]);
    } catch {
      // Ignore malformed URL
    }
    try {
      const lm =
        /[?&#](?:account_token|accountNumberProxy|account_key|accountKey|accountId)=([^&#]+)/i.exec(
          window.location.href || "",
        );
      if (lm?.[1]) return decodeURIComponent(lm[1]);
    } catch {
      // Ignore malformed location
    }
    return "";
  }

  function extractCardNameFromAccount(item: unknown): string {
    if (!item || typeof item !== "object") return "";
    const rec = item as Record<string, unknown>;
    let name = "";
    if (typeof rec.product === "string" && rec.product.trim()) {
      name = rec.product.trim();
    } else if (rec.product && typeof rec.product === "object") {
      const p = rec.product as Record<string, unknown>;
      name = String(p.description || p.name || p.product_name || "").trim();
    }
    if (!name) {
      const keys = [
        "product_name",
        "productName",
        "card_name",
        "cardName",
        "account_name",
        "accountName",
        "nickname",
        "description",
        "title",
      ];
      for (const k of keys) {
        const v = rec[k];
        if (typeof v === "string" && v.trim()) {
          name = v.trim();
          break;
        }
      }
    }
    if (!name) return "";
    const num = String(
      rec.display_account_number || rec.displayAccountNumber || rec.mask || "",
    ).trim();
    return num ? `${name} (-${num})` : name;
  }

  function indexAccounts(node: unknown, depth: number) {
    if (!node || typeof node !== "object" || depth > 5) return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length && i < 60; i++) {
        indexAccounts(node[i], depth + 1);
      }
      return;
    }
    const rec = node as Record<string, unknown>;
    const tok = extractTokenFromObject(rec);
    if (tok) {
      const label = extractCardNameFromAccount(rec);
      if (
        label &&
        /card|amex|express|chase|capital one|venture|savor|quicksilver|sapphire|freedom|ink|platinum|gold|green|blue|business|hilton|marriott|delta|hyatt|united|southwest|aeroplan|everyday|cash/i.test(
          label,
        )
      ) {
        accountMap[tok] = label;
      }
    }
    const keys = Object.keys(rec);
    for (let k = 0; k < keys.length && k < 40; k++) {
      const val = rec[keys[k]!];
      if (val && typeof val === "object") {
        indexAccounts(val, depth + 1);
      }
    }
  }

  function isVisibleElement(el: Element | null): el is HTMLElement {
    if (!el || !(el instanceof HTMLElement)) return false;
    try {
      if (el.closest('[role="listbox"], [role="menu"], [role="dialog"]')) return false;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    } catch {
      return false;
    }
  }

  function readElementCardLabel(el: HTMLElement): string {
    const pieces: string[] = [];
    const text = (el.innerText || "").trim();
    if (text) pieces.push(text);
    const aria = (el.getAttribute("aria-label") || "").trim();
    if (aria && aria !== text) pieces.push(aria);
    try {
      const imgs = el.querySelectorAll("img[alt]");
      for (let i = 0; i < imgs.length && i < 2; i++) {
        const alt = (imgs[i]?.getAttribute("alt") || "").trim();
        if (alt) pieces.push(alt);
      }
    } catch {
      // Ignore query failures
    }
    return pieces.join(" ").replace(/\s+/g, " ").trim();
  }

  function looksLikeSingleCardText(text: string): boolean {
    const clean = text.trim();
    if (!clean || clean.length > 160) return false;
    const lines = clean
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0 || lines.length > 3) return false;
    return /\b(card|american express|amex|chase|capital one|venture|savor|quicksilver|sapphire|freedom|ink|platinum|gold|green|blue|business|hilton|marriott|delta|hyatt|united|southwest|aeroplan|everyday|cash)\b|[-•·]\d{4,5}\b/i.test(
      clean,
    );
  }

  function readActiveCardHint(reqToken: string): string {
    const tok = reqToken || lastActiveToken || extractTokenFromRequest("", "");
    if (tok && accountMap[tok]) {
      return accountMap[tok]!;
    }
    try {
      const selectors = [
        '[data-testid*="card-selector"] button',
        '[data-testid*="cardSwitcher"] button',
        '[data-testid*="account-switcher"] button',
        '[class*="selected-card"]',
        '[class*="active-card"]',
        '[aria-selected="true"]',
        '[aria-current="true"]',
        'button[aria-haspopup][aria-label*="Card"]',
        "button[aria-expanded]",
        "button",
      ];
      for (const selector of selectors) {
        const nodes = document.querySelectorAll(selector);
        const maxNodes = selector === "button" ? 16 : 6;
        for (let j = 0; j < nodes.length && j < maxNodes; j++) {
          const el = nodes[j] ?? null;
          if (!isVisibleElement(el)) continue;
          const label = readElementCardLabel(el);
          if (selector === "button" && !/[-•·]\d{4,5}\b/.test(label)) continue;
          if (looksLikeSingleCardText(label)) {
            return label;
          }
        }
      }
      const headings = document.querySelectorAll("h1, h2");
      for (let h = 0; h < headings.length && h < 5; h++) {
        const el = headings[h] ?? null;
        if (!isVisibleElement(el)) continue;
        const ht = (el.innerText || "").trim();
        if (looksLikeSingleCardText(ht)) return ht.replace(/\s+/g, " ");
      }
    } catch {
      // Ignore DOM access errors
    }
    return "";
  }

  function looksLikeOffersJson(url: string, data: unknown): boolean {
    if (!data || typeof data !== "object") return false;
    if (/ReadCardAccountOffersList|merchantOffers|card-offers|merchant-offers|offer/i.test(url)) {
      if (Array.isArray(data)) return data.length > 0;
      try {
        const preview = JSON.stringify(data).slice(0, 6000);
        if (
          /(offers|offerList|merchantOffers|customerOffers|cardOffers|eligibleOffers|enrolledOffers|availableOffers|activatedOffers|merchantName|merchantDisplayName|short_description|percentBack|cashBack)/i.test(
            preview,
          )
        ) {
          return true;
        }
      } catch {
        // Fall through
      }
    }
    const rec = data as Record<string, unknown>;
    const list = Array.isArray(rec.offers)
      ? rec.offers
      : Array.isArray(rec.merchantOffers)
        ? rec.merchantOffers
        : Array.isArray(rec.eligibleOffers)
          ? rec.eligibleOffers
          : Array.isArray(rec.enrolledOffers)
            ? rec.enrolledOffers
            : null;
    if (!list || list.length === 0) return false;
    const first = list[0];
    if (!first || typeof first !== "object") return false;
    const f = first as Record<string, unknown>;
    return Boolean(
      f.short_description ||
      f.shortDescription ||
      f.expiry_date ||
      f.expiryDate ||
      f.offer_id ||
      f.merchantDisplayName ||
      f.percentBack,
    );
  }

  function looksLikePointsJson(url: string, data: unknown): boolean {
    if (!data || typeof data !== "object") return false;
    try {
      if (/loyalty|reward|point|mile|ultimate|summary|dashboard|overview|account/i.test(url)) {
        const text = JSON.stringify(data);
        return /(membership_rewards_points|membershipRewardsPoints|ultimateRewardsPoints|available_points|availablePoints|total_points|totalPoints|points_balance|pointsBalance|rewards_balance|rewardsBalance|totalRewardsPoints|point_balance|pointBalance|current_points|currentPoints|available_miles|availableMiles|total_miles|totalMiles|miles_balance|milesBalance|ventureMiles)/i.test(
          text,
        );
      }
    } catch {
      // Ignore stringify failure
    }
    return false;
  }

  function inspectJson(url: string, data: unknown, reqToken: string) {
    if (!currentIssuerHost()) return;
    try {
      indexAccounts(data, 0);
    } catch {
      // Ignore indexing errors
    }
    if (looksLikeOffersJson(url, data)) {
      const token = reqToken || extractTokenFromObject(data) || lastActiveToken || "";
      if (token) lastActiveToken = token;
      post({
        kind: "amex_json",
        url,
        payload: data,
        accountToken: token,
        cardHint: readActiveCardHint(token),
        pageUrl: window.location.href,
      });
      return;
    }
    if (looksLikePointsJson(url, data)) {
      post({
        kind: "points_json",
        url,
        payload: data,
        pageUrl: window.location.href,
      });
    }
  }

  if (typeof window.fetch === "function") {
    const origFetch = window.fetch.bind(window);
    window.fetch = function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const reqUrl =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input?.url || "";
      const reqBody = typeof init?.body === "string" ? init.body : "";
      const reqToken = extractTokenFromRequest(reqUrl, reqBody);
      return origFetch(input, init).then((res) => {
        try {
          if (currentIssuerHost() && res && res.ok) {
            const ct = res.headers?.get("content-type") || "";
            if (
              /json/i.test(ct) ||
              /ReadCardAccountOffersList|offer|deal|merchant|account|loyalty|reward|point|mile|ultimate|summary|dashboard/i.test(
                reqUrl,
              )
            ) {
              res
                .clone()
                .json()
                .then((json: unknown) => {
                  inspectJson(reqUrl, json, reqToken);
                })
                .catch(() => {});
            }
          }
        } catch {
          // Never interfere with bank requests
        }
        return res;
      });
    };
  }

  if (typeof XMLHttpRequest !== "undefined") {
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (
      this: TaggedXhr,
      method: string,
      url: string | URL,
      async?: boolean,
      username?: string | null,
      password?: string | null,
    ) {
      this.__perksUrl = String(url || "");
      return origOpen.call(this, method, url, async ?? true, username, password);
    };
    XMLHttpRequest.prototype.send = function (
      this: TaggedXhr,
      body?: Document | XMLHttpRequestBodyInit | null,
    ) {
      const reqUrl = this.__perksUrl || "";
      this.__perksToken = extractTokenFromRequest(reqUrl, typeof body === "string" ? body : "");
      this.addEventListener("load", () => {
        try {
          if (!currentIssuerHost()) return;
          const url = this.__perksUrl || this.responseURL || "";
          if (
            !/ReadCardAccountOffersList|offer|deal|merchant|account|loyalty|reward|point|mile|ultimate|summary|dashboard/i.test(
              url,
            )
          ) {
            return;
          }
          const text = typeof this.responseText === "string" ? this.responseText : "";
          if (!text || (text[0] !== "{" && text[0] !== "[")) return;
          const json: unknown = JSON.parse(text);
          inspectJson(url, json, this.__perksToken || "");
        } catch {
          // Ignore non-JSON or inaccessible XHR responses
        }
      });
      return origSend.call(this, body);
    };
  }

  function extractDomOffers() {
    const offers: {
      merchant: string;
      details: string;
      expiresOn: string | null;
      added: boolean;
    }[] = [];
    try {
      const dealRe =
        /(\bspend \$|\bget \$|\bearn |\$\s?\d[\d,.]* (back|off|cash back|statement credit)|\d+(\.\d+)?% (cash )?back|\d+x\b|points? per|membership rewards)/i;
      const expRe =
        /(?:exp(?:ires?|\.)?|ends?|valid (?:through|until))\s*(?:on\s*)?:?\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d+\s*d(?:ays?)?\s*left|expires\s+(?:today|tomorrow|in\s+\d+\s+days?)/i;
      const noiseRe =
        /^(add(ed)?( to card)?|add offer|offer added|view (details|offer)|terms( apply| & conditions)?|details|new|exclusive|vip|featured|offer details|shop now|activate|activated|save offer|saved|expiring soon|in-store|online|online only|in-store & online|\+)$/i;
      const addedRe = /^(added( to card)?|offer added|activated|saved)$/i;

      const cards = document.querySelectorAll(
        '[data-testid*="commerce-tile"], [data-testid*="offer-tile"], [data-testid*="offer-card"], [data-testid*="offer"], [class*="offer-tile"], [class*="offer-card"], [class*="OfferTile"], [class*="OfferCard"], [class*="offer-row"], [class*="OfferRow"], [role="button"], button, a, article, li',
      );
      const seen = new Set<string>();
      for (let i = 0; i < cards.length && offers.length < 300; i++) {
        const el = cards[i];
        if (!(el instanceof HTMLElement)) continue;
        const txt = (el.innerText || "").trim();
        if (!txt || txt.length > 360 || !dealRe.test(txt)) continue;
        const lines = txt
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length < 2 || lines.length > 10) continue;
        let dealCount = 0;
        for (const l of lines) {
          if (dealRe.test(l) && !expRe.test(l)) dealCount++;
        }
        if (dealCount !== 1) continue;
        let deal = "";
        let exp = "";
        let merchant = "";
        let added = false;
        for (const line of lines) {
          if (addedRe.test(line)) {
            added = true;
            continue;
          }
          if (!exp && expRe.test(line)) {
            exp = line;
            continue;
          }
          if (!deal && dealRe.test(line)) {
            deal = line;
            continue;
          }
          if (!merchant && !noiseRe.test(line) && !expRe.test(line) && !dealRe.test(line)) {
            merchant = line;
          }
        }
        if (!merchant || !deal) continue;
        const key = `${merchant.toLowerCase()}|${deal.toLowerCase()}|${exp.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        offers.push({ merchant, details: deal, expiresOn: exp || null, added });
      }
    } catch {
      // Ignore DOM scan failures
    }
    return offers;
  }

  function captureDomNow() {
    if (!currentIssuerHost()) return;
    const offers = extractDomOffers();
    let rawText = "";
    try {
      rawText = document.body?.innerText ? document.body.innerText.slice(0, 120_000) : "";
    } catch {
      // Ignore innerText failure
    }
    const tok = lastActiveToken || extractTokenFromRequest("", "");
    post({
      kind: "amex_dom",
      offers,
      rawText,
      accountToken: tok,
      cardHint: readActiveCardHint(tok),
      pageUrl: window.location.href,
    });
  }

  window.addEventListener("message", (event: MessageEvent) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data as { source?: string; command?: string } | null;
    if (!data || data.source !== RELAY_SOURCE) return;
    if (data.command === "capture_dom") {
      captureDomNow();
    }
  });

  // Gentle passive DOM scan after initial load / SPA route settle on offers or dashboard pages.
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  function scheduleSettledScan(delayMs: number) {
    if (!currentIssuerHost()) return;
    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      if (
        /offer|dashboard|overview|account|summary|reward|ultimate/i.test(window.location.href) ||
        currentIssuerHost() === "capital-one"
      ) {
        captureDomNow();
      }
    }, delayMs);
  }

  window.addEventListener("load", () => scheduleSettledScan(2200), { once: true });
  window.addEventListener("hashchange", () => scheduleSettledScan(1600));
  window.addEventListener("popstate", () => scheduleSettledScan(1600));

  // Re-scan lazily rendered offer tiles on Chase & Capital One after scroll settles.
  let scrollTimer: ReturnType<typeof setTimeout> | null = null;
  window.addEventListener(
    "scroll",
    () => {
      const issuer = currentIssuerHost();
      if (issuer !== "chase" && issuer !== "capital-one") return;
      if (issuer === "chase" && !/offer/i.test(window.location.href)) return;
      if (scrollTimer) clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => captureDomNow(), 900);
    },
    { passive: true },
  );
})();
