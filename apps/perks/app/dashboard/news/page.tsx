import type { Metadata } from "next";
import Link from "next/link";
import { Button, Card, CardDescription, CardTitle } from "@kch/ui";
import { applyCatalogUpdatesAction } from "@/app/dashboard/actions";
import { CardIcon } from "@/components/card-icon";
import { CatalogNewsFeed } from "@/components/catalog-news-feed";
import { CATALOG_REVIEWED } from "@/lib/catalog";
import { buildCatalogNews, loadCatalogNewsReleases } from "@/lib/catalog-news";
import { catalogUpdates, updateCount } from "@/lib/catalog-sync";
import { loadPortfolio, today as getToday } from "@/lib/perks";
import { formatDate } from "@/lib/periods";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Card News" };

export default async function NewsPage() {
  const { user } = await requireSession();
  const today = getToday();
  const [{ cards, benefits }, newsReleases] = await Promise.all([
    loadPortfolio(user.id),
    loadCatalogNewsReleases(),
  ]);
  const open = cards.filter((c) => !c.closed);

  const pendingUpdates = open
    .map((card) => {
      const u = catalogUpdates(
        card.templateKey,
        benefits.filter((b) => b.cardId === card.id),
      );
      return { card, ...u, count: updateCount(u) };
    })
    .filter((u) => u.count > 0);

  const news = buildCatalogNews(
    cards,
    pendingUpdates.map((u) => u.card.id),
    newsReleases,
  );

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted-foreground">
          <Link href="/dashboard" className="hover:underline">
            Overview
          </Link>{" "}
          /
        </p>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Card &amp; catalog news</h1>
          <span className="text-xs font-medium tabular-nums text-muted-foreground">
            Catalog reviewed {formatDate(CATALOG_REVIEWED, today)}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Summary of the latest credit card benefit, fee, and earn-rate changes scraped from Doctor
          of Credit and issuer terms.
        </p>
      </div>

      {pendingUpdates.length > 0 && (
        <Card className="border-primary/35 bg-primary/[0.03] p-5">
          <CardTitle className="text-base">Sync updates to your cards</CardTitle>
          <CardDescription className="mt-1">
            {pendingUpdates.length === 1
              ? "One of your open cards has"
              : `${pendingUpdates.length} of your open cards have`}{" "}
            updated catalog credits waiting to be applied. Your logged history stays intact.
          </CardDescription>
          <ul className="mt-4 divide-y">
            {pendingUpdates.map((u) => {
              const parts: string[] = [];
              if (u.added.length) parts.push(`+${u.added.length} new`);
              if (u.changed.length) parts.push(`${u.changed.length} changed`);
              if (u.removed.length) parts.push(`${u.removed.length} retired`);
              return (
                <li
                  key={u.card.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/dashboard/cards/${u.card.id}`}
                      className="inline-flex items-center gap-2 text-sm font-semibold hover:underline"
                    >
                      <CardIcon templateKey={u.card.templateKey} issuer={u.card.issuer} />
                      <span>{u.card.name}</span>
                    </Link>
                    <p className="mt-0.5 text-xs text-muted-foreground">{parts.join(" · ")}</p>
                  </div>
                  <form action={applyCatalogUpdatesAction.bind(null, u.card.id)}>
                    <Button type="submit" size="sm">
                      Apply updates
                    </Button>
                  </form>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <CatalogNewsFeed news={news} today={today} />
    </div>
  );
}
