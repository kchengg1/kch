import type {
  MobileCatalogNews,
  MobileCatalogNewsItem,
  MobileCatalogNewsRelease,
} from "@kch/perks-types";
import rawNewsData from "../data/catalog-news.json";
import { cardStyle } from "./card-style";
import { getTemplate, matchTemplate } from "./catalog";
import {
  CATALOG_NEWS_CHANGE_TYPES,
  CHANGE_TYPE_META,
  CatalogNewsFeedSchema,
  CatalogNewsItemSchema,
  CatalogNewsReleaseSchema,
  CatalogNewsSourceSchema,
  buildReleaseFromFindings,
  prependNewsRelease,
  type CatalogNewsFeedRecord,
  type CatalogNewsItemRecord,
  type CatalogNewsReleaseRecord,
  type CatalogNewsSourceRecord,
  type EvaluationFindingLike,
} from "./catalog-news-schema";

export {
  CATALOG_NEWS_CHANGE_TYPES,
  CHANGE_TYPE_META,
  CatalogNewsFeedSchema,
  CatalogNewsItemSchema,
  CatalogNewsReleaseSchema,
  CatalogNewsSourceSchema,
  buildReleaseFromFindings,
  prependNewsRelease,
  type CatalogNewsFeedRecord,
  type CatalogNewsItemRecord,
  type CatalogNewsReleaseRecord,
  type CatalogNewsSourceRecord,
  type EvaluationFindingLike,
};

const parsedFeed = CatalogNewsFeedSchema.parse(rawNewsData);

/** All catalog news releases sorted newest-first by date. */
export const CATALOG_NEWS_RELEASES: CatalogNewsReleaseRecord[] = [...parsedFeed.releases].sort(
  (a, b) => b.date.localeCompare(a.date),
);

export type UserCardRef = {
  id: string;
  name: string;
  templateKey: string | null;
  closed: boolean;
};

/**
 * Enrich the catalog news feed with personalized signals for a signed-in user:
 * which changes affect open cards in their wallet, direct links to their cards,
 * and whether any affected cards have unapplied catalog updates waiting.
 */
export function buildCatalogNews(
  userCards: UserCardRef[],
  pendingSyncCardIds: Iterable<string> = [],
  releases: CatalogNewsReleaseRecord[] = CATALOG_NEWS_RELEASES,
): MobileCatalogNews {
  const pendingSet = new Set(pendingSyncCardIds);
  const openCards = userCards.filter((c) => !c.closed);

  // Map templateKey -> user's open card ID (prefer a card with pending sync if user holds duplicates).
  const userCardByKey = new Map<string, string>();
  for (const card of openCards) {
    const key = card.templateKey ?? matchTemplate(card.name)?.key ?? null;
    if (!key) continue;
    const existing = userCardByKey.get(key);
    if (!existing || (pendingSet.has(card.id) && !pendingSet.has(existing))) {
      userCardByKey.set(key, card.id);
    }
  }

  const sortedReleases = [...releases].sort((a, b) => b.date.localeCompare(a.date));

  const enrichedReleases: MobileCatalogNewsRelease[] = sortedReleases.map((release) => {
    const enrichedItems: MobileCatalogNewsItem[] = release.items.map((item) => {
      const template = getTemplate(item.cardKey);
      const userCardId = item.cardKey ? (userCardByKey.get(item.cardKey) ?? null) : null;
      const affectsUser = userCardId !== null;
      return {
        id: item.id,
        cardKey: item.cardKey,
        cardName: item.cardName,
        cardStyle: cardStyle(item.cardKey, template?.issuer ?? ""),
        changeType: item.changeType,
        headline: item.headline,
        detail: item.detail,
        effectiveOn: item.effectiveOn ?? null,
        sources: item.sources ?? [],
        affectsUser,
        userCardId,
        hasPendingSync: userCardId !== null && pendingSet.has(userCardId),
      };
    });

    // Surface changes affecting the user's open cards first while preserving relative order.
    const sortedItems = [
      ...enrichedItems.filter((item) => item.affectsUser),
      ...enrichedItems.filter((item) => !item.affectsUser),
    ];

    return {
      id: release.id,
      date: release.date,
      title: release.title,
      summary: release.summary,
      sourceLabel: release.sourceLabel,
      sourceUrl: release.sourceUrl ?? null,
      myCardsCount: sortedItems.filter((item) => item.affectsUser).length,
      items: sortedItems,
    };
  });

  const totalChanges = enrichedReleases.reduce((sum, r) => sum + r.items.length, 0);
  const myCardsChangeCount = enrichedReleases.reduce((sum, r) => sum + r.myCardsCount, 0);
  const latest = enrichedReleases[0] ?? null;

  return {
    latestDate: latest?.date ?? null,
    totalChanges,
    myCardsChangeCount,
    latestMyCardsCount: latest?.myCardsCount ?? 0,
    releases: enrichedReleases,
  };
}
