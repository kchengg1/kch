"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  PartyPopper,
  SkipForward,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import type {
  CardStyle,
  MobileCloseoutCredit,
  MobileMonthlyRecap,
  MobileStreakSummary,
} from "@kch/perks-types";
import { Badge, Button, Card, cn } from "@kch/ui";
import { markUsedAction, skipBenefitPeriodAction } from "@/app/dashboard/actions";
import { formatCents } from "@/lib/money";

function CardSwatch({ style, className }: { style: CardStyle; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-block h-4 w-6 shrink-0 overflow-hidden rounded-[3px] shadow-xs ring-1 ring-black/10",
        className,
      )}
      style={{ background: `linear-gradient(135deg, ${style.from}, ${style.to})` }}
    >
      <span
        className="absolute top-[30%] left-[12%] h-[30%] w-[26%] rounded-[1px]"
        style={{ background: style.chip, boxShadow: "inset 0 0 0 0.5px rgba(0,0,0,.25)" }}
      />
    </span>
  );
}

/**
 * Compact monthly closeout streak badge + current month progress bar,
 * shown in the Overview hero / greeting area.
 */
export function MonthlyStreakPill({
  streak,
  variant = "surface",
}: {
  streak: MobileStreakSummary;
  variant?: "hero" | "surface";
}) {
  if (streak.thisMonthTotalCount === 0 && streak.currentMonthlyStreak === 0) return null;

  const pct =
    streak.thisMonthTotalCount > 0
      ? Math.min(
          100,
          Math.round((streak.thisMonthCapturedCount / streak.thisMonthTotalCount) * 100),
        )
      : 0;
  const hasStreak = streak.currentMonthlyStreak > 0;
  const isHero = variant === "hero";

  return (
    <div
      title={
        streak.bestMonthlyStreak > streak.currentMonthlyStreak
          ? `Best streak: ${streak.bestMonthlyStreak} consecutive 100% months`
          : "Consecutive months with 100% of monthly credits settled"
      }
      className={cn(
        "inline-flex items-center gap-2.5 rounded-full px-3 py-1.5 text-xs transition-colors",
        isHero
          ? "bg-white/12 text-white backdrop-blur-xs"
          : "border bg-card text-foreground shadow-xs",
      )}
    >
      <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
        <Flame
          aria-hidden
          className={cn(
            "h-3.5 w-3.5",
            hasStreak
              ? isHero
                ? "text-amber-300"
                : "text-amber-600 dark:text-amber-400"
              : isHero
                ? "text-white/60"
                : "text-muted-foreground",
          )}
        />
        {hasStreak
          ? `${streak.currentMonthlyStreak}-mo streak`
          : streak.thisMonthComplete
            ? "Month complete"
            : "Monthly streak"}
      </span>

      {streak.thisMonthTotalCount > 0 && (
        <>
          <span aria-hidden className={cn("h-3 w-px", isHero ? "bg-white/25" : "bg-border")} />
          <span className="inline-flex items-center gap-2">
            <span
              className={cn(
                "tabular-nums font-medium",
                isHero ? "text-white/85" : "text-muted-foreground",
              )}
            >
              {streak.thisMonthComplete
                ? `${streak.thisMonthTotalCount}/${streak.thisMonthTotalCount} ✓`
                : `${streak.thisMonthCapturedCount}/${streak.thisMonthTotalCount}`}
            </span>
            <span
              aria-hidden
              className={cn(
                "h-1.5 w-12 overflow-hidden rounded-full",
                isHero ? "bg-white/20" : "bg-muted",
              )}
            >
              <span
                className={cn(
                  "block h-full rounded-full transition-all",
                  streak.thisMonthComplete
                    ? isHero
                      ? "bg-emerald-300"
                      : "bg-success"
                    : isHero
                      ? "bg-amber-300"
                      : "bg-primary",
                )}
                style={{ width: `${pct}%` }}
              />
            </span>
          </span>
        </>
      )}
    </div>
  );
}

/**
 * "Close Out the Month" 30-second ritual card, shown during the last 5 days of
 * the month when monthly credits exist. Supports 1-tap Mark used / Skip this
 * month with optimistic progress and a celebratory completion state.
 */
