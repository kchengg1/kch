import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Button, Card, CardDescription, CardTitle, cn } from "@kch/ui";
import { CardIcon } from "@/components/card-icon";
import { CreditRow } from "@/components/credit-row";
import { applyCatalogUpdatesAction } from "@/app/dashboard/actions";
import { catalogUpdates, updateCount } from "@/lib/catalog-sync";
import { formatCents } from "@/lib/money";
import {
  ensureSpendTargets,
  listReferrals,
  listSpendTargets,
  loadPortfolio,
  today as getToday,
} from "@/lib/perks";
import { CADENCE_LABEL, daysBetween, formatDate, isCadence } from "@/lib/periods";
import { requireSession } from "@/lib/session";
import { spentThisYear } from "@/lib/spend-targets";
import { buildStatuses } from "@/lib/summary";
import {
  anniversaryUnused,
  APPLY_LATER,
  APPLY_NOW,
  applyTips,
  buildJan1Preview,
  endsForGood,
  expiringAtYearEnd,
  notesFor,
  YEAR_END_SOURCE,
  yearEndOf,
  type Jan1ResetCadence,
  type YearEndNote,
} from "@/lib/year-end";

const JAN1_SECTIONS: { key: Jan1ResetCadence; title: string; short: string }[] = [
  { key: "annual", title: "Annual resets", short: "Annual" },
  { key: "semiannual", title: "First-half (Jan–Jun)", short: "H1" },
  { key: "quarterly", title: "Q1 (Jan–Mar)", short: "Q1" },
  { key: "monthly", title: "January monthly", short: "Jan" },
];

export const metadata: Metadata = { title: "Year-end checklist" };

const NOTE_LABEL: Record<YearEndNote["kind"], string> = {
  cap: "Cap resets",
  goal: "Spend goal",
  change: "Changing",
  info: "Note",
};

const money = (cents: number, cadence: string) =>
  cadence === "perk"
    ? "ongoing perk"
    : `${formatCents(cents)} ${isCadence(cadence) ? CADENCE_LABEL[cadence].toLowerCase() : cadence}`;

