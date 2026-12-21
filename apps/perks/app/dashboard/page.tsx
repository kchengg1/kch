import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getLastActiveAt } from "@kch/auth/server";
import { Badge, Button, Card, CardDescription, CardTitle, Input } from "@kch/ui";
import { AnnualFeesCard } from "@/components/annual-fees-card";
import { CardIcon } from "@/components/card-icon";
import { CreditRow, dueLabel } from "@/components/credit-row";
import {
  CloseoutRitualCard,
  MonthlyStreakPill,
  MonthlyWrappedCard,
  WinBackBanner,
} from "@/components/engagement-cards";
import { LatestNewsCard } from "@/components/latest-news-card";
import { Meter } from "@/components/meter";
import { buildCatalogNews, loadCatalogNewsReleases } from "@/lib/catalog-news";
import { catalogUpdates, updateCount } from "@/lib/catalog-sync";
import { cardStyle } from "@/lib/card-style";
import { buildCertificateList } from "@/lib/certificates";
import {
  buildMonthlyRecap,
  computeMonthlyStreak,
  daysSinceLastActive,
  isMonthlyRecapWindow,
  isWinbackEligible,
} from "@/lib/engagement";
import { groupStandings } from "@/lib/group-standings";
import { formatCents } from "@/lib/money";
import { msrStatus } from "@/lib/msr";
import { buildPortfolioPnl, buildRenewalScorecard } from "@/lib/pnl";
import { breakEvenStatus, cardWorth } from "@/lib/worth";
import { groupOffers, merchantKey } from "@/lib/offer-groups";
import { isWeakOffer } from "@/lib/offer-value";
import {
  ensureSpendTargets,
  listCertificates,
  listEveryonesOffers,
  listHiddenMerchants,
  listOffers,
  listPoints,
  listReferrals,
  listRetentionOffers,
  listSpendTargets,
  loadGroupCards,
  loadPortfolio,
  today as getToday,
} from "@/lib/perks";
import { balanceValueCents, defaultCentsPerPoint, effectiveCentsPerPointX100 } from "@/lib/points";
import { spentThisYear } from "@/lib/spend-targets";
import { daysBetween, formatDate } from "@/lib/periods";
import { requireSession } from "@/lib/session";
import {
  markBonusReceivedAction,
  setMsrSpentAction,
  setSpendTargetAction,
  setSpendTargetTrackedAction,
  toggleCertificateUsedAction,
} from "./actions";
import {
  actionable,
  buildStatuses,
  compareUpcomingFees,
  featuredFeeCount,
  summarizeCards,
} from "@/lib/summary";
import { buildJan1Preview, expiringAtYearEnd, inYearEndWindow } from "@/lib/year-end";
import { shareableCards } from "@/lib/referrals";

/** Credits ending within this window sit in the main list; the rest are tucked below. */
const SOON_DAYS = 45;
const OFFER_DAYS = 14;