export function CloseoutRitualCard({
  streak,
  monthLabel,
}: {
  streak: MobileStreakSummary;
  monthLabel: string;
}) {
  const [settledIds, setSettledIds] = useState<Record<string, "used" | "skipped">>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  if (!streak.inCloseoutWindow || streak.thisMonthTotalCount === 0) return null;

  const remainingCredits: MobileCloseoutCredit[] = streak.closeoutCredits.filter(
    (c) => !settledIds[c.benefitId],
  );
  const locallySettledCount = streak.closeoutCredits.filter((c) =>
    Boolean(settledIds[c.benefitId]),
  ).length;
  const doneCount = Math.min(
    streak.thisMonthTotalCount,
    streak.thisMonthCapturedCount + locallySettledCount,
  );
  const allDone = remainingCredits.length === 0;
  const remainingCents = remainingCredits.reduce((n, c) => n + c.remainingCents, 0);
  const pct = Math.min(100, Math.round((doneCount / streak.thisMonthTotalCount) * 100));

  // If the month was already complete before this session and user didn't interact,
  // still show a sleek celebratory confirmation during closeout window.
  const projectedStreak = allDone
    ? streak.thisMonthComplete
      ? streak.currentMonthlyStreak
      : streak.currentMonthlyStreak + 1
    : streak.currentMonthlyStreak;

  function handleAction(credit: MobileCloseoutCredit, kind: "used" | "skipped") {
    setBusyId(credit.benefitId);
    setSettledIds((prev) => ({ ...prev, [credit.benefitId]: kind }));
    startTransition(async () => {
      try {
        if (kind === "used") {
          await markUsedAction(credit.benefitId, credit.periodKey);
        } else {
          await skipBenefitPeriodAction(credit.benefitId, credit.periodKey);
        }
      } catch {
        setSettledIds((prev) => {
          const next = { ...prev };
          delete next[credit.benefitId];
          return next;
        });
      } finally {
        setBusyId((curr) => (curr === credit.benefitId ? null : curr));
      }
    });
  }

  const countdownLabel =
    streak.closeoutDaysLeft === 0
      ? "Ends today"
      : streak.closeoutDaysLeft === 1
        ? "1 day left"
        : `${streak.closeoutDaysLeft} days left`;

  if (allDone) {
    return (
      <Card className="border-success/35 bg-success/[0.06] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success">
              <PartyPopper aria-hidden className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-foreground">
                  {monthLabel} closed out!
                </h2>
                {projectedStreak > 0 && (
                  <Badge variant="success" className="tabular-nums">
                    <Flame aria-hidden className="mr-1 h-3 w-3" />
                    {projectedStreak}-month streak
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">
                All {streak.thisMonthTotalCount} monthly credit
                {streak.thisMonthTotalCount === 1 ? "" : "s"} accounted for — nothing left on the
                table.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success">
            <CheckCircle2 aria-hidden className="h-4 w-4" />
            100% settled
          </span>
        </div>
      </Card>
    );
  }

  return (
    <Card className="border-amber-500/35 bg-gradient-to-br from-amber-500/[0.07] via-card to-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              <CalendarCheck2 aria-hidden className="h-3 w-3" />
              30-second close-out
            </span>
            <span className="rounded-full bg-destructive/12 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-destructive">
              {countdownLabel}
            </span>
          </div>
          <h2 className="mt-1.5 text-base font-semibold text-foreground">
            Close out {monthLabel} —{" "}
            <span className="tabular-nums text-primary">{formatCents(remainingCents)}</span> left
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Mark credits you used or skip any you&rsquo;re passing on to protect your monthly
            streak.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
          <span className="font-semibold text-foreground">
            {doneCount}/{streak.thisMonthTotalCount}
          </span>
          <span>done</span>
        </div>
      </div>

      {/* Progress bar */}
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-amber-500 transition-all dark:bg-amber-400"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Interactive list */}
      <ul className="mt-3 divide-y rounded-xl border bg-card px-3">
        {remainingCredits.map((credit) => {
          const isBusy = busyId === credit.benefitId;
          return (
            <li
              key={credit.benefitId}
              className="flex flex-col gap-2.5 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="inline-flex min-w-[52px] shrink-0 items-center justify-center rounded-lg bg-amber-500/12 px-2 py-1 text-xs font-bold tabular-nums text-amber-900 dark:text-amber-300">
                  {credit.remainingCents > 0 ? formatCents(credit.remainingCents) : "Perk"}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {credit.benefitName}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CardSwatch style={credit.cardStyle} className="h-3 w-[19px]" />
                    <span className="truncate">{credit.cardName}</span>
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 pl-[62px] sm:pl-0">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={isBusy}
                  onClick={() => handleAction(credit, "skipped")}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  <SkipForward aria-hidden className="mr-1 h-3.5 w-3.5" />
                  Skip this month
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => handleAction(credit, "used")}
                >
                  <Check aria-hidden className="mr-1 h-3.5 w-3.5" />
                  Mark used
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/**
 * Monthly Wrapped Recap Card: shown expanded during the first 7 days of the
 * month, or as a compact expandable toggle afterward.
 */
export function MonthlyWrappedCard({
  recap,
  featured,
}: {
  recap: MobileMonthlyRecap;
  featured: boolean;
}) {
  const [expanded, setExpanded] = useState(featured);

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        className="flex w-full items-center justify-between gap-3 rounded-[var(--radius)] border bg-card px-4 py-3 text-left transition-colors hover:bg-muted/50"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Sparkles aria-hidden className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-foreground">
              {recap.monthLabel} Wrapped
            </span>
            <span className="block text-xs tabular-nums text-muted-foreground">
              {formatCents(recap.capturedCents)} captured ({recap.capturePct}%)
              {recap.groupRank !== null && recap.groupSize >= 2
                ? ` · #${recap.groupRank} of ${recap.groupSize} in group`
                : ""}
            </span>
          </span>
        </span>
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
    );
  }

  return (
    <Card className="relative overflow-hidden border-primary/25 bg-gradient-to-br from-primary/[0.06] via-card to-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/12 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
              <Sparkles aria-hidden className="h-3 w-3" />
              Monthly Wrapped
            </span>
            <span className="text-xs font-medium text-muted-foreground">{recap.monthLabel}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-2.5">
            <span className="text-2xl font-bold tracking-tight tabular-nums text-foreground sm:text-3xl">
              {formatCents(recap.capturedCents)}
            </span>
            <span className="rounded-full bg-success/14 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-success">
              {recap.capturePct}% captured
            </span>
            {recap.availableCents > 0 && (
              <span className="text-xs tabular-nums text-muted-foreground">
                of {formatCents(recap.availableCents)} tracked
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-label={`Collapse ${recap.monthLabel} recap`}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ChevronUp aria-hidden className="h-4 w-4" />
        </button>
      </div>

      {recap.availableCents > 0 && (
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-success transition-all"
            style={{ width: `${recap.capturePct}%` }}
          />
        </div>
      )}

      <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
        <div className="rounded-xl border bg-card/80 px-3 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Credits used</p>
          <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
            {recap.creditsUsedCount}
          </p>
        </div>

        <div className="rounded-xl border bg-card/80 px-3 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Top card</p>
          {recap.topCardName ? (
            <p className="mt-0.5 truncate text-sm font-semibold text-foreground">
              {recap.topCardName}{" "}
              <span className="tabular-nums text-primary">({formatCents(recap.topCardCents)})</span>
            </p>
          ) : (
            <p className="mt-0.5 text-sm text-muted-foreground">—</p>
          )}
        </div>

        <div className="rounded-xl border bg-card/80 px-3 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Group rank</p>
          {recap.groupRank !== null && recap.groupSize >= 2 ? (
            <p className="mt-0.5 inline-flex items-center gap-1.5 text-base font-bold tabular-nums text-foreground">
              <Trophy aria-hidden className="h-4 w-4 text-amber-500" />#{recap.groupRank}
              <span className="text-xs font-normal text-muted-foreground">
                of {recap.groupSize}
              </span>
            </p>
          ) : (
            <p className="mt-0.5 text-sm text-muted-foreground">Solo tracker</p>
          )}
        </div>
      </div>
    </Card>
  );
}

/**
 * Win-Back "Quick 1-Minute Catch-Up" Banner: shown when returning after 14+
 * days away with open credits or expiring offers waiting.
 */
export function WinBackBanner({
  daysSinceActive,
  openCreditsCount,
  expiringOffersCount,
}: {
  daysSinceActive: number | null;
  openCreditsCount: number;
  expiringOffersCount: number;
}) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  const waitingParts: string[] = [];
  if (openCreditsCount > 0) {
    waitingParts.push(`${openCreditsCount} open credit${openCreditsCount === 1 ? "" : "s"}`);
  }
  if (expiringOffersCount > 0) {
    waitingParts.push(
      `${expiringOffersCount} expiring offer${expiringOffersCount === 1 ? "" : "s"}`,
    );
  }

  return (
    <div className="relative flex flex-col gap-3 rounded-[var(--radius)] border border-primary/30 bg-primary/[0.06] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3 pr-7 sm:pr-0">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/14 text-primary">
          <Sparkles aria-hidden className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            Welcome back{daysSinceActive ? ` — it\u2019s been ${daysSinceActive} days` : ""}!
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            You have {waitingParts.join(" and ")} waiting. Run a quick 1-minute catch-up to log
            anything you already used.
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 pl-12 sm:pl-0">
        <Link href="/dashboard/catch-up">
          <Button size="sm">
            Quick 1-minute catch-up
            <ArrowRight aria-hidden className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        </Link>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss welcome back banner"
          className="absolute top-2.5 right-2.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:static"
        >
          <X aria-hidden className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
