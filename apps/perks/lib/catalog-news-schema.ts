import { z } from "zod";
import type { CatalogNewsChangeType } from "@kch/perks-types";

export const CATALOG_NEWS_CHANGE_TYPES = [
  "fee",
  "benefit_added",
  "benefit_changed",
  "benefit_retired",
  "earn_changed",
  "note",
  "new_card",
] as const;

export const CatalogNewsSourceSchema = z.object({
  title: z.string().min(1),
  url: z.string().url(),
});

export const CatalogNewsItemSchema = z.object({
  id: z.string().min(1),
  cardKey: z.string().min(1).nullable(),
  cardName: z.string().min(1),
  changeType: z.enum(CATALOG_NEWS_CHANGE_TYPES),
  headline: z.string().min(1),
  detail: z.string().min(1),
  effectiveOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  sources: z.array(CatalogNewsSourceSchema).optional(),
});

export const CatalogNewsReleaseSchema = z.object({
  id: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string().min(1),
  summary: z.string().min(1),
  sourceLabel: z.string().min(1),
  sourceUrl: z.string().url().nullable().optional(),
  items: z.array(CatalogNewsItemSchema).min(1),
});

export const CatalogNewsFeedSchema = z.object({
  releases: z.array(CatalogNewsReleaseSchema),
});

export type CatalogNewsSourceRecord = z.infer<typeof CatalogNewsSourceSchema>;
export type CatalogNewsItemRecord = z.infer<typeof CatalogNewsItemSchema>;
export type CatalogNewsReleaseRecord = z.infer<typeof CatalogNewsReleaseSchema>;
export type CatalogNewsFeedRecord = z.infer<typeof CatalogNewsFeedSchema>;

export const CHANGE_TYPE_META: Record<
  CatalogNewsChangeType,
  { label: string; shortLabel: string; tone: "green" | "amber" | "red" | "neutral" }
> = {
  benefit_added: { label: "New benefit", shortLabel: "Added", tone: "green" },
  benefit_changed: { label: "Updated", shortLabel: "Updated", tone: "amber" },
  benefit_retired: { label: "Retired", shortLabel: "Retired", tone: "red" },
  fee: { label: "Annual fee", shortLabel: "Fee", tone: "red" },
  earn_changed: { label: "Earn rate", shortLabel: "Earn", tone: "amber" },
  new_card: { label: "New card", shortLabel: "New card", tone: "green" },
  note: { label: "Heads up", shortLabel: "Note", tone: "neutral" },
};

export type EvaluationFindingLike = {
  cardKey: string | null;
  cardName: string;
  changeType: CatalogNewsChangeType;
  confidence?: "high" | "medium" | "low";
  description: string;
  sourceTitle: string;
  sourceUrl: string;
};

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "update"
  );
}

function summarizeHeadline(description: string): string {
  const cleaned = description.replace(/\s+/g, " ").trim();
  const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0] ?? cleaned;
  if (firstSentence.length <= 96) {
    return firstSentence.replace(/\.$/, "");
  }
  return `${firstSentence.slice(0, 93).trimEnd()}...`;
}

/**
 * Convert an automated Doctor of Credit evaluation into a structured catalog news
 * release ready to prepend to `apps/perks/data/catalog-news.json`.
 */
export function buildReleaseFromFindings(params: {
  date: string;
  summary: string;
  findings: EvaluationFindingLike[];
  title?: string;
  sourceLabel?: string;
  sourceUrl?: string | null;
}): CatalogNewsReleaseRecord | null {
  const actionable = params.findings.filter((f) => f.confidence !== "low");
  if (actionable.length === 0) return null;

  const usedIds = new Set<string>();
  const items: CatalogNewsItemRecord[] = actionable.map((f, idx) => {
    const baseId = `${params.date}-${slugify(f.cardKey ?? f.cardName)}-${slugify(f.changeType)}`;
    let id = baseId;
    if (usedIds.has(id)) {
      id = `${baseId}-${idx + 1}`;
    }
    usedIds.add(id);

    const sources: CatalogNewsSourceRecord[] = [];
    if (f.sourceUrl) {
      try {
        const parsed = new URL(f.sourceUrl);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
          sources.push({
            title: f.sourceTitle.trim() || "Doctor of Credit",
            url: parsed.toString(),
          });
        }
      } catch {
        // Ignore malformed source URLs from LLM output.
      }
    }

    return {
      id,
      cardKey: f.cardKey,
      cardName: f.cardName.trim(),
      changeType: f.changeType,
      headline: summarizeHeadline(f.description),
      detail: f.description.trim(),
      effectiveOn: null,
      sources,
    };
  });

  return CatalogNewsReleaseSchema.parse({
    id: `${params.date}-doc-monitor`,
    date: params.date,
    title: params.title?.trim() || "Doctor of Credit Catalog Update",
    summary: params.summary.trim(),
    sourceLabel: params.sourceLabel?.trim() || "Doctor of Credit",
    sourceUrl: params.sourceUrl ?? "https://www.doctorofcredit.com/credit-cards/",
    items,
  });
}

