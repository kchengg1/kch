"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  Gift,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  TrendingUp,
  X,
} from "lucide-react";
import { Badge, Button, Card, Input, cn } from "@kch/ui";
import { CardIcon } from "@/components/card-icon";
import {
  CATEGORIES,
  EARN_REVIEWED,
  SPEND_CATEGORIES,
  analyzeWalletSpend,
  buildCheatSheet,
  getRotatingQuarterInfo,
  recommendCards,
  type ActiveBonusInput,
  type CardLike,
  type CatalogCandidate,
  type LiveOfferInput,
  type SpendProfile,
  type UnusedCreditInput,
} from "@/lib/earn";
import { formatCents } from "@/lib/money";
import { formatDate } from "@/lib/periods";
import { formatCpp } from "@/lib/points";

const fmtX = (x: number) => `${Number(x.toFixed(1))}x`;

function dueShort(daysLeft: number | null): string | null {
  if (daysLeft === null) return null;
  if (daysLeft <= 0) return "ends today";
  if (daysLeft === 1) return "1d left";
  return `${daysLeft}d left`;
}

export function SmartCardPicker({
  initialQuery,
  today,
  cards,
  pointValues,
  credits,
  offers,
  activeBonuses,
  unknownCardNames,
  initialSpendProfile,
  initialRotatingActivations,
  catalogCandidates,
  onSaveSpendProfile,
  onToggleRotating,
}: {
  initialQuery: string;
  today: string;
  cards: CardLike[];
  pointValues: Record<string, number>;
  credits: UnusedCreditInput[];
  offers: LiveOfferInput[];
  activeBonuses: ActiveBonusInput[];
  unknownCardNames: string[];
  initialSpendProfile: SpendProfile;
  initialRotatingActivations: Record<string, boolean>;
  catalogCandidates: CatalogCandidate[];
  onSaveSpendProfile: (profile: Record<string, number>) => Promise<void>;
  onToggleRotating: (key: string, active: boolean) => Promise<void>;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [prioritizeBonus, setPrioritizeBonus] = useState(false);
  const [rotatingActivations, setRotatingActivations] = useState<Record<string, boolean>>(
    initialRotatingActivations,
  );
  const [spendProfile, setSpendProfile] = useState<SpendProfile>(initialSpendProfile);
  const [optimizerOpen, setOptimizerOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [isPending, startTransition] = useTransition();

  const valueOf = useMemo(() => (program: string) => pointValues[program] ?? 1, [pointValues]);
  const rotatingOptions = useMemo(
    () => ({ today, activations: rotatingActivations }),
    [today, rotatingActivations],
  );

  const rotatingCards = useMemo(() => {
    const seen = new Set<string>();
    const list: { card: CardLike; info: NonNullable<ReturnType<typeof getRotatingQuarterInfo>> }[] =
      [];
    for (const c of cards) {
      if (c.closed || !c.templateKey || seen.has(c.templateKey)) continue;
      const info = getRotatingQuarterInfo(c.templateKey, today);
      if (!info) continue;
      seen.add(c.templateKey);
      list.push({ card: c, info });
    }
    return list;
  }, [cards, today]);

  const trimmed = query.trim();

  const cheatSheet = useMemo(
    () => buildCheatSheet(cards, valueOf, rotatingOptions),
    [cards, valueOf, rotatingOptions],
  );

  const spendAnalysis = useMemo(
    () =>
      analyzeWalletSpend({
        cards,
        catalogCandidates,
        spendProfile,
        valueOf,
        rotatingOptions,
      }),
    [cards, catalogCandidates, spendProfile, valueOf, rotatingOptions],
  );

  const rec = useMemo(
    () =>
      trimmed
        ? recommendCards({
            cards,
            query: trimmed,
            valueOf,
            credits,
            offers,
            activeBonuses,
            today,
            prioritizeBonus,
            rotatingActivations,
          })
        : null,
    [
      cards,
      trimmed,
      valueOf,
      credits,
      offers,
      activeBonuses,
      today,
      prioritizeBonus,
      rotatingActivations,
    ],
  );

  function handleToggleRotating(activationKey: string) {
    const next = !rotatingActivations[activationKey];
    setRotatingActivations((prev) => ({ ...prev, [activationKey]: next }));
    startTransition(() => {
      void onToggleRotating(activationKey, next);
    });
  }

  function handleSaveSpendProfile() {
    setSavedNotice(false);
    startTransition(async () => {
      await onSaveSpendProfile(spendProfile);
      setSavedNotice(true);
    });
  }

  const primaryBonus = activeBonuses[0] ?? null;
  const winner = rec?.picks[0] ?? null;
  const runnerUps = rec ? rec.picks.slice(1) : [];

  if (cards.filter((c) => !c.closed).length === 0) {
    return (
      <Card className="p-6 text-center">
        <p className="font-medium">No open cards yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Add cards in your wallet to see your personalized cheat sheet and best-card rankings.
        </p>
        <div className="mt-4">
          <Link href="/dashboard/cards">
            <Button size="sm">Add a card</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Search bar + category chips */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search a store or category (Uber, Whole Foods, Hyatt, Starbucks…)"
            aria-label="Store or category"
            className="h-11 pr-9 pl-10"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {CATEGORIES.map((c) => {
            const active =
              trimmed.toLowerCase() === c.label.toLowerCase() ||
              trimmed.toLowerCase() === c.id.toLowerCase();
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setQuery(active ? "" : c.label)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card text-foreground hover:bg-muted",
                )}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active sign-up bonus callout + toggle */}
      {primaryBonus && (
        <Card
          className={cn(
            "flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-center sm:justify-between",
            prioritizeBonus
              ? "border-primary/50 bg-primary/5"
              : "border-amber-500/30 bg-amber-500/5",
          )}
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <Sparkles
              className={cn(
                "mt-0.5 h-4 w-4 shrink-0",
                prioritizeBonus ? "text-primary" : "text-amber-600 dark:text-amber-400",
              )}
            />
            <div className="min-w-0">
              <p className="text-sm font-medium">
                Working on {primaryBonus.cardName} bonus
                {activeBonuses.length > 1 ? ` (+${activeBonuses.length - 1} more)` : ""}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {formatCents(primaryBonus.leftCents)} left
                {primaryBonus.daysLeft !== null ? ` · ${primaryBonus.daysLeft}d remaining` : ""}
                {primaryBonus.bonusText ? ` · ${primaryBonus.bonusText}` : ""}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant={prioritizeBonus ? "default" : "outline"}
            onClick={() => setPrioritizeBonus((v) => !v)}
            className="shrink-0 self-start sm:self-center"
          >
            {prioritizeBonus ? "Prioritizing bonus ✓" : "Prioritize bonus spend"}
          </Button>
        </Card>
      )}

      {/* Quarterly 5% Rotating Category Activations */}
      {rotatingCards.length > 0 && (
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <RefreshCw className="h-4 w-4 text-primary" />
            <span>{rotatingCards[0]!.info.quarterLabel} 5% rotating categories</span>
          </div>
          <ul className="mt-2.5 divide-y">
            {rotatingCards.map(({ card, info }) => {
              const active = Boolean(rotatingActivations[info.activationKey]);
              return (
                <li
                  key={info.activationKey}
                  className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <CardIcon templateKey={card.templateKey} issuer={card.issuer} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{card.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        5% on {info.description} (up to $1,500/qtr)
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    onClick={() => handleToggleRotating(info.activationKey)}
                  >
                    {active ? "Activated ✓" : "Activate 5%"}
                  </Button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {/* Default zero-typing Wallet Cheat Sheet */}
      {!rec && (
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">Your wallet cheat sheet</h2>
              <span className="text-xs text-muted-foreground">Tap any category for runner-ups</span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {cheatSheet.map((item) => (
                <button
                  key={item.category}
                  type="button"
                  onClick={() => setQuery(item.label)}
                  className="group flex items-center justify-between gap-3 rounded-xl border bg-card p-3.5 text-left transition-all hover:border-primary/40 hover:bg-muted/30"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {item.pick ? (
                      <CardIcon
                        templateKey={item.pick.templateKey}
                        issuer={item.pick.issuer}
                        className="h-6 w-9 shrink-0"
                      />
                    ) : null}
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                        {item.shortLabel}
                      </p>
                      <p className="truncate text-sm font-semibold group-hover:text-primary">
                        {item.pick ? item.pick.cardName : "No catalog card"}
                      </p>
                      {item.pick && (
                        <p className="truncate text-xs text-muted-foreground tabular-nums">
                          {fmtX(item.pick.x)} {item.pick.currency}
                        </p>
                      )}
                    </div>
                  </div>
                  {item.pick && (
                    <Badge variant="success" className="shrink-0 tabular-nums">
                      ~{item.pick.returnPct}%
                    </Badge>
                  )}
                </button>
              ))}
            </div>
          </section>

          {/* Interactive Monthly Spend Profile & Wallet Gap Optimizer */}
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-primary" />
                  <h2 className="text-sm font-semibold">Wallet spend optimizer</h2>
                </div>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  Your current wallet earns{" "}
                  <span className="font-semibold text-foreground">
                    ~{formatCents(spendAnalysis.annualRewardsCents)}/yr
                  </span>{" "}
                  ({spendAnalysis.blendedReturnPct}% blended) on{" "}
                  {formatCents(spendAnalysis.annualSpendCents)}/yr spend.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setOptimizerOpen((v) => !v)}
              >
                <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
                {optimizerOpen ? "Hide sliders" : "Adjust monthly spend"}
              </Button>
            </div>

            {optimizerOpen && (
              <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  {SPEND_CATEGORIES.map((cat) => (
                    <label key={cat.id} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between font-medium">
                        <span>{cat.label}</span>
                        <span className="tabular-nums text-foreground">
                          ${spendProfile[cat.id].toLocaleString("en-US")}/mo
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={cat.maxMonthlyDollars}
                        step={cat.step}
                        value={spendProfile[cat.id]}
                        onChange={(e) => {
                          setSavedNotice(false);
                          setSpendProfile((prev) => ({
                            ...prev,
                            [cat.id]: Number(e.target.value),
                          }));
                        }}
                        className="w-full accent-primary"
                      />
                    </label>
                  ))}
                </div>
                <div className="flex items-center gap-3 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    disabled={isPending}
                    onClick={handleSaveSpendProfile}
                  >
                    {isPending ? "Saving…" : "Save spend profile"}
                  </Button>
                  {savedNotice && (
                    <span className="text-xs font-medium text-success">Saved to your account.</span>
                  )}
                </div>
              </div>
            )}

            {spendAnalysis.recommendations.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Biggest wallet upgrades for your spend
                </p>
                <ul className="divide-y rounded-xl border bg-card">
                  {spendAnalysis.recommendations.map((r) => (
                    <li
                      key={r.templateKey}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <CardIcon templateKey={r.templateKey} issuer={r.issuer} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{r.name}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            Upgrades {r.improvedCategories.join(", ")} ·{" "}
                            {r.annualFeeCents > 0
                              ? `${formatCents(r.annualFeeCents)}/yr fee`
                              : "No annual fee"}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p className="text-sm font-bold text-success">
                          +{formatCents(r.extraAnnualRewardsCents)}/yr
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {r.netAnnualGainCents >= 0 ? "+" : "−"}
                          {formatCents(Math.abs(r.netAnnualGainCents))} net after fee
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Your current wallet already covers the top earn multipliers across your spend
                categories.
              </p>
            )}
          </Card>
        </div>
      )}

      {/* Smart search results */}
      {rec && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {rec.isCategory
                ? rec.categoryLabel
                : `“${rec.query}” counts as ${rec.categoryLabel.toLowerCase()}`}
              {rec.target.chain
                ? ` · ${rec.target.chain[0]!.toUpperCase()}${rec.target.chain.slice(1)}`
                : ""}
            </p>
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-xs font-medium text-primary hover:underline"
            >
              Back to cheat sheet
            </button>
          </div>

          {/* Unused statement credits to burn first */}
          {rec.matchedCredits.length > 0 && (
            <Card className="border-amber-500/35 bg-amber-500/5 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Gift className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <span>
                  Unused {rec.isCategory ? `${rec.categoryLabel.toLowerCase()} ` : ""}
                  {rec.matchedCredits.length === 1 ? "credit" : "credits"} to use first (100% back)
                </span>
              </div>
              <ul className="mt-2.5 divide-y divide-amber-500/15">
                {rec.matchedCredits.map((c) => {
                  const due = dueShort(c.daysLeft);
                  return (
                    <li
                      key={`${c.cardId}:${c.benefitId}`}
                      className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/dashboard/cards/${c.cardId}`}
                          className="truncate text-sm font-medium hover:text-primary hover:underline"
                        >
                          {c.benefitName}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">
                          {c.cardName}
                          {due ? ` · ${due}` : ""}
                        </p>
                      </div>
                      <Badge variant="outline" className="shrink-0 font-semibold tabular-nums">
                        {formatCents(c.remainingCents)} left
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          {/* Unlinked saved offers (when offer has no cardId attached) */}
          {rec.matchedOffers.some((o) => !o.cardId) && (
            <Card className="border-success/40 bg-success/5 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Tag className="h-4 w-4 text-success" />
                <span>Saved offers here</span>
              </div>
              <ul className="mt-2 space-y-1 text-sm">
                {rec.matchedOffers
                  .filter((o) => !o.cardId)
                  .map((o) => (
                    <li key={o.id}>
                      <span className="font-medium">{o.merchant}:</span>{" "}
                      {o.details || "added to card"}
                      {o.status === "available" && (
                        <span className="text-muted-foreground"> · not added yet</span>
                      )}
                    </li>
                  ))}
              </ul>
            </Card>
          )}

          {/* #1 Winner Hero Card */}
          {!winner ? (
            <Card className="p-4">
              <p className="text-sm text-muted-foreground">
                None of your open cards are in the catalog yet, so there are no earn rates to
                compare.
              </p>
            </Card>
          ) : (
            <Card className="border-success/40 bg-success/5 p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3.5">
                  <CardIcon
                    templateKey={winner.templateKey}
                    issuer={winner.issuer}
                    className="mt-0.5 h-8 w-12 shrink-0"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="success">{winner.reasonLabel}</Badge>
                      {winner.matchedOffers.length > 0 && winner.reason !== "offer" && (
                        <Badge variant="outline">Has offer</Badge>
                      )}
                    </div>
                    <Link
                      href={`/dashboard/cards/${winner.cardId}`}
                      className="block truncate text-lg font-bold hover:text-primary hover:underline"
                    >
                      {winner.cardName}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {fmtX(winner.x)}
                      {winner.currency === "Cash back"
                        ? " cash back"
                        : ` ${winner.currency} at ${formatCpp(winner.centsPerPoint)}`}
                      {winner.note ? ` · ${winner.note}` : ""}
                    </p>
                    {winner.matchedCredits.length > 0 && (
                      <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                        Use {formatCents(winner.matchedCredits[0]!.remainingCents)}{" "}
                        {winner.matchedCredits[0]!.benefitName}
                        {dueShort(winner.matchedCredits[0]!.daysLeft)
                          ? ` (${dueShort(winner.matchedCredits[0]!.daysLeft)})`
                          : ""}
                      </p>
                    )}
                    {winner.matchedOffers.length > 0 && (
                      <p className="text-sm font-medium text-success">
                        Offer: {winner.matchedOffers[0]!.details || "Active offer"}
                        {winner.matchedOffers[0]!.status === "available" ? " · activate first" : ""}
                      </p>
                    )}
                    {winner.activeBonus && (
                      <p className="text-xs text-muted-foreground tabular-nums">
                        Bonus: {formatCents(winner.activeBonus.leftCents)} left
                        {winner.activeBonus.daysLeft !== null
                          ? ` · ${winner.activeBonus.daysLeft}d remaining`
                          : ""}
                      </p>
                    )}
                    {winner.portal &&
                      ["flights", "hotels", "travel"].includes(rec.target.category) && (
                        <p className="text-xs text-muted-foreground">Tip: {winner.portal}.</p>
                      )}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-2xl font-bold tracking-tight tabular-nums">
                    {winner.reason === "credit" ? "100%" : `~${winner.effectiveReturnPct}%`}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {winner.reason === "credit"
                      ? "credit back"
                      : winner.offerBoostPct > 0
                        ? `${winner.returnPct}% + ${winner.offerBoostPct}%`
                        : "est. return"}
                  </p>
                </div>
              </div>
            </Card>
          )}

          {/* Runner-up cards */}
          {runnerUps.length > 0 && (
            <Card className="px-4 py-2">
              <p className="py-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                Runner-ups
              </p>
              <ol className="divide-y">
                {runnerUps.map((p) => (
                  <li key={p.cardId} className="flex items-start justify-between gap-4 py-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <CardIcon templateKey={p.templateKey} issuer={p.issuer} className="mt-0.5" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/dashboard/cards/${p.cardId}`}
                            className="font-medium hover:text-primary hover:underline"
                          >
                            {p.cardName}
                          </Link>
                          {p.matchedCredits.length > 0 && (
                            <Badge variant="outline">
                              {formatCents(p.matchedCredits[0]!.remainingCents)} credit
                            </Badge>
                          )}
                          {p.matchedOffers.length > 0 && (
                            <Badge variant="outline">
                              {p.offerBoostPct > 0 ? `+${p.offerBoostPct}% offer` : "Has offer"}
                            </Badge>
                          )}
                          {p.activeBonus && <Badge variant="outline">Active bonus</Badge>}
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {fmtX(p.x)}
                          {p.currency === "Cash back"
                            ? " (cash back)"
                            : ` ${p.currency} at ${formatCpp(p.centsPerPoint)}`}
                          {p.note && ` · ${p.note}`}
                        </p>
                        {p.matchedOffers.length > 0 && (
                          <p className="text-xs text-success">
                            {p.matchedOffers[0]!.details || "Saved offer"}
                            {p.matchedOffers[0]!.status === "available" ? " · not added yet" : ""}
                          </p>
                        )}
                        {p.rotating && (
                          <p className="text-xs text-muted-foreground">
                            Could be 5% if it&rsquo;s in this quarter&rsquo;s categories.
                          </p>
                        )}
                        {p.portal &&
                          ["flights", "hotels", "travel"].includes(rec.target.category) && (
                            <p className="text-xs text-muted-foreground">Tip: {p.portal}.</p>
                          )}
                      </div>
                    </div>
                    <span className="shrink-0 text-base font-semibold tabular-nums">
                      {p.reason === "credit" ? "100%" : `${p.effectiveReturnPct}%`}
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </section>
      )}

      {unknownCardNames.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Not ranked (no earn rates on file): {unknownCardNames.join(", ")}.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Earn rates as of {formatDate(EARN_REVIEWED)}. Point values come from your Points tab.
      </p>
    </div>
  );
}