export default async function DashboardPage() {
  const { user } = await requireSession();
  const today = getToday();
  const [
    { cards, benefits, usage },
    offers,
    hidden,
    referrals,
    points,
    certificates,
    retentionOffers,
    newsReleases,
    lastActiveAt,
    groupOffersData,
    groupCardsData,
  ] = await Promise.all([
    loadPortfolio(user.id),
    listOffers(user.id),
    listHiddenMerchants(user.id),
    listReferrals(),
    listPoints(user.id),
    listCertificates(user.id),
    listRetentionOffers(user.id),
    loadCatalogNewsReleases(),
    getLastActiveAt(user.id),
    listEveryonesOffers(),
    loadGroupCards(),
  ]);
  const shareable = shareableCards(cards, referrals, user.id);
  const sharedAny = referrals.some((r) => r.userId === user.id);
  const friendLinks = referrals.filter((r) => r.userId !== user.id).length;
  const hiddenKeys = new Set(hidden.map((h) => h.merchantKey));
  const open = cards.filter((c) => !c.closed);

  if (open.length === 0) {
    return (
      <Card className="mx-auto max-w-xl text-center">
        <CardTitle>Add your cards to get started</CardTitle>
        <CardDescription className="mt-2">
          Paste a list of your cards, one per line, to bring everything in at once. Cards the
          tracker recognises come with their credits already filled in.
        </CardDescription>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/dashboard/cards/import">
            <Button>Import cards</Button>
          </Link>
          <Link href="/dashboard/cards">
            <Button variant="outline">Add a card</Button>
          </Link>
        </div>
      </Card>
    );
  }

  const statuses = buildStatuses(cards, benefits, usage, today);
  const todo = actionable(statuses);
  const yearEnd = inYearEndWindow(today) ? expiringAtYearEnd(statuses, today) : null;
  const jan1Preview = inYearEndWindow(today) ? buildJan1Preview(cards, benefits, today) : null;
  const soon = todo.filter((s) => (s.daysLeft ?? 0) <= SOON_DAYS);
  const later = todo.filter((s) => (s.daysLeft ?? 0) > SOON_DAYS);
  const thisMonth = todo.filter((s) => s.deadline && s.deadline.slice(0, 7) === today.slice(0, 7));
  const urgentCount = soon.filter((s) => (s.daysLeft ?? 99) <= 7).length;
  const sum = (list: typeof todo) => list.reduce((n, s) => n + s.remainingCents, 0);

  const summaries = summarizeCards(cards, benefits, usage, today);
  const captured = summaries.reduce((n, s) => n + s.capturedCents, 0);
  const available = summaries.reduce((n, s) => n + s.availableCents, 0);
  const fees = open.reduce((n, c) => n + c.annualFeeCents, 0);
  const capturePct = available > 0 ? Math.min(100, Math.round((captured / available) * 100)) : 0;

  const pointsValueCents = points.reduce(
    (n, p) => n + Math.round(balanceValueCents(p.balance, p.centsPerPointX100) / 100) * 100,
    0,
  );

  const cardById = new Map(cards.map((c) => [c.id, c]));
  const expiringCertificates = buildCertificateList(
    certificates,
    new Map(
      cards.map((c) => [
        c.id,
        { id: c.id, name: c.name, style: cardStyle(c.templateKey, c.issuer) },
      ]),
    ),
    today,
  ).expiringSoon;
  const expiringOffers = offers.filter(
    (o) =>
      (o.status === "available" || o.status === "added") &&
      o.expiresOn !== null &&
      o.expiresOn >= today &&
      daysBetween(today, o.expiresOn) <= OFFER_DAYS &&
      !hiddenKeys.has(merchantKey(o.merchant)) &&
      !isWeakOffer(o.details),
  );
  await ensureSpendTargets(user.id, cards);
  const goals = (await listSpendTargets(user.id))
    .filter((g) => g.tracked && open.some((c) => c.id === g.cardId))
    .map((g) => ({
      ...g,
      spent: spentThisYear(g, today),
      card: open.find((c) => c.id === g.cardId)!,
    }))
    .sort((a, b) => b.spent / b.targetCents - a.spent / a.targetCents);
  const bonuses = open
    .map((card) => ({ card, msr: msrStatus(card, today) }))
    .filter(
      (b): b is { card: (typeof open)[number]; msr: NonNullable<ReturnType<typeof msrStatus>> } =>
        b.msr !== null && (b.msr.state === "active" || b.msr.state === "met"),
    )
    .sort((a, b) => (a.msr.daysLeft ?? 9999) - (b.msr.daysLeft ?? 9999));
  const worthOf = (cardId: string, fee: number) =>
    cardWorth(
      benefits.filter((b) => b.cardId === cardId),
      fee,
      today,
    );
  const feesDue = summaries
    .filter((s) => s.card.annualFeeCents > 0)
    .sort((a, b) =>
      compareUpcomingFees(
        { nextFeeOn: a.nextFeeOn, annualFeeCents: a.card.annualFeeCents, name: a.card.name },
        { nextFeeOn: b.nextFeeOn, annualFeeCents: b.card.annualFeeCents, name: b.card.name },
      ),
    )
    .map((s) => {
      const worth = worthOf(s.card.id, s.card.annualFeeCents);
      const cardRetentions = retentionOffers.filter((r) => r.cardId === s.card.id);
      const renewal = buildRenewalScorecard({
        card: s.card,
        today,
        capturedCents: s.capturedCents,
        worthCents: worth.worthCents,
        nextFeeOn: s.nextFeeOn,
        offers,
        certificates,
        retentionOffers: cardRetentions,
      });
      return {
        cardId: s.card.id,
        cardName: s.card.name,
        templateKey: s.card.templateKey,
        issuer: s.card.issuer,
        annualFeeCents: s.card.annualFeeCents,
        nextFeeOn: s.nextFeeOn,
        daysUntilFee: s.nextFeeOn ? daysBetween(today, s.nextFeeOn) : null,
        worthCents: worth.worthCents,
        netCents: renewal?.netCents ?? worth.netCents,
        verdict: renewal?.verdict,
        inRenewalWindow: renewal?.inRenewalWindow,
      };
    });
  const initialFeesCount = featuredFeeCount(feesDue);

  const cardHealth = summaries
    .filter((s) => s.availableCents > 0 || s.card.annualFeeCents > 0)
    .sort((a, b) => b.availableCents - a.availableCents);

  const year = today.slice(0, 4);
  const portfolioBreakEven = breakEvenStatus(captured, fees, today);
  const pointValMap = new Map(points.map((p) => [p.program, effectiveCentsPerPointX100(p) / 100]));
  const pnl = buildPortfolioPnl({
    today,
    creditsCents: captured,
    annualFeesCents: fees,
    cards: open,
    offers,
    certificates,
    retentionOffers,
    valueOf: (program) => pointValMap.get(program) ?? defaultCentsPerPoint(program),
  });
  const heroFeeMarkerPct =
    available > 0 && fees > 0 && fees <= available
      ? Math.min(99, Math.max(1, Math.round((fees / available) * 100)))
      : null;

  const pendingSyncCardIds = open
    .filter(
      (c) =>
        updateCount(
          catalogUpdates(
            c.templateKey,
            benefits.filter((b) => b.cardId === c.id),
          ),
        ) > 0,
    )
    .map((c) => c.id);
  const news = buildCatalogNews(cards, pendingSyncCardIds, newsReleases);

  // Engagement habit loops: Monthly Streak, Close-Out-the-Month, Monthly Wrapped, Win-back.
  const streak = computeMonthlyStreak(cards, benefits, usage, today);
  const { leaderboard } = groupStandings(
    summarizeCards(groupCardsData.cards, groupCardsData.benefits, groupCardsData.usage, today),
    groupOffersData.people,
    groupCardsData.hidden,
    user.id,
  );
  const myRankIdx = leaderboard.findIndex((s) => s.userId === user.id);
  const monthlyRecap = buildMonthlyRecap({
    cards,
    benefits,
    usage,
    today,
    groupRank: myRankIdx >= 0 ? myRankIdx + 1 : null,
    groupSize: leaderboard.length,
  });
  const recapFeatured = isMonthlyRecapWindow(today);
  const daysSinceActive = daysSinceLastActive(lastActiveAt, today);
  const winbackSuggested = isWinbackEligible(
    lastActiveAt,
    today,
    todo.length,
    expiringOffers.length,
  );
  const currentMonthLabel = new Date(`${today}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    timeZone: "UTC",
  });

  return (
    <div className="space-y-6">
      {/* Greeting & Quick Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">
              Hi {user.name.split(" ")[0] || "there"}
            </h1>
            <MonthlyStreakPill streak={streak} variant="surface" />
          </div>
          <p className="text-sm text-muted-foreground">
            {todo.length === 0
              ? "Every tracked credit is used for its current period."
              : `${formatCents(sum(thisMonth))} in credits expires this month.`}
          </p>
        </div>
        <Link href="/dashboard/catch-up">
          <Button variant="outline" size="sm">
            {captured === 0 ? `Catch up on ${year}` : "Import or catch up"}
          </Button>
        </Link>
      </div>

      {winbackSuggested && (
        <WinBackBanner
          daysSinceActive={daysSinceActive}
          openCreditsCount={todo.length}
          expiringOffersCount={expiringOffers.length}
        />
      )}

      {/* Sapphire Concierge Portfolio Value Hero */}
      <section
        aria-label="Portfolio summary"
        className="sapphire-hero relative overflow-hidden rounded-[calc(var(--radius)+6px)] p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-white/70">
              {year} Portfolio Value
            </p>
            <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
              <span className="text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
                {formatCents(captured)}
              </span>
              {available > 0 && (
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-amber-300">
                  {capturePct}% captured
                </span>
              )}
              {portfolioBreakEven && (
                <span
                  className={
                    portfolioBreakEven.state === "covered"
                      ? "rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-emerald-200"
                      : portfolioBreakEven.state === "on-pace"
                        ? "rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-white/90"
                        : "rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-amber-200"
                  }
                >
                  {portfolioBreakEven.pct}% of fees ·{" "}
                  {portfolioBreakEven.state === "covered"
                    ? "Covered"
                    : portfolioBreakEven.state === "on-pace"
                      ? "On pace"
                      : "Behind pace"}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-sm text-white/75">
              {available > 0 ? `of ${formatCents(available)} in tracked credits · ` : ""}
              {fees > 0
                ? captured >= fees
                  ? `${formatCents(captured - fees)} ahead of ${formatCents(fees)} annual fees`
                  : `${formatCents(fees - captured)} away from covering ${formatCents(fees)} annual fees`
                : `${open.length} open card${open.length === 1 ? "" : "s"}`}
            </p>
            {(pnl.totalValueCents > 0 || pnl.annualFeesCents > 0) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/80 tabular-nums">
                <span className="rounded-md bg-white/12 px-2 py-0.5 font-semibold text-white">
                  {year} Net P&amp;L: {pnl.netProfitCents >= 0 ? "+" : "−"}
                  {formatCents(Math.abs(pnl.netProfitCents))}
                  {pnl.roiPct !== null ? ` (${pnl.roiPct >= 0 ? "+" : ""}${pnl.roiPct}% ROI)` : ""}
                </span>
                <span>Credits {formatCents(pnl.creditsCents)}</span>
                {pnl.offersCents > 0 && <span>· Offers {formatCents(pnl.offersCents)}</span>}
                {pnl.certificatesCents > 0 && (
                  <span>· Certs {formatCents(pnl.certificatesCents)}</span>
                )}
                {pnl.bonusesCents + pnl.retentionCents > 0 && (
                  <span>· SUBs/Retention {formatCents(pnl.bonusesCents + pnl.retentionCents)}</span>
                )}
                {pnl.annualFeesCents > 0 && <span>− Fees {formatCents(pnl.annualFeesCents)}</span>}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:shrink-0">
            <div className="rounded-xl bg-white/10 px-3.5 py-2.5 backdrop-blur-xs sm:min-w-[132px] sm:text-right">
              <p className="text-[11px] font-medium text-white/70">Expiring this month</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-amber-300">
                {formatCents(sum(thisMonth))}
              </p>
              <p className="text-[11px] text-white/65">
                {thisMonth.length === 0
                  ? "All clear"
                  : `${thisMonth.length} credit${thisMonth.length === 1 ? "" : "s"} left`}
              </p>
            </div>
            <Link
              href="/dashboard/points"
              className="rounded-xl bg-white/10 px-3.5 py-2.5 transition-colors hover:bg-white/16 backdrop-blur-xs sm:min-w-[132px] sm:text-right"
            >
              <p className="text-[11px] font-medium text-white/70">Points stash</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums">
                {formatCents(pointsValueCents)}
              </p>
              <p className="text-[11px] text-white/65">
                {points.length > 0
                  ? `${points.length} program${points.length === 1 ? "" : "s"}`
                  : "Add balances →"}
              </p>
            </Link>
          </div>
        </div>

        {available > 0 && (
          <div className="mt-4">
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-amber-300 transition-all"
                style={{ width: `${capturePct}%` }}
              />
              {heroFeeMarkerPct !== null && (
                <span
                  title={`Annual fees break-even: ${formatCents(fees)}`}
                  className="pointer-events-none absolute top-0 bottom-0 w-0.5 -translate-x-1/2 bg-white/80"
                  style={{ left: `${heroFeeMarkerPct}%` }}
                />
              )}
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-white/65">
              <span>$0</span>
              {fees > 0 && <span>Annual fees: {formatCents(fees)}</span>}
              <span>Tracked: {formatCents(available)}</span>
            </div>
          </div>
        )}
      </section>

      {/* Engagement Habit Loops: Close-Out-the-Month Ritual & Monthly Wrapped Recap */}
      <CloseoutRitualCard streak={streak} monthLabel={currentMonthLabel} />
      {monthlyRecap && <MonthlyWrappedCard recap={monthlyRecap} featured={recapFeatured} />}

      {/* Contextual Alerts */}
      {(yearEnd || (!sharedAny && shareable.length > 0)) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {yearEnd && (
            <Link
              href="/dashboard/year-end"
              className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-primary/30 bg-primary/6 px-4 py-3 transition-colors hover:bg-primary/10"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Year-end checklist</span>
                <span className="block text-xs text-muted-foreground">
                  {yearEnd.length
                    ? `${formatCents(sum(yearEnd))} in ${yearEnd.length} credit${yearEnd.length === 1 ? "" : "s"} resets by Dec 31`
                    : "Calendar-year credits are used"}
                  {" · spend caps & timing"}
                </span>
              </span>
              <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-primary" />
            </Link>
          )}

          {jan1Preview && jan1Preview.credits.length > 0 && (
            <Link
              href="/dashboard/year-end?tab=jan1"
              className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-success/30 bg-success/8 px-4 py-3 transition-colors hover:bg-success/12"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold">
                  Preview Jan 1, {jan1Preview.nextYear} reset
                </span>
                <span className="block text-xs text-muted-foreground">
                  {formatCents(jan1Preview.totalUnlockingCents)} unlocking across{" "}
                  {jan1Preview.credits.length} credit{jan1Preview.credits.length === 1 ? "" : "s"}{" "}
                  in {jan1Preview.daysUntilReset}d
                </span>
              </span>
              <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-success" />
            </Link>
          )}

          {!sharedAny && shareable.length > 0 && (
            <Link
              href="/dashboard/bonuses#referrals"
              className="flex items-center justify-between gap-3 rounded-[var(--radius)] border bg-card px-4 py-3 transition-colors hover:bg-muted/60"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Share your referral links</span>
                <span className="block text-xs text-muted-foreground">
                  {friendLinks > 0
                    ? `${friendLinks} link${friendLinks === 1 ? " is" : "s are"} already shared in the group.`
                    : `You have ${shareable.length} card${shareable.length === 1 ? "" : "s"} to share with friends.`}
                </span>
              </span>
              <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-primary" />
            </Link>
          )}
        </div>
      )}

      {/* 2-Column Asymmetric Overview */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Primary Stream (8 cols) */}
        <div className="space-y-6 lg:col-span-8">
          <section>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold">Use these next</h2>
                {urgentCount > 0 && (
                  <span className="rounded-full bg-destructive/12 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-destructive">
                    {urgentCount} urgent
                  </span>
                )}
              </div>
              {soon.length > 0 && (
                <span className="text-xs font-medium tabular-nums text-muted-foreground">
                  {formatCents(sum(soon))} due in {SOON_DAYS}d
                </span>
              )}
            </div>
            <Card className="mt-3 py-2">
              {soon.length === 0 ? (
                <p className="py-5 text-center text-sm text-muted-foreground">
                  Nothing is due in the next {SOON_DAYS} days.
                </p>
              ) : (
                <ul className="divide-y">
                  {soon.map((s) => (
                    <CreditRow key={s.benefit.id} status={s} today={today} />
                  ))}
                </ul>
              )}
            </Card>
            {later.length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">
                  {later.length} more with later deadlines, worth {formatCents(sum(later))}
                </summary>
                <Card className="mt-3 py-2">
                  <ul className="divide-y">
                    {later.map((s) => (
                      <CreditRow key={s.benefit.id} status={s} today={today} />
                    ))}
                  </ul>
                </Card>
              </details>
            )}
          </section>

          {bonuses.length > 0 && (
            <section>
              <h2 className="text-lg font-semibold">Sign-up bonuses in progress</h2>
              <Card className="mt-3 py-2">
                <ul className="divide-y">
                  {bonuses.map(({ card, msr }) => (
                    <li key={card.id} className="space-y-2.5 py-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <Link
                          href={`/dashboard/cards/${card.id}`}
                          className="inline-flex items-center gap-2 font-semibold hover:underline"
                        >
                          <CardIcon templateKey={card.templateKey} issuer={card.issuer} />
                          {card.name}
                        </Link>
                        <span className="text-sm text-muted-foreground">
                          {card.bonusText || "Bonus"}
                          {msr.daysLeft !== null && msr.state === "active" && (
                            <span
                              className={
                                msr.daysLeft <= 14 ? "font-semibold text-destructive" : undefined
                              }
                            >
                              {" · "}
                              {dueLabel(msr.daysLeft)}
                            </span>
                          )}
                        </span>
                      </div>
                      <Meter value={msr.spentCents} max={msr.requiredCents} tone="accent" />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="tabular-nums text-muted-foreground">
                          {formatCents(msr.spentCents)} of {formatCents(msr.requiredCents)}
                          {msr.state === "active"
                            ? ` · ${formatCents(msr.leftCents)} to go${msr.perDayCents ? `, about ${formatCents(msr.perDayCents)} a day` : ""}`
                            : " · requirement met"}
                        </span>
                        {msr.state === "active" ? (
                          <form
                            action={setMsrSpentAction.bind(null, card.id)}
                            className="flex items-center gap-2"
                          >
                            <Input
                              name="spent"
                              inputMode="decimal"
                              aria-label={`Total spent so far on ${card.name}`}
                              placeholder="Total spent, $"
                              className="h-8 w-32"
                              required
                            />
                            <Button type="submit" size="sm" variant="outline">
                              Update
                            </Button>
                          </form>
                        ) : (
                          <form action={markBonusReceivedAction.bind(null, card.id)}>
                            <Button type="submit" size="sm">
                              Bonus posted
                            </Button>
                          </form>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}

          {expiringCertificates.length > 0 && (
            <section>
              <div className="flex items-baseline justify-between">
                <h2 className="text-lg font-semibold">Certificates expiring soon</h2>
                <Link
                  href={"/dashboard/points?tab=certificates" as never}
                  className="text-sm font-medium text-primary hover:underline"
                >
                  All certificates →
                </Link>
              </div>
              <Card className="mt-3 py-2">
                <ul className="divide-y">
                  {expiringCertificates.map((c) => {
                    const card = c.cardId ? cardById.get(c.cardId) : undefined;
                    return (
                      <li key={c.id} className="flex items-center justify-between gap-4 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          {card && (
                            <CardIcon
                              templateKey={card.templateKey}
                              issuer={card.issuer}
                              className="shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-2 font-medium">
                              <span className="truncate">{c.title}</span>
                              {c.daysLeft !== null && (
                                <Badge
                                  variant="outline"
                                  className="border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                                >
                                  {dueLabel(c.daysLeft)}
                                </Badge>
                              )}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {[
                                c.cardName,
                                c.expiresOn ? `Expires ${formatDate(c.expiresOn, today)}` : null,
                                c.valueCents > 0 ? `~${formatCents(c.valueCents)}` : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                        </div>
                        <form action={toggleCertificateUsedAction.bind(null, c.id, true)}>
                          <Button type="submit" size="sm" variant="outline">
                            Mark used
                          </Button>
                        </form>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </section>
          )}

          {expiringOffers.length > 0 && (
            <section>
              <div className="flex items-baseline justify-between">
                <h2 className="text-lg font-semibold">Offers expiring soon</h2>
                <Link
                  href="/dashboard/offers"
                  className="text-sm font-medium text-primary hover:underline"
                >
                  All offers →
                </Link>
              </div>
              <Card className="mt-3 py-2">
                <ul className="divide-y">
                  {groupOffers(expiringOffers).map((g) => (
                    <li key={g.key} className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 font-medium">
                          {g.merchant}
                          {g.items.every((o) => o.status === "available") && (
                            <Badge variant="outline">Not added yet</Badge>
                          )}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {g.details || "Added to card"}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          {g.items.map((o) => {
                            const card = o.cardId ? cardById.get(o.cardId) : undefined;
                            return card ? (
                              <span key={o.id} className="inline-flex items-center gap-1">
                                <CardIcon
                                  templateKey={card.templateKey}
                                  issuer={card.issuer}
                                  className="h-3 w-[19px]"
                                />
                                {card.name}
                                {o.status === "added" && " ✓"}
                              </span>
                            ) : null;
                          })}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-medium text-muted-foreground">
                        {dueLabel(daysBetween(today, g.expiresOn!))}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}

          {goals.length > 0 && (
            <section>
              <h2 className="text-lg font-semibold">Spending goals for {year}</h2>
              <Card className="mt-3 py-2">
                <ul className="divide-y">
                  {goals.map((g) => (
                    <li key={g.id} className="space-y-2 py-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="inline-flex items-center gap-2 font-medium">
                          <CardIcon templateKey={g.card.templateKey} issuer={g.card.issuer} />
                          {g.card.name}: {g.name}
                        </span>
                        <span className="text-sm tabular-nums text-muted-foreground">
                          {formatCents(g.spent)} of {formatCents(g.targetCents)}
                        </span>
                      </div>
                      <Meter value={g.spent} max={g.targetCents} tone="primary" />
                      <p className="text-sm text-muted-foreground">
                        {g.spent >= g.targetCents
                          ? "Reached: "
                          : `${formatCents(g.targetCents - g.spent)} more for `}
                        {g.reward}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <form
                          action={setSpendTargetAction.bind(null, g.id)}
                          className="flex items-center gap-2"
                        >
                          <Input
                            name="spent"
                            inputMode="decimal"
                            aria-label={`Total spent on ${g.card.name} this year`}
                            placeholder="Spent this year, $"
                            className="h-8 w-36"
                            required
                          />
                          <Button type="submit" size="sm" variant="outline">
                            Update
                          </Button>
                        </form>
                        <form action={setSpendTargetTrackedAction.bind(null, g.id, false)}>
                          <Button
                            type="submit"
                            size="sm"
                            variant="ghost"
                            className="text-muted-foreground"
                          >
                            Not chasing this
                          </Button>
                        </form>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}
        </div>

        {/* Sticky Utility Rail (4 cols) */}
        <aside className="space-y-5 lg:sticky lg:top-20 lg:col-span-4">
          <LatestNewsCard news={news} today={today} />

          <AnnualFeesCard items={feesDue} today={today} initialCount={initialFeesCount} />

          {cardHealth.length > 0 && (
            <Card className="p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Card health</h2>
                <Link
                  href="/dashboard/cards"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  All {open.length} →
                </Link>
              </div>
              <ul className="mt-3 space-y-3">
                {cardHealth.map((s) => {
                  const be = breakEvenStatus(s.capturedCents, s.card.annualFeeCents, today);
                  return (
                    <li key={s.card.id}>
                      <Link
                        href={`/dashboard/cards/${s.card.id}`}
                        className="group block rounded-lg p-1 -m-1 transition-colors hover:bg-muted/60"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex min-w-0 items-center gap-2 font-medium">
                            <CardIcon
                              templateKey={s.card.templateKey}
                              issuer={s.card.issuer}
                              className="h-3.5 w-[22px]"
                            />
                            <span className="truncate group-hover:text-primary">{s.card.name}</span>
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold tabular-nums">
                            {s.availableCents > 0 ? (
                              <span>
                                {formatCents(s.capturedCents)}
                                <span className="font-normal text-muted-foreground">
                                  /{formatCents(s.availableCents)}
                                </span>
                              </span>
                            ) : (
                              <span className="font-normal text-muted-foreground">
                                {formatCents(s.card.annualFeeCents)} fee
                              </span>
                            )}
                            {be && (
                              <span
                                title={`${be.pct}% of ${formatCents(s.card.annualFeeCents)} annual fee`}
                                className={
                                  be.state === "covered"
                                    ? "rounded-full bg-success/14 px-1.5 py-0.5 text-[10px] font-semibold text-success"
                                    : be.state === "on-pace"
                                      ? "rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground"
                                      : "rounded-full bg-amber-500/14 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300"
                                }
                              >
                                {be.pct}%
                              </span>
                            )}
                          </span>
                        </div>
                        {s.availableCents > 0 && (
                          <Meter
                            value={s.capturedCents}
                            max={s.availableCents}
                            marker={s.card.annualFeeCents > 0 ? s.card.annualFeeCents : undefined}
                            markerLabel={
                              s.card.annualFeeCents > 0
                                ? `Annual fee break-even: ${formatCents(s.card.annualFeeCents)}`
                                : undefined
                            }
                            tone={s.capturedCents >= s.availableCents ? "success" : "primary"}
                            className="mt-1.5 h-1.5"
                          />
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