/**
 * Prepend a release to an existing news feed, replacing any existing release with
 * the same `id` and keeping releases ordered newest-first.
 */
export function prependNewsRelease(
  feed: CatalogNewsFeedRecord,
  release: CatalogNewsReleaseRecord,
  maxReleases = 30,
): CatalogNewsFeedRecord {
  const validatedRelease = CatalogNewsReleaseSchema.parse(release);
  const filtered = feed.releases.filter((r) => r.id !== validatedRelease.id);
  const combined = [validatedRelease, ...filtered]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, maxReleases);
  return { releases: combined };
}

/**
 * Like `prependNewsRelease`, but if a release with the same `id` already exists
 * (e.g. a second automated run on the same date), merges new items into it instead
 * of discarding earlier items from that day.
 */
export function mergeNewsRelease(
  feed: CatalogNewsFeedRecord,
  release: CatalogNewsReleaseRecord,
  maxReleases = 30,
): CatalogNewsFeedRecord {
  const validatedRelease = CatalogNewsReleaseSchema.parse(release);
  const existing = feed.releases.find((r) => r.id === validatedRelease.id);
  if (!existing) {
    return prependNewsRelease(feed, validatedRelease, maxReleases);
  }
  const existingIds = new Set(existing.items.map((i) => i.id));
  const mergedItems = [
    ...validatedRelease.items.filter((i) => !existingIds.has(i.id)),
    ...existing.items,
  ];
  const merged: CatalogNewsReleaseRecord = CatalogNewsReleaseSchema.parse({
    ...validatedRelease,
    items: mergedItems,
  });
  return prependNewsRelease(feed, merged, maxReleases);
}

/** Normalize a source URL for deduplication across automated daily runs. */
export function canonicalNewsUrl(url: string): string {
  try {
    const parsed = new URL(url);
    for (const key of [...parsed.searchParams.keys()]) {
      if (key.startsWith("utm_") || key === "fbclid" || key === "gclid") {
        parsed.searchParams.delete(key);
      }
    }
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    return `${parsed.origin}${pathname}${parsed.search}`;
  } catch {
    return url.trim().replace(/\/+$/, "");
  }
}

/** Collect all canonical source URLs already present in a catalog news feed. */
export function collectExistingSourceUrls(feed: CatalogNewsFeedRecord): Set<string> {
  const urls = new Set<string>();
  for (const release of feed.releases) {
    for (const item of release.items) {
      for (const source of item.sources ?? []) {
        urls.add(canonicalNewsUrl(source.url));
      }
    }
  }
  return urls;
}

export type DocNewsPostLike = {
  title: string;
  link: string;
  categories?: string[];
  content: string;
};

export type CatalogCardMatcher = {
  key: string;
  name: string;
  issuer: string;
  match: RegExp;
};

const EXPIRED_TITLE_RE = /(\[|\()\s*(expired|dead)\s*(\]|\))/i;
/**
 * Doctor of Credit posts that are deals or promos rather than card news: gift
 * card and merchant-offer deals, bank and brokerage bonuses, sign-up bonuses
 * (covered by the Bonuses page), points sales, roundups and reposts. These are
 * dropped even when they name a catalog card. No trailing `\b`, so plurals
 * like "Giftcards" still match.
 */
