"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarClock, Sparkles } from "lucide-react";
import type { CatalogNewsChangeType, MobileCatalogNews } from "@kch/perks-types";
import { Badge, Card, cn } from "@kch/ui";
import { CardIcon } from "@/components/card-icon";
import { CHANGE_TYPE_META } from "@/lib/catalog-news-schema";
import { formatDate } from "@/lib/periods";

type ScopeFilter = "all" | "mine";
type TypeFilter = "all" | CatalogNewsChangeType;

function changeBadgeClass(type: CatalogNewsChangeType): string {
  const tone = CHANGE_TYPE_META[type].tone;
  if (tone === "green") {
    return "border-success/25 bg-success/12 text-success";
  }
  if (tone === "red") {
    return "border-destructive/25 bg-destructive/12 text-destructive";
  }
  if (tone === "amber") {
    return "border-amber-500/25 bg-amber-500/14 text-amber-800 dark:text-amber-300";
  }
  return "border-border bg-muted text-muted-foreground";
}

export function CatalogNewsFeed({ news, today }: { news: MobileCatalogNews; today: string }) {
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");

  const availableTypes = useMemo(() => {
    const present = new Set<CatalogNewsChangeType>();
    for (const r of news.releases) {
      for (const item of r.items) {
        if (scope === "mine" && !item.affectsUser) continue;
        present.add(item.changeType);
      }
    }
    return [...present];
  }, [news.releases, scope]);

  const filteredReleases = useMemo(
    () =>
      news.releases
        .map((release) => ({
          ...release,
          items: release.items.filter((item) => {
            if (scope === "mine" && !item.affectsUser) return false;
            if (typeFilter !== "all" && item.changeType !== typeFilter) return false;
            return true;
          }),
        }))
        .filter((release) => release.items.length > 0),
    [news.releases, scope, typeFilter],
  );

  if (news.releases.length === 0) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm text-muted-foreground">No catalog updates recorded yet.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Scope & Change-Type Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Filter updates by wallet"
          className="inline-flex w-fit items-center gap-1 rounded-full border bg-card p-1 text-sm shadow-xs"
        >
          <button
            type="button"
            onClick={() => {
              setScope("all");
              setTypeFilter("all");
            }}
            className={cn(
              "rounded-full px-3.5 py-1.5 font-medium transition-colors",
              scope === "all"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            All cards{" "}
            <span className="ml-1 text-xs opacity-80 tabular-nums">{news.totalChanges}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setScope("mine");
              setTypeFilter("all");
            }}
            className={cn(
              "rounded-full px-3.5 py-1.5 font-medium transition-colors",
              scope === "mine"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            My cards{" "}
            <span className="ml-1 text-xs opacity-80 tabular-nums">{news.myCardsChangeCount}</span>
          </button>
        </div>

        {availableTypes.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTypeFilter("all")}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                typeFilter === "all"
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              All types
            </button>
            {availableTypes.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setTypeFilter((cur) => (cur === type ? "all" : type))}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                  typeFilter === type
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {CHANGE_TYPE_META[type].label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Filtered Releases */}
      {filteredReleases.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm font-medium">No matching updates</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {scope === "mine"
              ? "None of the recorded catalog updates match your current open cards."
              : "Try clearing the active filter to see all updates."}
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          {filteredReleases.map((release, releaseIdx) => (
            <section key={release.id} aria-labelledby={`release-${release.id}`}>
              <Card className="overflow-hidden p-0">
                <div className="border-b bg-muted/35 px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-primary">
                        {formatDate(release.date, today)}
                      </span>
                      {releaseIdx === 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/14 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                          <Sparkles aria-hidden className="h-3 w-3" />
                          Latest
                        </span>
                      )}
                      {release.myCardsCount > 0 && (
                        <Badge variant="outline">{release.myCardsCount} in your wallet</Badge>
                      )}
                    </div>
                    {release.sourceUrl ? (
                      <a
                        href={release.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
                      >
                        {release.sourceLabel}
                        <ArrowUpRight aria-hidden className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <span className="text-xs font-medium text-muted-foreground">
                        {release.sourceLabel}
                      </span>
                    )}
                  </div>
                  <h2 id={`release-${release.id}`} className="mt-2 text-lg font-semibold">
                    {release.title}
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {release.summary}
                  </p>
                </div>

                <ul className="divide-y">
                  {release.items.map((item) => {
                    const meta = CHANGE_TYPE_META[item.changeType];
                    return (
                      <li
                        key={item.id}
                        className={cn(
                          "px-5 py-4 transition-colors",
                          item.affectsUser && "bg-primary/[0.03]",
                        )}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            {item.userCardId ? (
                              <Link
                                href={`/dashboard/cards/${item.userCardId}`}
                                className="inline-flex items-center gap-2 text-sm font-semibold hover:text-primary hover:underline"
                              >
                                <CardIcon templateKey={item.cardKey} issuer="" />
                                <span>{item.cardName}</span>
                              </Link>
                            ) : (
                              <span className="inline-flex items-center gap-2 text-sm font-semibold">
                                <CardIcon templateKey={item.cardKey} issuer="" />
                                <span>{item.cardName}</span>
                              </span>
                            )}
                            {item.affectsUser && (
                              <span className="rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-semibold text-primary">
                                Your card
                              </span>
                            )}
                            {item.hasPendingSync && (
                              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                                Update available
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                                changeBadgeClass(item.changeType),
                              )}
                            >
                              {meta.label}
                            </span>
                            {item.effectiveOn && (
                              <span className="inline-flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                                <CalendarClock aria-hidden className="h-3 w-3" />
                                {formatDate(item.effectiveOn, today)}
                              </span>
                            )}
                          </div>
                        </div>

                        <p className="mt-2 text-sm font-medium text-foreground">{item.headline}</p>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                          {item.detail}
                        </p>

                        {(item.sources.length > 0 || item.userCardId) && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                            {item.userCardId && (
                              <Link
                                href={`/dashboard/cards/${item.userCardId}`}
                                className="font-medium text-primary hover:underline"
                              >
                                {item.hasPendingSync ? "Review & sync card →" : "Open card →"}
                              </Link>
                            )}
                            {item.sources.map((src) => (
                              <a
                                key={`${item.id}-${src.url}`}
                                href={src.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 text-muted-foreground transition-colors hover:text-foreground hover:underline"
                              >
                                {src.title}
                                <ArrowUpRight aria-hidden className="h-3 w-3" />
                              </a>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
