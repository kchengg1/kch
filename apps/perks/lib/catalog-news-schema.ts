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