const NOISE_TITLE_RE =
  /(\bgift\s*cards?|\bgiftcards?|\be-?gift|\bfuel\s*points|\bxfinity\s*rewards|\bt-?mobile\s*tuesday|\bbank\s*accounts?|\bchecking|\bsavings|\bapy\b|\bbrokerage|\btransfer\s*match|\bcoinbase|\brobinhood|\bcrypto|\bbitcoin|\bcash\s*app|\bvenmo|\bpaypal|\bsamsung\s*wallet|\bgoogle\s*play|\bshopping\s*portal|\brakuten|\b(amex|chase|citi|capital\s*one|bofa|bank\s*of\s*america)\s*(merchant\s*)?offers?|\boffers?\s*:|\bsign[\s-]?up\s*bonus|\bpoints\s+offer\b|\bprepaid|\bphysical\s+(visa|mastercard)|\bwelcome\s*offer|\breferral|\bbest\s+(current|bank)|\(repost\)|\bbuy\s+[\d,]*\s*k?\s*points|\bpurchase\s+[\d,]*\s*k?\s*points|\bpoints\s*sale|\bdebit\s*card)/i;

/** Ways a headline names a card's issuer; Bilt is its own card brand. */
const ISSUER_ALIASES: Record<string, RegExp> = {
  "American Express": /\b(amex|american express)\b/i,
  Chase: /\bchase\b/i,
  "Capital One": /\bcapital one\b/i,
  Citibank: /\bciti(bank)?\b/i,
  Discover: /\bdiscover\b/i,
  "Bank of America": /\b(bank of america|bofa)\b/i,
  "Wells Fargo": /\b(wells fargo|bilt)\b/i,
};
const CARD_WORD_RE = /\b(credit\s*)?cards?\b|\bvisa\b|\bmastercard\b/i;

const ISSUER_FALLBACKS: readonly { pattern: RegExp; label: string }[] = [
  { pattern: /\b(american express|amex)\b/i, label: "American Express" },
  { pattern: /\bchase\b/i, label: "Chase" },
  { pattern: /\bcapital one\b/i, label: "Capital One" },
  { pattern: /\bciti\b/i, label: "Citi" },
  { pattern: /\bbilt\b/i, label: "Bilt" },
  { pattern: /\bdiscover\b/i, label: "Discover" },
  { pattern: /\bsouthwest\b/i, label: "Southwest" },
  { pattern: /\bdelta\b/i, label: "Delta" },
  { pattern: /\bunited\b/i, label: "United" },
  { pattern: /\bamerican airlines\b/i, label: "American Airlines" },
  { pattern: /\bhyatt\b/i, label: "World of Hyatt" },
  { pattern: /\bhilton\b/i, label: "Hilton Honors" },
  { pattern: /\bmarriott\b/i, label: "Marriott Bonvoy" },
  { pattern: /\bbank of america\b|\bbofa\b/i, label: "Bank of America" },
  { pattern: /\bwells fargo\b/i, label: "Wells Fargo" },
  { pattern: /\bbarclays\b/i, label: "Barclays" },
  { pattern: /\bu\.?s\.?\s*bank\b/i, label: "U.S. Bank" },
];

function inferChangeType(title: string, content: string): CatalogNewsChangeType {
  const text = `${title}\n${content.slice(0, 400)}`.toLowerCase();
  if (/\bannual fee\b/.test(text) && /\b(increase|rising|hike|raises|from \$|to \$)\b/.test(text)) {
    return "fee";
  }
  if (
    /\b(retir|discontinu|ending|removes?|losing|drops?|eliminat|no longer)\b/.test(
      title.toLowerCase(),
    )
  ) {
    return "benefit_retired";
  }
  if (
    /\b(new card|launches? .* card|announces? .* card|coming soon .* card)\b/.test(
      title.toLowerCase(),
    )
  ) {
    return "new_card";
  }
  if (
    /\b(earn|multiplier|\dx\b|5%\s*rotating|bonus categor|quarterly categor)\b/.test(
      title.toLowerCase(),
    )
  ) {
    return "earn_changed";
  }
  if (
    /\b(adds?|adding|new transfer partner|1:1 transfer|opens? .* lounge|new .* lounge|new .* credit|new .* benefit)\b/.test(
      title.toLowerCase(),
    )
  ) {
    return "benefit_added";
  }
  if (/\b(refresh|revamp|devaluat|nerf|chang|updat)\b/.test(title.toLowerCase())) {
    return "benefit_changed";
  }
  return "note";
}

function summarizePostDetail(content: string, fallbackTitle: string): string {
  const cleaned = content
    .replace(/\s+/g, " ")
    .replace(/^update\s+\d+\/\d+\/\d+:\s*/i, "")
    .trim();
  if (!cleaned) return fallbackTitle.trim();
  const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean);
  let detail = sentences.slice(0, 2).join(" ");
  if (detail.length > 220) {
    detail = `${detail.slice(0, 217).trimEnd()}...`;
  }
  return detail || fallbackTitle.trim();
}