export default async function YearEndPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { user } = await requireSession();
  const { tab: tabParam } = await searchParams;
  const activeTab: "expiring" | "jan1" = tabParam === "jan1" ? "jan1" : "expiring";
  const today = getToday();
  const year = today.slice(0, 4);
  const end = yearEndOf(today);
  const daysLeft = daysBetween(today, end);
  const { cards, benefits, usage } = await loadPortfolio(user.id);
  const open = cards.filter((c) => !c.closed);
  const jan1Preview = buildJan1Preview(cards, benefits, today);
  const jan1Groups = JAN1_SECTIONS.map((sec) => ({
    ...sec,
    items: jan1Preview.credits.filter((c) => c.cadence === sec.key),
    subtotal: jan1Preview.byCadence[sec.key]?.cents ?? 0,
  })).filter((sec) => sec.items.length > 0);

  const statuses = buildStatuses(cards, benefits, usage, today);
  const expiring = expiringAtYearEnd(statuses, today);
  const expiringCents = expiring.reduce((n, s) => n + s.remainingCents, 0);
  const goneForGood = expiring.filter(endsForGood);
  const renewing = anniversaryUnused(statuses);

  await ensureSpendTargets(user.id, cards);
  const goals = (await listSpendTargets(user.id))
    .filter((g) => g.tracked && open.some((c) => c.id === g.cardId))
    .map((g) => ({
      ...g,
      spent: spentThisYear(g, today),
      card: open.find((c) => c.id === g.cardId)!,
    }));

  const cardNotes = open
    .map((card) => ({ card, notes: notesFor(card.templateKey, today) }))
    .filter((x) => x.notes.length > 0);

  const updates = open
    .map((card) => ({
      card,
      ...catalogUpdates(
        card.templateKey,
        benefits.filter((b) => b.cardId === card.id),
      ),
    }))
    .filter((u) => updateCount(u) > 0);

  const hasAmex = open.some((c) => /american express/i.test(c.issuer));
  const hasChase = open.some((c) => /chase/i.test(c.issuer));
  const myReferrals = (await listReferrals()).filter((r) => r.userId === user.id);

  const held = cards
    .filter((c) => !c.closed)
    .map((c) => ({ name: c.name, templateKey: c.templateKey }));
  const applyNow = applyTips(APPLY_NOW, held, today);
  const applyLater = applyTips(APPLY_LATER, held, today);

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm text-muted-foreground">
          <Link href="/dashboard" className="hover:underline">
            Overview
          </Link>{" "}
          /
        </p>
        <h1 className="text-2xl font-bold">
          {activeTab === "jan1"
            ? `Jan 1, ${jan1Preview.nextYear} reset preview`
            : "Year-end checklist"}
        </h1>
        <p className="text-muted-foreground">
          {activeTab === "jan1"
            ? `${formatCents(jan1Preview.totalUnlockingCents)} in fresh credits unlocks on January 1, ${jan1Preview.nextYear} (${jan1Preview.daysUntilReset} day${jan1Preview.daysUntilReset === 1 ? "" : "s"} away).`
            : daysLeft < 0
              ? "Calendar-year credits have reset."
              : `${daysLeft === 0 ? "Today is" : `${daysLeft} day${daysLeft === 1 ? "" : "s"} until`} December 31. ${
                  expiring.length
                    ? `${formatCents(expiringCents)} in credits resets or expires by then.`
                    : "Every calendar-year credit you track is used."
                }`}
        </p>
        <nav
          aria-label="Year-end view"
          className="mt-4 inline-flex rounded-full border bg-muted/50 p-1 text-sm"
        >
          <Link
            href="/dashboard/year-end"
            aria-current={activeTab === "expiring" ? "page" : undefined}
            className={cn(
              "rounded-full px-3.5 py-1 font-medium transition-colors",
              activeTab === "expiring"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Expiring Dec 31
          </Link>
          <Link
            href="/dashboard/year-end?tab=jan1"
            aria-current={activeTab === "jan1" ? "page" : undefined}
            className={cn(
              "rounded-full px-3.5 py-1 font-medium transition-colors",
              activeTab === "jan1"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Coming Jan 1 ({formatCents(jan1Preview.totalUnlockingCents)})
          </Link>
        </nav>
      </div>

      {activeTab === "jan1" ? (
        <>
          <Card className="max-w-3xl border-success/40">
            <p className="text-xs font-semibold uppercase tracking-wider text-success">
              Unlocking Jan 1, {jan1Preview.nextYear}
            </p>
            <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
              <span className="text-3xl font-bold tabular-nums">
                {formatCents(jan1Preview.totalUnlockingCents)}
              </span>
              <span className="text-sm text-muted-foreground">
                across {jan1Preview.credits.length} credit
                {jan1Preview.credits.length === 1 ? "" : "s"}
                {jan1Preview.fullYearCents > jan1Preview.totalUnlockingCents
                  ? ` · ${formatCents(jan1Preview.fullYearCents)} total for ${jan1Preview.nextYear}`
                  : ""}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {JAN1_SECTIONS.map((sec) => {
                const bucket = jan1Preview.byCadence[sec.key];
                if (!bucket || bucket.count === 0) return null;
                return (
                  <Badge key={sec.key} variant="secondary" className="tabular-nums">
                    {sec.short} · {formatCents(bucket.cents)}
                  </Badge>
                );
              })}
            </div>
          </Card>

          {jan1Preview.retiring.length > 0 && (
            <Card className="max-w-3xl border-destructive/30">
              <CardTitle>Ending Dec 31 (not returning in {jan1Preview.nextYear})</CardTitle>
              <ul className="mt-3 divide-y text-sm">
                {jan1Preview.retiring.map((r) => (
                  <li key={r.benefitId} className="flex items-center justify-between gap-4 py-2.5">
                    <Link
                      href={`/dashboard/cards/${r.cardId}`}
                      className="inline-flex min-w-0 items-center gap-2 hover:text-primary"
                    >
                      <CardIcon templateKey={r.templateKey} issuer={r.issuer} />
                      <span className="truncate font-medium">{r.benefitName}</span>
                      <span className="truncate text-muted-foreground">
                        · {r.cardName} · ends {formatDate(r.endsOn, today)}
                      </span>
                    </Link>
                    {r.amountCents > 0 && (
                      <span className="shrink-0 font-medium text-destructive tabular-nums">
                        {formatCents(r.amountCents)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {jan1Groups.length === 0 ? (
            <Card className="max-w-3xl">
              <p className="text-sm text-muted-foreground">
                No tracked calendar-year credits scheduled to reset on January 1.
              </p>
            </Card>
          ) : (
            jan1Groups.map((sec) => (
              <section key={sec.key} className="max-w-3xl">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-lg font-semibold">{sec.title}</h2>
                  <span className="text-sm font-medium text-muted-foreground tabular-nums">
                    {formatCents(sec.subtotal)}
                  </span>
                </div>
                <Card className="mt-3 py-2">
                  <ul className="divide-y text-sm">
                    {sec.items.map((item) => (
                      <li
                        key={item.benefitId}
                        className="flex items-center justify-between gap-4 py-3"
                      >
                        <Link
                          href={`/dashboard/cards/${item.cardId}`}
                          className="flex min-w-0 items-center gap-2.5 hover:text-primary"
                        >
                          <CardIcon templateKey={item.templateKey} issuer={item.issuer} />
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2 font-medium">
                              {item.benefitName}
                              {item.enrollRequired && !item.enrolled && (
                                <Badge variant="outline">Needs enrollment</Badge>
                              )}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {item.cardName} · {item.periodLabel}
                            </span>
                          </span>
                        </Link>
                        {item.amountCents > 0 && (
                          <span className="shrink-0 font-semibold tabular-nums">
                            {formatCents(item.amountCents)}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </Card>
              </section>
            ))
          )}

          {jan1Preview.upcomingNotes.length > 0 && (
            <section className="max-w-3xl">
              <h2 className="text-lg font-semibold">
                {jan1Preview.nextYear} changes &amp; cap resets
              </h2>
              <Card className="mt-3 py-2">
                <ul className="divide-y">
                  {jan1Preview.upcomingNotes.map((entry) => (
                    <li key={entry.cardId} className="py-3 text-sm">
                      <p className="inline-flex items-center gap-2 font-medium">
                        <CardIcon templateKey={entry.templateKey} issuer={entry.issuer} />
                        {entry.cardName}
                      </p>
                      <ul className="mt-1 space-y-1">
                        {entry.notes.map((n) => (
                          <li key={n.text} className="flex gap-2">
                            <Badge
                              variant={n.kind === "change" ? "outline" : "secondary"}
                              className="shrink-0"
                            >
                              {NOTE_LABEL[n.kind]}
                            </Badge>
                            <span className="text-muted-foreground">{n.text}</span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}

          {jan1Preview.anniversaryNotResetting.length > 0 && (
            <details className="max-w-3xl">
              <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
                Not resetting Jan 1: {jan1Preview.anniversaryNotResetting.length} cardmember-year
                credit{jan1Preview.anniversaryNotResetting.length === 1 ? "" : "s"} (
                {formatCents(
                  jan1Preview.anniversaryNotResetting.reduce((n, a) => n + a.amountCents, 0),
                )}
                )
              </summary>
              <Card className="mt-3 py-2">
                <ul className="divide-y text-sm">
                  {jan1Preview.anniversaryNotResetting.map((a) => (
                    <li
                      key={a.benefitId}
                      className="flex items-center justify-between gap-4 py-2.5"
                    >
                      <Link
                        href={`/dashboard/cards/${a.cardId}`}
                        className="inline-flex min-w-0 items-center gap-2 hover:text-primary"
                      >
                        <CardIcon templateKey={a.templateKey} issuer={a.issuer} />
                        <span className="truncate font-medium">{a.benefitName}</span>
                        <span className="truncate text-muted-foreground">
                          · {a.cardName}
                          {a.renewsOn ? ` · renews ${formatDate(a.renewsOn, today)}` : ""}
                        </span>
                      </Link>
                      {a.amountCents > 0 && (
                        <span className="shrink-0 font-medium tabular-nums">
                          {formatCents(a.amountCents)}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            </details>
          )}
        </>
      ) : (
        <>
          {updates.length > 0 && (
            <Card className="max-w-3xl border-primary/40">
              <CardTitle>Credits changed for {year}</CardTitle>
              <CardDescription className="mt-1">
                The card catalog was updated after these cards were added. Review the changes, then
                apply them so the checklist below is complete.
              </CardDescription>
              <ul className="mt-4 divide-y">
                {updates.map(({ card, added, changed, removed }) => (
                  <li
                    key={card.id}
                    className="flex flex-col gap-3 py-3 sm:flex-row sm:justify-between"
                  >
                    <div className="min-w-0 text-sm">
                      <p className="inline-flex items-center gap-2 font-medium">
                        <CardIcon templateKey={card.templateKey} issuer={card.issuer} />
                        {card.name}
                      </p>
                      <ul className="mt-1 space-y-0.5 text-muted-foreground">
                        {added.map((t) => (
                          <li key={`a-${t.name}`}>
                            New: {t.name}
                            {t.cadence !== "perk" &&
                              `, ${money(Math.round((t.amount ?? 0) * 100), t.cadence)}`}
                          </li>
                        ))}
                        {changed.map(({ benefit, template }) => (
                          <li key={`c-${benefit.id}`}>
                            Changed: {benefit.name}, {money(benefit.amountCents, benefit.cadence)} →{" "}
                            {money(Math.round((template.amount ?? 0) * 100), template.cadence)}
                            {template.endsOn && `, ends ${formatDate(template.endsOn, today)}`}
                          </li>
                        ))}
                        {removed.map((b) => (
                          <li key={`r-${b.id}`}>Removed: {b.name}, no longer offered</li>
                        ))}
                      </ul>
                    </div>
                    <form
                      action={applyCatalogUpdatesAction.bind(null, card.id)}
                      className="shrink-0"
                    >
                      <Button type="submit" size="sm">
                        Apply {updateCount({ added, changed, removed })} update
                        {updateCount({ added, changed, removed }) === 1 ? "" : "s"}
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <section>
            <h2 className="text-lg font-semibold">Use before December 31</h2>
            <p className="text-sm text-muted-foreground">
              Calendar-year, half-year, Q4 and December credits. Charges have to post, not just be
              made, by December 31, so leave a few days.
            </p>
            <Card className="mt-3 py-2">
              {expiring.length === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">Nothing left to use this year.</p>
              ) : (
                <ul className="divide-y">
                  {expiring.map((s) => (
                    <CreditRow key={s.benefit.id} status={s} today={today} />
                  ))}
                </ul>
              )}
            </Card>
            {goneForGood.length > 0 && (
              <p className="mt-2 text-sm font-medium text-destructive">
                {goneForGood.map((s) => s.benefit.name).join(", ")}{" "}
                {goneForGood.length === 1 ? "doesn't" : "don't"} come back after this.
              </p>
            )}
          </section>

          {renewing.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
                No rush: {renewing.length} cardmember-year credit{renewing.length === 1 ? "" : "s"},
                worth {formatCents(renewing.reduce((n, s) => n + s.remainingCents, 0))}, renew on
                the card anniversary instead of January 1
              </summary>
              <Card className="mt-3 py-2">
                <ul className="divide-y">
                  {renewing.map((s) => (
                    <CreditRow key={s.benefit.id} status={s} today={today} />
                  ))}
                </ul>
              </Card>
            </details>
          )}

          {goals.length > 0 && (
            <section>
              <h2 className="text-lg font-semibold">Spend goals reset January 1</h2>
              <p className="text-sm text-muted-foreground">
                Finish these by December 31 or start fresh in January.
              </p>
              <Card className="mt-3 py-2">
                <ul className="divide-y text-sm">
                  {goals.map((g) => (
                    <li key={g.id} className="flex items-center justify-between gap-4 py-3">
                      <span className="min-w-0">
                        <span className="font-medium">{g.name}</span>{" "}
                        <span className="text-muted-foreground">
                          · {g.card.name} · {g.reward}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {g.spent >= g.targetCents ? (
                          <Badge variant="success">Met</Badge>
                        ) : (
                          `${formatCents(g.targetCents - g.spent)} to go`
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
              <p className="mt-2 text-sm text-muted-foreground">
                Update what you&rsquo;ve spent from the{" "}
                <Link href="/dashboard" className="underline">
                  Overview
                </Link>
                .
              </p>
            </section>
          )}

          {cardNotes.length > 0 && (
            <section>
              <h2 className="text-lg font-semibold">Your cards at year end</h2>
              <Card className="mt-3 py-2">
                <ul className="divide-y">
                  {cardNotes.map(({ card, notes }) => (
                    <li key={card.id} className="py-3 text-sm">
                      <p className="inline-flex items-center gap-2 font-medium">
                        <CardIcon templateKey={card.templateKey} issuer={card.issuer} />
                        {card.name}
                      </p>
                      <ul className="mt-1 space-y-1">
                        {notes.map((n) => (
                          <li key={n.text} className="flex gap-2">
                            <Badge
                              variant={n.kind === "change" ? "outline" : "secondary"}
                              className="shrink-0"
                            >
                              {NOTE_LABEL[n.kind]}
                            </Badge>
                            <span className="text-muted-foreground">{n.text}</span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}

          {(hasAmex || hasChase) && (
            <section>
              <h2 className="text-lg font-semibold">Referral limits reset January 1</h2>
              <Card className="mt-3 space-y-2 text-sm">
                {hasAmex && (
                  <p>
                    <span className="font-medium">Amex:</span>{" "}
                    <span className="text-muted-foreground">
                      points from up to 5 referrals a calendar year.
                    </span>
                  </p>
                )}
                {hasChase && (
                  <p>
                    <span className="font-medium">Chase:</span>{" "}
                    <span className="text-muted-foreground">
                      50,000 to 200,000 referral points a year, depending on the card.
                    </span>
                  </p>
                )}
                <p className="text-muted-foreground">
                  If you&rsquo;ve hit this year&rsquo;s cap, wait until January to send links. If
                  not, referrals that post by December 31 count toward {year}.{" "}
                  <Link href="/dashboard/bonuses" className="underline">
                    {myReferrals.length
                      ? `Your ${myReferrals.length} referral link${myReferrals.length === 1 ? "" : "s"}`
                      : "Add your referral links"}
                  </Link>
                </p>
              </Card>
            </section>
          )}

          {(applyNow.length > 0 || applyLater.length > 0) && (
            <section>
              <h2 className="text-lg font-semibold">Applying before year end</h2>
              <Card className="mt-3 py-2">
                <ul className="divide-y text-sm">
                  {applyNow.map((t) => (
                    <li key={t.name} className="py-3">
                      <p className="flex items-center gap-2 font-medium">
                        {t.name} <Badge variant="success">Good in December</Badge>
                      </p>
                      <p className="text-muted-foreground">{t.text}</p>
                    </li>
                  ))}
                  {applyLater.map((t) => (
                    <li key={t.name} className="py-3">
                      <p className="flex items-center gap-2 font-medium">
                        {t.name} <Badge variant="secondary">Wait until January</Badge>
                      </p>
                      <p className="text-muted-foreground">{t.text}</p>
                    </li>
                  ))}
                </ul>
              </Card>
              <p className="mt-2 text-sm text-muted-foreground">
                Check{" "}
                <Link href="/dashboard/bonuses" className="underline">
                  Bonuses
                </Link>{" "}
                for application rules like Chase 5/24 before applying.
              </p>
            </section>
          )}

          <p className="text-xs text-muted-foreground">
            Based on{" "}
            <a href={YEAR_END_SOURCE.url} className="underline" target="_blank" rel="noreferrer">
              {YEAR_END_SOURCE.title}
            </a>
            . Confirm terms with the issuer before a big purchase.
          </p>
        </>
      )}
    </div>
  );
}
