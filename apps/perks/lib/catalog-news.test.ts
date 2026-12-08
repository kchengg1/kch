import { describe, expect, it } from "vitest";
import rawNewsData from "../data/catalog-news.json";
import { CATALOG } from "./catalog";
import {
  CATALOG_NEWS_RELEASES,
  CatalogNewsFeedSchema,
  buildCatalogNews,
  buildReleaseFromFindings,
  prependNewsRelease,
} from "./catalog-news";

describe("catalog-news.json integrity", () => {
  it("conforms to CatalogNewsFeedSchema and references valid catalog card keys", () => {
    const parsed = CatalogNewsFeedSchema.parse(rawNewsData);
    expect(parsed.releases.length).toBeGreaterThan(0);

    const validKeys = new Set(CATALOG.map((c) => c.key));
    const releaseIds = new Set<string>();
    const itemIds = new Set<string>();

    for (const release of parsed.releases) {
      expect(releaseIds.has(release.id)).toBe(false);
      releaseIds.add(release.id);

      for (const item of release.items) {
        expect(itemIds.has(item.id)).toBe(false);
        itemIds.add(item.id);
        if (item.cardKey !== null) {
          expect(validKeys.has(item.cardKey)).toBe(true);
        }
      }
    }

    // Releases should be stored newest-first.
    for (let i = 1; i < parsed.releases.length; i += 1) {
      expect(parsed.releases[i - 1]!.date >= parsed.releases[i]!.date).toBe(true);
    }
  });
});

describe("buildCatalogNews", () => {
  it("highlights open cards held by the user, surfaces them first, and flags pending sync", () => {
    const news = buildCatalogNews(
      [
        {
          id: "card-plat",
          name: "Amex Platinum",
          templateKey: "amex-platinum",
          closed: false,
        },
        {
          id: "card-closed-ihg",
          name: "IHG One Rewards Premier",
          templateKey: "chase-ihg-premier",
          closed: true,
        },
        {
          id: "card-csr-unlinked",
          name: "Chase Sapphire Reserve",
          templateKey: null,
          closed: false,
        },
      ],
      ["card-plat"],
    );

    expect(news.latestDate).toBe(CATALOG_NEWS_RELEASES[0]!.date);
    expect(news.releases.length).toBe(CATALOG_NEWS_RELEASES.length);
    expect(news.latestMyCardsCount).toBe(news.releases[0]!.myCardsCount);

    const docReview = news.releases.find((r) => r.id === "2026-11-16-doc-2026-review")!;
    expect(docReview.myCardsCount).toBeGreaterThan(0);

    // Every item affecting the user should appear before non-matching items.
    const firstNonUserIdx = docReview.items.findIndex((i) => !i.affectsUser);
    if (firstNonUserIdx !== -1) {
      expect(docReview.items.slice(firstNonUserIdx).every((i) => !i.affectsUser)).toBe(true);
    }

    const platItem = docReview.items.find((i) => i.cardKey === "amex-platinum");
    expect(platItem?.affectsUser).toBe(true);
    expect(platItem?.userCardId).toBe("card-plat");
    expect(platItem?.hasPendingSync).toBe(true);

    // Fallback template matching by card name works when templateKey is null.
    const csrItem = docReview.items.find((i) => i.cardKey === "chase-sapphire-reserve");
    expect(csrItem?.affectsUser).toBe(true);
    expect(csrItem?.userCardId).toBe("card-csr-unlinked");
    expect(csrItem?.hasPendingSync).toBe(false);

    // Closed cards do not count as affecting the user.
    const ihgItem = docReview.items.find((i) => i.cardKey === "chase-ihg-premier");
    expect(ihgItem?.affectsUser).toBe(false);
    expect(ihgItem?.userCardId).toBeNull();
  });
});

describe("buildReleaseFromFindings & prependNewsRelease", () => {
  it("ignores low-confidence findings and produces a valid release", () => {
    const release = buildReleaseFromFindings({
      date: "2027-01-15",
      summary: "Amex Platinum added a $200 dining credit.",
      findings: [
        {
          cardKey: "amex-platinum",
          cardName: "Amex Platinum",
          changeType: "benefit_added",
          confidence: "high",
          description: "Added $200 annual dining credit at participating restaurants.",
          sourceTitle: "Amex Platinum Dining Credit",
          sourceUrl: "https://www.doctorofcredit.com/amex-platinum-dining/",
        },
        {
          cardKey: "amex-platinum",
          cardName: "Amex Platinum",
          changeType: "benefit_added",
          confidence: "medium",
          description: "Second benefit added in same run.",
          sourceTitle: "Bad url post",
          sourceUrl: "not-a-valid-url",
        },
        {
          cardKey: "amex-gold",
          cardName: "Amex Gold",
          changeType: "note",
          confidence: "low",
          description: "Unconfirmed rumor.",
          sourceTitle: "Rumor",
          sourceUrl: "https://www.doctorofcredit.com/rumor/",
        },
      ],
    });

    expect(release).not.toBeNull();
    expect(release!.id).toBe("2027-01-15-doc-monitor");
    expect(release!.items).toHaveLength(2);
    expect(release!.items[0]!.id).not.toBe(release!.items[1]!.id);
    expect(release!.items[0]!.sources).toHaveLength(1);
    expect(release!.items[1]!.sources).toEqual([]);

    const updated = prependNewsRelease({ releases: CATALOG_NEWS_RELEASES }, release!);
    expect(updated.releases[0]!.id).toBe("2027-01-15-doc-monitor");
    expect(updated.releases).toHaveLength(CATALOG_NEWS_RELEASES.length + 1);

    // Prepending the same release ID replaces rather than duplicating.
    const replaced = prependNewsRelease(updated, {
      ...release!,
      summary: "Updated summary",
    });
    expect(replaced.releases).toHaveLength(CATALOG_NEWS_RELEASES.length + 1);
    expect(replaced.releases[0]!.summary).toBe("Updated summary");
  });

  it("returns null when no actionable findings exist", () => {
    const release = buildReleaseFromFindings({
      date: "2026-12-03",
      summary: "Rumors only",
      findings: [
        {
          cardKey: "amex-gold",
          cardName: "Amex Gold",
          changeType: "note",
          confidence: "low",
          description: "Rumor",
          sourceTitle: "Rumor",
          sourceUrl: "https://www.doctorofcredit.com/rumor/",
        },
      ],
    });
    expect(release).toBeNull();
  });
});