function matchPostCard(
  post: DocNewsPostLike,
  catalog: readonly CatalogCardMatcher[],
): { cardKey: string | null; cardName: string; matchedCatalog: boolean } {
  // Only the headline decides which card a post is about: post bodies mention
  // other cards in passing, which tagged unrelated posts as "Your card" news.
  // Catalog patterns spell American Express as "Amex".
  const title = post.title.replace(/\bamerican express\b/gi, "Amex");
  const titleLower = title.toLowerCase();
  for (const card of catalog) {
    if (titleLower.includes(card.name.toLowerCase())) {
      return { cardKey: card.key, cardName: card.name, matchedCatalog: true };
    }
    // Catalog `match` patterns are built for spreadsheet card names, so a bare
    // brand ("IHG", "Costco", "Hyatt") also hits loyalty-program and store
    // news. Require the issuer or the word "card" next to it.
    const issuerAlias = ISSUER_ALIASES[card.issuer];
    const hasCardContext = CARD_WORD_RE.test(title) || (issuerAlias?.test(title) ?? false);
    if (card.match.test(title) && hasCardContext) {
      return { cardKey: card.key, cardName: card.name, matchedCatalog: true };
    }
  }
  for (const issuer of ISSUER_FALLBACKS) {
    if (issuer.pattern.test(title)) {
      return { cardKey: null, cardName: issuer.label, matchedCatalog: false };
    }
  }
  return { cardKey: null, cardName: "Credit Cards", matchedCatalog: false };
}

/**
 * Convert filtered Doctor of Credit RSS posts into a structured news release
 * (used automatically in zero-key digest mode or when no `catalog.ts` edit is needed).
 * Skips expired posts, deals and promos (see NOISE_TITLE_RE), posts whose
 * headline names no card, issuer or program, and URLs already in the feed.
 */
export function buildReleaseFromDocPosts(params: {
  date: string;
  posts: readonly DocNewsPostLike[];
  catalog: readonly CatalogCardMatcher[];
  existingUrls?: ReadonlySet<string>;
  maxItems?: number;
}): CatalogNewsReleaseRecord | null {
  const existing = params.existingUrls ?? new Set<string>();
  const seenUrls = new Set<string>();
  const usedIds = new Set<string>();
  const items: CatalogNewsItemRecord[] = [];
  const limit = params.maxItems ?? 8;

  for (const post of params.posts) {
    if (items.length >= limit) break;
    const title = post.title.replace(/\s+/g, " ").trim();
    if (!title || EXPIRED_TITLE_RE.test(title)) continue;

    let validUrl: string;
    try {
      const parsed = new URL(post.link);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
      validUrl = canonicalNewsUrl(parsed.toString());
    } catch {
      continue;
    }

    if (existing.has(validUrl) || seenUrls.has(validUrl)) continue;

    if (NOISE_TITLE_RE.test(title)) continue;
    const match = matchPostCard(post, params.catalog);
    // Keep only posts whose headline is about a card, an issuer or a program.
    if (!match.matchedCatalog && match.cardName === "Credit Cards" && !CARD_WORD_RE.test(title)) {
      continue;
    }

    seenUrls.add(validUrl);
    const baseId = `${params.date}-doc-${slugify(match.cardKey ?? match.cardName)}-${slugify(title).slice(0, 24)}`;
    let id = baseId;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);

    const headline = title.length <= 110 ? title : `${title.slice(0, 107).trimEnd()}...`;
    items.push({
      id,
      cardKey: match.cardKey,
      cardName: match.cardName,
      changeType: inferChangeType(title, post.content),
      headline,
      detail: summarizePostDetail(post.content, headline),
      effectiveOn: null,
      sources: [{ title: "Doctor of Credit", url: validUrl }],
    });
  }

  if (items.length === 0) return null;

  const summary =
    items.length === 1
      ? items[0]!.headline
      : `${items.length} new credit card updates from Doctor of Credit, including ${items
          .slice(0, 2)
          .map((i) => i.headline)
          .join(" and ")}.`;

  return CatalogNewsReleaseSchema.parse({
    id: `${params.date}-doc-digest`,
    date: params.date,
    title: "Doctor of Credit Daily Digest",
    summary,
    sourceLabel: "Doctor of Credit",
    sourceUrl: "https://www.doctorofcredit.com/credit-cards/",
    items,
  });
}
