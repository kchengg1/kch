import Link from "next/link";
import { Newspaper } from "lucide-react";
import type { CatalogNewsChangeType, MobileCatalogNews } from "@kch/perks-types";
import { Card, cn } from "@kch/ui";
import { CardIcon } from "@/components/card-icon";
import { CHANGE_TYPE_META } from "@/lib/catalog-news-schema";
import { formatDate } from "@/lib/periods";

function shortPillClass(type: CatalogNewsChangeType): string {
  const tone = CHANGE_TYPE_META[type].tone;
  if (tone === "green") return "bg-success/14 text-success";
  if (tone === "red") return "bg-destructive/12 text-destructive";
  if (tone === "amber") return "bg-amber-500/14 text-amber-800 dark:text-amber-300";
  return "bg-muted text-muted-foreground";
}

export function LatestNewsCard({ news, today }: { news: MobileCatalogNews; today: string }) {
  const latest = news.releases[0];
  if (!latest) return null;

  const previewItems = latest.items.slice(0, 3);
  const remainingCount = Math.max(0, latest.items.length - previewItems.length);

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5">
          <Newspaper aria-hidden className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">Latest card news</h2>
        </div>
        <Link href="/dashboard/news" className="text-xs font-medium text-primary hover:underline">
          Full feed →
        </Link>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="font-medium tabular-nums">{formatDate(latest.date, today)}</span>
        <span>·</span>
        <span>{latest.sourceLabel}</span>
        {latest.myCardsCount > 0 && (
          <span className="rounded-full bg-primary/12 px-2 py-0.5 font-semibold text-primary">
            {latest.myCardsCount} {latest.myCardsCount === 1 ? "card" : "cards"} you hold
          </span>
        )}
      </div>

      <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-muted-foreground">
        {latest.summary}
      </p>

      <ul className="mt-3 divide-y">
        {previewItems.map((item) => {
          const meta = CHANGE_TYPE_META[item.changeType];
          const href = item.userCardId ? `/dashboard/cards/${item.userCardId}` : "/dashboard/news";
          return (
            <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
              <Link href={href} className="group block space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                    <CardIcon templateKey={item.cardKey} issuer="" className="h-3.5 w-[22px]" />
                    <span className="truncate group-hover:text-primary">{item.cardName}</span>
                    {item.affectsUser && (
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                        title="In your wallet"
                      />
                    )}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                      shortPillClass(item.changeType),
                    )}
                  >
                    {meta.shortLabel}
                  </span>
                </div>
                <p className="line-clamp-2 text-xs text-muted-foreground">{item.headline}</p>
              </Link>
            </li>
          );
        })}
      </ul>

      {remainingCount > 0 && (
        <Link
          href="/dashboard/news"
          className="mt-3 block border-t pt-2.5 text-center text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
        >
          +{remainingCount} more change{remainingCount === 1 ? "" : "s"} in this update
        </Link>
      )}
    </Card>
  );
}
