import "server-only";
import {
  and,
  db,
  eq,
  inArray,
  perksCard,
  perksHiddenMerchant,
  perksNotification,
  perksOffer,
  perksSettings,
  user,
  type PerksCard,
  type PerksSettings,
} from "@kch/db";
import type { NotificationKind, NotificationPrefs } from "@kch/perks-types";
import {
  buildCatalogNews,
  loadCatalogNewsReleases,
  type CatalogNewsReleaseRecord,
} from "./catalog-news";
import { isDigestDay, sendDigest } from "./digest";
import {
  buildMonthlyRecap,
  currentHourIn,
  dayOneResetCredits,
  DEFAULT_NOTIFICATION_PREFS,
  isInQuietHours,
  isWinbackEligible,
  lastCallItems,
  rotatingActivationAlert,
  WINBACK_INACTIVE_DAYS,
  type EngagementUsageRow,
  type LastCallCertInput,
  type LastCallOfferInput,
} from "./engagement";
import { groupStandings, ordinal } from "./group-standings";
import { formatCents } from "./money";
import { msrStatus } from "./msr";
import { merchantKey } from "./offer-groups";
import { isWeakOffer } from "./offer-value";
import { daysBetween, todayIn } from "./periods";
import {
  dateOf,
  extractNotificationPrefs,
  getSettings,
  listCertificates,
  listHiddenMerchants,
  listOffers,
  listRetentionOffers,
  loadGroupCards,
  loadPortfolio,
  otherUserIds,
  parseJsonRecord,
} from "./perks";
import { buildRenewalScorecard, type PnlRetentionInput } from "./pnl";
import { sendPush, type PushMessage } from "./push";
import { firstName } from "./shared-offers";
import {
  actionable,
  buildStatuses,
  summarizeCards,
  type BenefitRow,
  type CardRow,
} from "./summary";
import { cardWorth } from "./worth";

/* ---- Pure preference, quiet-hours, priority & batching logic ----------- */

export const NOTIFICATION_PRIORITY: Record<NotificationKind, number> = {
  last_call: 100,
  msr_pace: 90,
  annual_fee: 80,
  nudge: 75,
  rank_change: 70,
  group_offer: 68,
  referral_invite: 66,
  reset: 65,
  rotating_5pct: 60,
  monthly_recap: 55,
  card_news: 50,
  expiring: 45,
  stale_sync: 30,
  winback: 20,
  system: 10,
};

/** Maps each notification kind to the user's 4 granular preference categories. */
export function preferenceAllowsKind(kind: NotificationKind, prefs: NotificationPrefs): boolean {
  switch (kind) {
    case "expiring":
    case "last_call":
    case "msr_pace":
    case "stale_sync":
      return prefs.notifyExpiring;
    case "reset":
    case "monthly_recap":
    case "rotating_5pct":
    case "winback":
      return prefs.notifyResets;
    case "nudge":
    case "rank_change":
    case "group_offer":
    case "referral_invite":
      return prefs.notifyGroup;
    case "card_news":
    case "annual_fee":
      return prefs.notifyCardNews;
    case "system":
      return true;
  }
}

export type PushGateDecision =
  { allow: true } | { allow: false; reason: "pref_disabled" | "quiet_hours" | "daily_cap" };

/**
 * Pure guardrail check governing whether a push notification may be sent now.
 * - Always honors the user's category preference (unless `force` is true).
 * - Always honors quiet hours (unless `force` is true).
 * - Enforces max 1 automated push/day via `lastAutoPushOn === today` unless
 *   `bypassDailyCap` is true (e.g. real-time social triggers like nudges) or `force` is true.
 */
export function canSendPushNow(params: {
  kind: NotificationKind;
  prefs: NotificationPrefs;
  hourEt: number;
  today: string;
  lastAutoPushOn: string | null;
  bypassDailyCap?: boolean;
  force?: boolean;
}): PushGateDecision {
  if (!params.force && !preferenceAllowsKind(params.kind, params.prefs)) {
    return { allow: false, reason: "pref_disabled" };
  }
  if (
    !params.force &&
    isInQuietHours(params.hourEt, params.prefs.quietStartHour, params.prefs.quietEndHour)
  ) {
    return { allow: false, reason: "quiet_hours" };
  }
  if (!params.force && !params.bypassDailyCap && params.lastAutoPushOn === params.today) {
    return { allow: false, reason: "daily_cap" };
  }
  return { allow: true };
}

export type DailyNotificationCandidate = {
  kind: NotificationKind;
  title: string;
  body: string;
  url: string;
  dedupeKey: string;
  categoryId?: string;
  data?: Record<string, unknown>;
  meta?: Record<string, unknown>;
};

export type BatchedDailyPush = {
  primary: DailyNotificationCandidate;
  pushMessage: PushMessage;
  all: DailyNotificationCandidate[];
};

/**
 * Combines 1+ daily automated notification candidates into a single batched
 * push payload prioritized by urgency, so a user never receives more than 1
 * automated push per day while still keeping every item in-app.
 */
export function batchDailyCandidates(
  candidates: DailyNotificationCandidate[],
): BatchedDailyPush | null {
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort(
    (a, b) => (NOTIFICATION_PRIORITY[b.kind] ?? 0) - (NOTIFICATION_PRIORITY[a.kind] ?? 0),
  );
  const primary = sorted[0]!;
  const rest = sorted.slice(1);
  const body =
    rest.length === 0
      ? primary.body
      : `${primary.body} · +${rest.length} more update${rest.length === 1 ? "" : "s"} in Perks`;

  return {
    primary,
    all: sorted,
    pushMessage: {
      title: primary.title,
      body,
      url: primary.url,
      tag: rest.length === 0 ? primary.kind : "daily_batch",
      ...(primary.categoryId ? { categoryId: primary.categoryId } : {}),
      data: {
        ...(primary.data ?? {}),
        kind: primary.kind,
        batchedCount: sorted.length,
      },
    },
  };
}

/* ---- Pure Daily Cron Candidate Builder --------------------------------- */

export type DailyCronCardInput = CardRow & {
  issuer: string;
  templateKey: string | null;
  msrCents: number | null;
  msrDeadline: string | null;
  msrSpentCents: number;
  bonusText: string;
  bonusReceivedOn: string | null;
  offersCheckedAt: Date | null;
};

export type DailyCronBenefitInput = BenefitRow & {
  myValueCents: number | null;
};

export type DailyCronUserContext = {
  today: string;
  cards: DailyCronCardInput[];
  benefits: DailyCronBenefitInput[];
  usage: EngagementUsageRow[];
  offers: LastCallOfferInput[];
  hiddenMerchantKeys: Set<string>;
  certificates: LastCallCertInput[];
  retentionOffers: PnlRetentionInput[];
  rotatingActivations: Record<string, boolean>;
  newsReleases: CatalogNewsReleaseRecord[];
  lastActiveAt: Date | string | null;
  lastWinbackOn: string | null;
  lastMonthlyRecapOn: string | null;
  groupRank?: number | null;
  groupSize?: number;
  dateOfFn?: (at: Date) => string;
};

const STALE_OFFER_DAYS = 14;
const ANNUAL_FEE_ALERT_DAYS = 30;
const CARD_NEWS_FRESH_DAYS = 14;
const OFFER_EXPIRING_WINDOW_DAYS = 10;

const duePhrase = (days: number) =>
  days <= 0 ? "ends today" : days === 1 ? "ends tomorrow" : `ends in ${days}d`;

/**
 * Pure builder producing all daily engagement notification candidates for one user:
 * Day-1 resets, Last-48h rescues, 5% rotating activations, 30-day annual fee scorecards,
 * personalized card news, stale offer syncs (14+d), MSR pace/milestones,
 * Monthly Wrapped recap (1st of month), and Win-back (14+d inactive).
 */
export function buildDailyNotificationCandidates(
  ctx: DailyCronUserContext,
): DailyNotificationCandidate[] {
  const {
    today,
    cards,
    benefits,
    usage,
    offers,
    hiddenMerchantKeys,
    certificates,
    retentionOffers,
    rotatingActivations,
    newsReleases,
    lastActiveAt,
    lastWinbackOn,
    lastMonthlyRecapOn,
    groupRank = null,
    groupSize = 0,
    dateOfFn = (at: Date) => todayIn("America/New_York", at),
  } = ctx;

  const candidates: DailyNotificationCandidate[] = [];
  const openCards = cards.filter((c) => !c.closed);
  if (openCards.length === 0) return candidates;

  const statuses = buildStatuses(cards, benefits, usage, today);
  const summaries = summarizeCards(cards, benefits, usage, today);
  const summaryByCardId = new Map(summaries.map((s) => [s.card.id, s]));

  // 1. Last-48h rescues (credits, strong non-hidden offers, certificates)
  const filteredOffers = offers.filter(
    (o) => !hiddenMerchantKeys.has(merchantKey(o.merchant)) && !isWeakOffer(o.details),
  );
  const lastCall = lastCallItems(statuses, filteredOffers, certificates, cards, today);
  if (lastCall.length > 0) {
    const top = lastCall[0]!;
    const totalCents = lastCall.reduce((sum, item) => sum + item.valueCents, 0);
    const title =
      lastCall.length === 1
        ? `Last call: ${top.valueCents > 0 ? `${formatCents(top.valueCents)} ` : ""}${top.title}`
        : `Last call: ${totalCents > 0 ? `${formatCents(totalCents)} across ` : ""}${lastCall.length} items expiring`;
    const preview = lastCall
      .slice(0, 2)
      .map((item) =>
        item.valueCents > 0
          ? `${formatCents(item.valueCents)} ${item.title} (${duePhrase(item.daysLeft)})`
          : `${item.title} (${duePhrase(item.daysLeft)})`,
      )
      .join(" · ");
    const extra = lastCall.length > 2 ? ` +${lastCall.length - 2} more` : "";
    const creditQuickAction =
      top.kind === "credit" && top.benefitId && top.periodKey
        ? {
            categoryId: "credit_expiring",
            data: {
              benefitId: top.benefitId,
              periodKey: top.periodKey,
              cardId: top.cardId,
              kind: "last_call",
            },
          }
        : {};
    candidates.push({
      kind: "last_call",
      title,
      body: `${preview}${extra}`,
      url: top.url,
      dedupeKey: `last_call:${today}`,
      ...creditQuickAction,
      meta: { count: lastCall.length, totalCents },
    });
  }

  // 2. Day-1 credit resets
  const resets = dayOneResetCredits(cards, benefits, today);
  if (resets.length > 0) {
    const totalCents = resets.reduce((sum, r) => sum + r.amountCents, 0);
    const title =
      totalCents > 0
        ? `${formatCents(totalCents)} in credits just reset`
        : `${resets.length} card perk${resets.length === 1 ? "" : "s"} just reset`;
    const names = resets
      .slice(0, 3)
      .map((r) =>
        r.amountCents > 0 ? `${r.benefitName} (${formatCents(r.amountCents)})` : r.benefitName,
      )
      .join(", ");
    const extra = resets.length > 3 ? ` +${resets.length - 3} more` : "";
    candidates.push({
      kind: "reset",
      title,
      body: `${names}${extra} ready to use.`,
      url: "/dashboard",
      dedupeKey: `reset:${today}`,
      meta: { count: resets.length, totalCents },
    });
  }

  // 3. 5% rotating category activations
  const rotating = rotatingActivationAlert(cards, rotatingActivations, today);
  for (const alert of rotating) {
    candidates.push({
      kind: "rotating_5pct",
      title:
        alert.phase === "upcoming"
          ? `Activate 5% on ${alert.cardName} (${alert.quarterLabel})`
          : `Activate 5% on ${alert.cardName} now`,
      body: alert.description,
      url: "/dashboard/pick",
      dedupeKey: `rotating_5pct:${alert.activationKey}:${alert.phase}`,
      meta: { cardId: alert.cardId, activationKey: alert.activationKey },
    });
  }

  // 4. 30-day annual fee scorecards
  for (const card of openCards) {
    if (card.annualFeeCents <= 0) continue;
    const summary = summaryByCardId.get(card.id);
    if (!summary?.nextFeeOn) continue;
    const daysUntilFee = daysBetween(today, summary.nextFeeOn);
    if (daysUntilFee < 0 || daysUntilFee > ANNUAL_FEE_ALERT_DAYS) continue;

    const cardBenefits = benefits.filter((b) => b.cardId === card.id);
    const worth = cardWorth(cardBenefits, card.annualFeeCents, today);
    const scorecard = buildRenewalScorecard({
      card,
      today,
      capturedCents: summary.capturedCents,
      worthCents: worth.worthCents,
      nextFeeOn: summary.nextFeeOn,
      offers: offers.map((o) => ({
        cardId: o.cardId,
        details: o.details,
        valueCents: o.valueCents,
        status: o.status,
        expiresOn: o.expiresOn,
      })),
      certificates,
      retentionOffers: retentionOffers.filter((r) => r.cardId === card.id),
    });
    if (!scorecard) continue;
    const netLabel = `${scorecard.netCents >= 0 ? "+" : "-"}${formatCents(Math.abs(scorecard.netCents))}`;
    candidates.push({
      kind: "annual_fee",
      title: `${card.name} ${formatCents(card.annualFeeCents)} fee ${daysUntilFee === 0 ? "due today" : `in ${daysUntilFee}d`}`,
      body: `Renewal scorecard: ${scorecard.headline} (${netLabel} net value).`,
      url: `/dashboard/cards/${card.id}`,
      dedupeKey: `annual_fee:${card.id}:${summary.nextFeeOn}`,
      meta: { cardId: card.id, nextFeeOn: summary.nextFeeOn, verdict: scorecard.verdict },
    });
  }

  // 5. Personalized card news alerts
  if (newsReleases.length > 0) {
    const news = buildCatalogNews(cards, [], newsReleases);
    const freshRelease = news.releases.find((r) => {
      if (r.myCardsCount <= 0) return false;
      const age = daysBetween(r.date, today);
      return age >= 0 && age <= CARD_NEWS_FRESH_DAYS;
    });
    if (freshRelease) {
      const affected = freshRelease.items.filter((i) => i.affectsUser);
      const lead = affected[0]!;
      candidates.push({
        kind: "card_news",
        title:
          affected.length === 1
            ? `Card news: ${lead.cardName}`
            : `${affected.length} updates for your cards`,
        body: lead.headline,
        url: "/dashboard/news",
        dedupeKey: `card_news:${freshRelease.id}`,
        meta: { releaseId: freshRelease.id, affectedCount: affected.length },
      });
    }
  }

  // 6. MSR pace & milestones
  for (const card of openCards) {
    const msr = msrStatus(card, today);
    if (!msr) continue;
    if (msr.state === "met") {
      candidates.push({
        kind: "msr_pace",
        title: `Bonus spend met on ${card.name}!`,
        body: `You hit ${formatCents(msr.requiredCents)} — mark ${card.bonusText || "your sign-up bonus"} received once it posts.`,
        url: `/dashboard/cards/${card.id}`,
        dedupeKey: `msr_pace:${card.id}:met`,
        meta: { cardId: card.id, state: "met" },
      });
    } else if (msr.state === "active" && msr.daysLeft !== null && msr.daysLeft <= 30) {
      const bucket = msr.daysLeft <= 7 ? "7d" : msr.daysLeft <= 14 ? "14d" : "30d";
      candidates.push({
        kind: "msr_pace",
        title: `${formatCents(msr.leftCents)} left on ${card.name} bonus`,
        body: `${msr.daysLeft === 0 ? "Deadline today" : `${msr.daysLeft}d left`}${msr.perDayCents ? ` (~${formatCents(msr.perDayCents)}/day)` : ""}${card.bonusText ? ` for ${card.bonusText}` : ""}.`,
        url: `/dashboard/cards/${card.id}`,
        dedupeKey: `msr_pace:${card.id}:pace:${bucket}`,
        meta: { cardId: card.id, daysLeft: msr.daysLeft, leftCents: msr.leftCents },
      });
    }
  }

  // 7. Monthly Wrapped recap on the 1st (or days 1–3 if not yet sent this month)
  const dayOfMonth = Number(today.slice(8, 10));
  const currentMonthPrefix = today.slice(0, 7);
  if (
    dayOfMonth >= 1 &&
    dayOfMonth <= 3 &&
    (!lastMonthlyRecapOn || !lastMonthlyRecapOn.startsWith(currentMonthPrefix))
  ) {
    const recap = buildMonthlyRecap({
      cards,
      benefits,
      usage,
      today,
      groupRank,
      groupSize,
    });
    if (recap) {
      const parts = [
        `Captured ${formatCents(recap.capturedCents)} (${recap.capturePct}%)`,
        recap.topCardName ? `Top card: ${recap.topCardName}` : "",
        recap.groupRank ? `#${recap.groupRank} of ${recap.groupSize} in group` : "",
      ].filter(Boolean);
      candidates.push({
        kind: "monthly_recap",
        title: `Your ${recap.monthLabel} Perks Wrapped`,
        body: `${parts.join(" · ")}.`,
        url: "/dashboard",
        dedupeKey: `monthly_recap:${recap.monthKey}`,
        meta: { monthKey: recap.monthKey, capturedCents: recap.capturedCents },
      });
    }
  }

  // 8. Stale offers sync (14+ days since checking Amex/Chase/Capital One offers)
  const offerEligibleCards = openCards.filter(
    (c) => /american express|chase|capital one/i.test(c.issuer) || c.offersCheckedAt !== null,
  );
  const staleOfferCards = offerEligibleCards.filter((c) => {
    if (!c.offersCheckedAt) return true;
    const checkedOn = dateOfFn(c.offersCheckedAt);
    return daysBetween(checkedOn, today) >= STALE_OFFER_DAYS;
  });
  if (staleOfferCards.length > 0) {
    const half = dayOfMonth <= 15 ? "H1" : "H2";
    candidates.push({
      kind: "stale_sync",
      title: "Time to sync your card offers",
      body: `${staleOfferCards.length} card${staleOfferCards.length === 1 ? "" : "s"} haven't been checked in 14+ days — fresh offers may be waiting.`,
      url: "/dashboard/offers",
      dedupeKey: `stale_sync:${currentMonthPrefix}-${half}`,
      meta: { staleCount: staleOfferCards.length },
    });
  }

  // 9. Win-back re-engagement (14+ days inactive with actionable value)
  const unusedCreditsCount = actionable(statuses).length;
  const expiringOffersCount = filteredOffers.filter(
    (o) =>
      (o.status === "available" || o.status === "added") &&
      o.expiresOn !== null &&
      o.expiresOn >= today &&
      daysBetween(today, o.expiresOn) <= OFFER_EXPIRING_WINDOW_DAYS,
  ).length;
  const winbackCooldownOk =
    !lastWinbackOn || daysBetween(lastWinbackOn, today) >= WINBACK_INACTIVE_DAYS;
  if (
    winbackCooldownOk &&
    isWinbackEligible(lastActiveAt, today, unusedCreditsCount, expiringOffersCount)
  ) {
    const pieces = [
      unusedCreditsCount > 0
        ? `${unusedCreditsCount} unused credit${unusedCreditsCount === 1 ? "" : "s"}`
        : "",
      expiringOffersCount > 0
        ? `${expiringOffersCount} expiring offer${expiringOffersCount === 1 ? "" : "s"}`
        : "",
    ].filter(Boolean);
    candidates.push({
      kind: "winback",
      title: "Quick 1-minute Perks catch-up",
      body: `You have ${pieces.join(" and ")} waiting to be claimed.`,
      url: "/dashboard/catch-up",
      dedupeKey: `winback:${currentMonthPrefix}`,
      meta: { unusedCreditsCount, expiringOffersCount },
    });
  }

  return candidates;
}

/* ---- Pure Leaderboard Overtake Detector -------------------------------- */

export type RankedUserEntry = {
  userId: string;
  capturedCents: number;
};

export type OvertakeEvent = {
  targetUserId: string;
  scope: "overall" | "card";
  cardTemplateKey: string | null;
  cardName: string | null;
  actorNewRank: number;
  actorCapturedCents: number;
};

/**
 * Pure detector returning friends strictly overtaken by `actorUserId` between
 * `before` and `after` ordered standings (index 0 = 1st place).
 */
export function detectLeaderboardOvertakes(params: {
  actorUserId: string;
  before: RankedUserEntry[];
  after: RankedUserEntry[];
  scope: "overall" | "card";
  cardTemplateKey?: string | null;
  cardName?: string | null;
}): OvertakeEvent[] {
  const { actorUserId, before, after, scope, cardTemplateKey = null, cardName = null } = params;
  const beforeIdx = new Map(before.map((r, i) => [r.userId, i]));
  const afterIdx = new Map(after.map((r, i) => [r.userId, i]));
  const beforeActor = before.find((r) => r.userId === actorUserId);
  const afterActor = after.find((r) => r.userId === actorUserId);

  if (!afterActor) return [];
  if (beforeActor && afterActor.capturedCents <= beforeActor.capturedCents) return [];

  const actorBeforeRank = beforeIdx.get(actorUserId) ?? Number.POSITIVE_INFINITY;
  const actorAfterRank = afterIdx.get(actorUserId)!;
  if (actorAfterRank >= actorBeforeRank) return [];

  const events: OvertakeEvent[] = [];
  for (const row of after) {
    if (row.userId === actorUserId) continue;
    const friendBefore = beforeIdx.get(row.userId);
    const friendAfter = afterIdx.get(row.userId);
    if (friendBefore === undefined || friendAfter === undefined) continue;
    // Friend was previously strictly ahead of actor, and is now strictly behind actor.
    if (friendBefore < actorBeforeRank && friendAfter > actorAfterRank) {
      events.push({
        targetUserId: row.userId,
        scope,
        cardTemplateKey,
        cardName,
        actorNewRank: actorAfterRank + 1,
        actorCapturedCents: afterActor.capturedCents,
      });
    }
  }
  return events;
}

/* ---- Database + Push Orchestration ------------------------------------- */

export type CreateNotificationInput = {
  userId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  url?: string;
  actorUserId?: string | null;
  dedupeKey?: string | null;
  meta?: Record<string, unknown>;
  /** Push delivery options */
  sendPushNotification?: boolean;
  bypassDailyCap?: boolean;
  force?: boolean;
  today?: string;
  hourEt?: number;
  categoryId?: string;
  pushData?: Record<string, unknown>;
  /** When false, persists in-app even if category pref is off (e.g. nudge audit) while still gating push. */
  skipPersistIfPrefDisabled?: boolean;
};

export type CreateNotificationResult = {
  created: boolean;
  deduped: boolean;
  pushed: number;
  id: string | null;
};

/**
 * Persists a deduped `perksNotification` row and optionally dispatches Web + Expo push
 * while respecting category preferences, quiet hours, and daily automated push caps.
 */
export async function createAndDispatchNotification(
  input: CreateNotificationInput,
): Promise<CreateNotificationResult> {
  const settings = await getSettings(input.userId);
  const prefs = extractNotificationPrefs(settings);
  const nowDate = input.today ?? todayIn(process.env.PERKS_TIMEZONE || "America/New_York");
  const hourEt = input.hourEt ?? currentHourIn(process.env.PERKS_TIMEZONE || "America/New_York");

  if (
    input.skipPersistIfPrefDisabled !== false &&
    !input.force &&
    !preferenceAllowsKind(input.kind, prefs)
  ) {
    return { created: false, deduped: false, pushed: 0, id: null };
  }

  const id = crypto.randomUUID();
  const inserted = await db
    .insert(perksNotification)
    .values({
      id,
      userId: input.userId,
      kind: input.kind,
      title: input.title.slice(0, 160),
      body: input.body.slice(0, 360),
      url: input.url ?? "/dashboard",
      actorUserId: input.actorUserId ?? null,
      dedupeKey: input.dedupeKey ?? null,
      metaJson: JSON.stringify(input.meta ?? {}),
    })
    .onConflictDoNothing({
      target: [perksNotification.userId, perksNotification.dedupeKey],
    })
    .returning({ id: perksNotification.id });

  if (inserted.length === 0) {
    return { created: false, deduped: true, pushed: 0, id: null };
  }

  let pushed = 0;
  if (input.sendPushNotification !== false) {
    const gate = canSendPushNow({
      kind: input.kind,
      prefs,
      hourEt,
      today: nowDate,
      lastAutoPushOn: settings.lastAutoPushOn,
      bypassDailyCap: input.bypassDailyCap,
      force: input.force,
    });
    if (gate.allow) {
      pushed = await sendPush(input.userId, {
        title: input.title,
        body: input.body,
        url: input.url ?? "/dashboard",
        tag: input.kind,
        categoryId: input.categoryId,
        data: { ...(input.pushData ?? {}), kind: input.kind, notificationId: id },
      }).catch((err) => {
        console.error("[notifications] push failed for", input.userId, err);
        return 0;
      });
      if (!input.bypassDailyCap && pushed > 0) {
        await db
          .insert(perksSettings)
          .values({ userId: input.userId, lastAutoPushOn: nowDate })
          .onConflictDoUpdate({
            target: perksSettings.userId,
            set: { lastAutoPushOn: nowDate },
          })
          .catch(() => {});
      }
    }
  }

  return { created: true, deduped: false, pushed, id };
}

/* ---- Social Event Triggers (all fire-and-forget safe) ------------------ */

export type NudgeResult = {
  ok: boolean;
  alreadyNudged?: boolean;
  pushed?: number;
  message?: string;
  error?: string;
};

/**
 * Friend nudge: rate-limited 1/day per `(senderId, targetUserId)` using
 * `dedupeKey = "nudge:<senderId>:<today>"`. Creates an in-app notification
 * and sends push immediately (bypassing the daily auto-push cap, still honoring
 * the recipient's `notifyGroup` toggle and quiet hours).
 */
export async function sendFriendNudge(params: {
  sender: { id: string; name: string };
  targetUserId: string;
  today: string;
  benefitName?: string | null;
  cardName?: string | null;
  remainingCents?: number | null;
}): Promise<NudgeResult> {
  const { sender, targetUserId, today, benefitName, cardName, remainingCents } = params;
  if (!targetUserId || targetUserId === sender.id) {
    return { ok: false, error: "Pick a friend to nudge." };
  }

  const [target] = await db
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(eq(user.id, targetUserId))
    .limit(1);
  if (!target) {
    return { ok: false, error: "Friend not found." };
  }

  const senderFirst = firstName(sender.name);
  const targetFirst = firstName(target.name);
  const cleanBenefit = benefitName?.trim().slice(0, 80) || null;
  const cleanCard = cardName?.trim().slice(0, 80) || null;
  const hasCents = typeof remainingCents === "number" && remainingCents > 0;

  const title = `${senderFirst} nudged you!`;
  const body = cleanBenefit
    ? `Don't forget your ${hasCents ? `${formatCents(remainingCents)} ` : ""}${cleanBenefit}${cleanCard ? ` on ${cleanCard}` : ""} before it expires.`
    : "Check your open card credits before the month wraps up!";

  const res = await createAndDispatchNotification({
    userId: target.id,
    kind: "nudge",
    title,
    body,
    url: "/dashboard",
    actorUserId: sender.id,
    dedupeKey: `nudge:${sender.id}:${today}`,
    meta: {
      benefitName: cleanBenefit,
      cardName: cleanCard,
      remainingCents: remainingCents ?? null,
    },
    sendPushNotification: true,
    bypassDailyCap: true,
    skipPersistIfPrefDisabled: false,
    today,
  });

  if (res.deduped) {
    return {
      ok: true,
      alreadyNudged: true,
      pushed: 0,
      message: `You already nudged ${targetFirst} today.`,
    };
  }

  return {
    ok: true,
    alreadyNudged: false,
    pushed: res.pushed,
    message: `Nudged ${targetFirst}!`,
  };
}

/**
 * Leaderboard overtake trigger after `usage.markUsed` / `usage.logAmount`.
 * Fire-and-forget safe: never throws.
 */
export async function notifyLeaderboardOvertakesAfterUsage(params: {
  actor: { id: string; name: string };
  benefitId: string;
  cardId: string;
  periodKey: string;
  previousUsedCents: number | null;
  newUsedCents: number;
  today: string;
}): Promise<void> {
  try {
    const { actor, benefitId, cardId, periodKey, previousUsedCents, newUsedCents, today } = params;
    if (newUsedCents <= (previousUsedCents ?? 0)) return;

    const [{ cards, benefits, usage, hidden }, people] = await Promise.all([
      loadGroupCards(),
      db.select({ id: user.id, name: user.name }).from(user),
    ]);
    if (hidden.has(actor.id)) return;

    const beforeUsage =
      previousUsedCents === null
        ? usage.filter((u) => !(u.benefitId === benefitId && u.periodKey === periodKey))
        : usage.map((u) =>
            u.benefitId === benefitId && u.periodKey === periodKey
              ? { ...u, usedCents: previousUsedCents }
              : u,
          );

    const beforeSummaries = summarizeCards(cards, benefits, beforeUsage, today);
    const afterSummaries = summarizeCards(cards, benefits, usage, today);

    const beforeOverall = groupStandings(beforeSummaries, people, hidden, actor.id).leaderboard;
    const afterOverall = groupStandings(afterSummaries, people, hidden, actor.id).leaderboard;

    const overtakes: OvertakeEvent[] = [
      ...detectLeaderboardOvertakes({
        actorUserId: actor.id,
        before: beforeOverall,
        after: afterOverall,
        scope: "overall",
      }),
    ];

    const actorCard = cards.find((c) => c.id === cardId);
    if (actorCard?.templateKey) {
      const rankTemplate = (sums: typeof afterSummaries) =>
        sums
          .filter(
            (s) =>
              s.card.templateKey === actorCard.templateKey &&
              (s.card.userId === actor.id || !hidden.has(s.card.userId)),
          )
          .map((s) => ({
            userId: s.card.userId,
            capturedCents: s.capturedCents,
            share: s.availableCents ? s.capturedCents / s.availableCents : 0,
          }))
          .sort((a, b) => b.capturedCents - a.capturedCents || b.share - a.share);

      const beforeCard = rankTemplate(beforeSummaries);
      const afterCard = rankTemplate(afterSummaries);
      if (afterCard.length >= 2) {
        overtakes.push(
          ...detectLeaderboardOvertakes({
            actorUserId: actor.id,
            before: beforeCard,
            after: afterCard,
            scope: "card",
            cardTemplateKey: actorCard.templateKey,
            cardName: actorCard.name,
          }),
        );
      }
    }

    if (overtakes.length === 0) return;

    const actorFirst = firstName(actor.name);
    // Avoid sending both overall + card alerts to the same friend in the same instant: prefer card-specific or overall cleanly.
    const notifiedTargets = new Set<string>();
    for (const ev of overtakes) {
      if (notifiedTargets.has(ev.targetUserId)) continue;
      notifiedTargets.add(ev.targetUserId);

      const scopeKey = ev.scope === "card" ? (ev.cardTemplateKey ?? "card") : "overall";
      const title =
        ev.scope === "card" && ev.cardName
          ? `${actorFirst} passed you on ${ev.cardName}`
          : `${actorFirst} moved ahead on the leaderboard`;
      const body =
        ev.scope === "card" && ev.cardName
          ? `${actorFirst} is now ${ordinal(ev.actorNewRank)} on ${ev.cardName} (${formatCents(ev.actorCapturedCents)} captured).`
          : `${actorFirst} climbed to ${ordinal(ev.actorNewRank)} overall (${formatCents(ev.actorCapturedCents)} captured).`;

      await createAndDispatchNotification({
        userId: ev.targetUserId,
        kind: "rank_change",
        title,
        body,
        url: "/dashboard/people",
        actorUserId: actor.id,
        dedupeKey: `rank_change:${scopeKey}:${actor.id}:${today}`,
        meta: {
          scope: ev.scope,
          cardTemplateKey: ev.cardTemplateKey,
          actorNewRank: ev.actorNewRank,
        },
        sendPushNotification: true,
        bypassDailyCap: true,
        today,
      });
    }
  } catch (err) {
    console.error("[notifications] leaderboard overtake trigger failed", err);
  }
}

/**
 * "Offer spotted in the group" trigger after `offers.paste` / `offers.syncStructured`.
 * For any newly added strong offer on a card with `templateKey`, notifies other group
 * members who hold that same `templateKey` (and don't already have or hide that merchant).
 * Fire-and-forget safe: never throws.
 */
export async function notifyGroupOfSpottedOffers(params: {
  actor: { id: string; name: string };
  card: Pick<PerksCard, "id" | "name" | "templateKey"> | null;
  newlyAddedOffers: {
    merchant: string;
    details: string;
    valueCents: number | null;
    status: string;
  }[];
  today: string;
}): Promise<void> {
  try {
    const { actor, card, newlyAddedOffers, today } = params;
    if (!card?.templateKey || newlyAddedOffers.length === 0) return;

    const strong = newlyAddedOffers
      .filter((o) => o.status !== "hidden" && !isWeakOffer(o.details))
      .sort((a, b) => (b.valueCents ?? 0) - (a.valueCents ?? 0));
    if (strong.length === 0) return;

    const peerCards = await db
      .select({ userId: perksCard.userId })
      .from(perksCard)
      .where(and(eq(perksCard.templateKey, card.templateKey), eq(perksCard.closed, false)));
    const peerUserIds = [...new Set(peerCards.map((c) => c.userId))].filter(
      (id) => id !== actor.id,
    );
    if (peerUserIds.length === 0) return;

    const [peerOffers, peerHidden] = await Promise.all([
      db
        .select({ userId: perksOffer.userId, merchant: perksOffer.merchant })
        .from(perksOffer)
        .where(inArray(perksOffer.userId, peerUserIds)),
      db
        .select({
          userId: perksHiddenMerchant.userId,
          merchantKey: perksHiddenMerchant.merchantKey,
        })
        .from(perksHiddenMerchant)
        .where(inArray(perksHiddenMerchant.userId, peerUserIds)),
    ]);

    const offersByPeer = new Map<string, Set<string>>();
    for (const o of peerOffers) {
      const set = offersByPeer.get(o.userId) ?? new Set<string>();
      set.add(merchantKey(o.merchant));
      offersByPeer.set(o.userId, set);
    }
    const hiddenByPeer = new Map<string, Set<string>>();
    for (const h of peerHidden) {
      const set = hiddenByPeer.get(h.userId) ?? new Set<string>();
      set.add(h.merchantKey);
      hiddenByPeer.set(h.userId, set);
    }

    const actorFirst = firstName(actor.name);
    const monthKey = today.slice(0, 7);

    await Promise.allSettled(
      peerUserIds.map(async (peerId) => {
        const peerHave = offersByPeer.get(peerId) ?? new Set<string>();
        const peerHid = hiddenByPeer.get(peerId) ?? new Set<string>();
        const relevant = strong.filter((o) => {
          const mk = merchantKey(o.merchant);
          return mk && !peerHave.has(mk) && !peerHid.has(mk);
        });
        if (relevant.length === 0) return;

        const lead = relevant[0]!;
        const restCount = relevant.length - 1;
        const title = `${actorFirst} spotted ${lead.merchant} on ${card.name}`;
        const body =
          restCount > 0
            ? `${lead.details || "Strong offer"} (+${restCount} more new offer${restCount === 1 ? "" : "s"}). Check if it's on your card!`
            : `${lead.details || "Strong offer spotted in the group"}. Check if it's on your ${card.name}!`;

        await createAndDispatchNotification({
          userId: peerId,
          kind: "group_offer",
          title,
          body,
          url: "/dashboard/people",
          actorUserId: actor.id,
          dedupeKey: `group_offer:${card.templateKey}:${merchantKey(lead.merchant)}:${monthKey}`,
          meta: {
            templateKey: card.templateKey,
            merchant: lead.merchant,
            extraCount: restCount,
          },
          sendPushNotification: true,
          bypassDailyCap: true,
          today,
        });
      }),
    );
  } catch (err) {
    console.error("[notifications] group offer trigger failed", err);
  }
}

/**
 * Referral shared trigger: notifies group members who do NOT already hold `templateKey`
 * (or all other members if `templateKey` is null). Fire-and-forget safe.
 */
export async function notifyGroupOfReferral(params: {
  actor: { id: string; name: string };
  templateKey: string | null;
  cardName: string;
  reward?: string;
  today: string;
}): Promise<number> {
  try {
    const { actor, templateKey, cardName, reward, today } = params;
    const others = await otherUserIds(actor.id);
    if (others.length === 0) return 0;

    let recipients = others;
    if (templateKey) {
      const holders = await db
        .select({ userId: perksCard.userId })
        .from(perksCard)
        .where(and(eq(perksCard.templateKey, templateKey), eq(perksCard.closed, false)));
      const holderSet = new Set(holders.map((h) => h.userId));
      recipients = others.filter((id) => !holderSet.has(id));
    }
    if (recipients.length === 0) return 0;

    const actorFirst = firstName(actor.name);
    const keyPart = (templateKey ?? cardName.toLowerCase().replace(/[^a-z0-9]+/g, "-")).slice(
      0,
      60,
    );
    const body = reward
      ? `Applying for ${cardName}? Use ${actorFirst}'s link (${reward}) so the bonus stays in the group.`
      : `Applying for ${cardName}? Use ${actorFirst}'s link so the bonus stays in the group.`;

    const results = await Promise.allSettled(
      recipients.map((recipientId) =>
        createAndDispatchNotification({
          userId: recipientId,
          kind: "referral_invite",
          title: `${actorFirst} shared a ${cardName} referral link`,
          body,
          url: "/dashboard/bonuses#referrals",
          actorUserId: actor.id,
          dedupeKey: `referral:${actor.id}:${keyPart}:${today}`,
          meta: { templateKey, cardName },
          sendPushNotification: true,
          bypassDailyCap: true,
          today,
        }),
      ),
    );
    return results.filter((r) => r.status === "fulfilled" && r.value.created).length;
  } catch (err) {
    console.error("[notifications] referral trigger failed", err);
    return 0;
  }
}

/**
 * Invite accepted trigger: notifies the inviter when their friend signs up.
 * Fire-and-forget safe.
 */
export async function notifyInviterOfAcceptance(params: {
  inviterUserId: string;
  inviteeUserId: string;
  inviteeName: string;
  today?: string;
}): Promise<void> {
  try {
    const { inviterUserId, inviteeUserId, inviteeName, today } = params;
    if (!inviterUserId || inviterUserId === inviteeUserId) return;
    const friendFirst = firstName(inviteeName);
    await createAndDispatchNotification({
      userId: inviterUserId,
      kind: "referral_invite",
      title: `${friendFirst} joined Perks!`,
      body: "Your friend accepted your invite and is now in the group.",
      url: "/dashboard/people",
      actorUserId: inviteeUserId,
      dedupeKey: `invite_accepted:${inviteeUserId}`,
      meta: { inviteeUserId },
      sendPushNotification: true,
      bypassDailyCap: true,
      today,
    });
  } catch (err) {
    console.error("[notifications] invite acceptance trigger failed", err);
  }
}

/* ---- Daily Engagement Cron Orchestrator -------------------------------- */

export type DailyCronResult = {
  today: string;
  digestDay: boolean;
  usersProcessed: number;
  notificationsCreated: number;
  pushesSent: number;
  digestsSent: number;
};

/**
 * Daily engagement & notification dispatcher called by `/api/cron/digest`:
 * 1. Evaluates all 9 engagement triggers per user with cards.
 * 2. Persists deduped in-app `perksNotification` items respecting category prefs.
 * 3. Batches newly created alerts into at most 1 automated push/day per user
 *    (respecting quiet hours and `lastAutoPushOn` unless `force` is true).
 * 4. Sends the Monday / 25th email digest (or when `force` is true) without
 *    double-pushing if an automated push was already delivered today.
 */
export async function runDailyEngagementCron(params: {
  today: string;
  force?: boolean;
  hourEt?: number;
}): Promise<DailyCronResult> {
  const { today, force = false } = params;
  const hourEt = params.hourEt ?? currentHourIn(process.env.PERKS_TIMEZONE || "America/New_York");
  const digestDay = isDigestDay(today);

  const [owners, allSettings, allUsers, groupCards, newsReleases] = await Promise.all([
    db
      .selectDistinct({
        id: user.id,
        email: user.email,
        name: user.name,
        lastActiveAt: user.lastActiveAt,
      })
      .from(user)
      .innerJoin(perksCard, eq(perksCard.userId, user.id)),
    db.select().from(perksSettings),
    db.select({ id: user.id, name: user.name }).from(user),
    loadGroupCards(),
    loadCatalogNewsReleases(),
  ]);

  const settingsByUser = new Map<string, PerksSettings>(allSettings.map((s) => [s.userId, s]));
  const groupSummaries = summarizeCards(
    groupCards.cards,
    groupCards.benefits,
    groupCards.usage,
    today,
  );

  let notificationsCreated = 0;
  let pushesSent = 0;
  let digestsSent = 0;

  for (const owner of owners) {
    try {
      const s = settingsByUser.get(owner.id);
      const prefs: NotificationPrefs = s ? extractNotificationPrefs(s) : DEFAULT_NOTIFICATION_PREFS;
      const [{ cards, benefits, usage }, offers, hidden, certificates, retentionOffers] =
        await Promise.all([
          loadPortfolio(owner.id),
          listOffers(owner.id),
          listHiddenMerchants(owner.id),
          listCertificates(owner.id),
          listRetentionOffers(owner.id),
        ]);

      const { leaderboard } = groupStandings(groupSummaries, allUsers, groupCards.hidden, owner.id);
      const rankIdx = leaderboard.findIndex((r) => r.userId === owner.id);
      const groupRank = rankIdx >= 0 ? rankIdx + 1 : null;
      const groupSize = leaderboard.length;

      const rawCandidates = buildDailyNotificationCandidates({
        today,
        cards,
        benefits,
        usage,
        offers,
        hiddenMerchantKeys: new Set(hidden.map((h) => h.merchantKey)),
        certificates,
        retentionOffers,
        rotatingActivations: parseJsonRecord<boolean>(s?.rotatingActivationsJson),
        newsReleases,
        lastActiveAt: owner.lastActiveAt,
        lastWinbackOn: s?.lastWinbackOn ?? null,
        lastMonthlyRecapOn: s?.lastMonthlyRecapOn ?? null,
        groupRank,
        groupSize,
        dateOfFn: dateOf,
      });

      const eligible = rawCandidates.filter((c) => force || preferenceAllowsKind(c.kind, prefs));
      const newlyCreated: DailyNotificationCandidate[] = [];

      for (const candidate of eligible) {
        const res = await createAndDispatchNotification({
          userId: owner.id,
          kind: candidate.kind,
          title: candidate.title,
          body: candidate.body,
          url: candidate.url,
          dedupeKey: force ? null : candidate.dedupeKey,
          meta: candidate.meta,
          // Push is sent once as a batched message below to guarantee max 1 auto push/day.
          sendPushNotification: false,
          force,
          today,
          hourEt,
        });
        if (res.created) {
          notificationsCreated++;
          newlyCreated.push(candidate);
        }
      }

      // Track win-back and monthly recap timestamps when created.
      const settingsUpdate: Partial<PerksSettings> = {};
      if (newlyCreated.some((c) => c.kind === "winback")) {
        settingsUpdate.lastWinbackOn = today;
      }
      if (newlyCreated.some((c) => c.kind === "monthly_recap")) {
        settingsUpdate.lastMonthlyRecapOn = today;
      }

      // Send at most 1 batched automated push per day for this user.
      let autoPushDelivered = false;
      const batched = batchDailyCandidates(newlyCreated);
      if (batched) {
        const gate = canSendPushNow({
          kind: batched.primary.kind,
          prefs,
          hourEt,
          today,
          lastAutoPushOn: s?.lastAutoPushOn ?? null,
          bypassDailyCap: false,
          force,
        });
        if (gate.allow) {
          const delivered = await sendPush(owner.id, batched.pushMessage).catch((err) => {
            console.error("[cron] push failed for", owner.id, err);
            return 0;
          });
          if (delivered > 0) {
            pushesSent++;
            autoPushDelivered = true;
            settingsUpdate.lastAutoPushOn = today;
          }
        }
      }

      // Monday + 25th email digest (or ?force=1), without violating the 1-auto-push/day cap.
      const shouldSendDigest =
        (force || digestDay) && (!s || (s.digestEnabled && (force || s.lastDigestOn !== today)));
      if (shouldSendDigest) {
        const alreadyPushedToday = autoPushDelivered || (!force && s?.lastAutoPushOn === today);
        const canDigestPush =
          !alreadyPushedToday &&
          canSendPushNow({
            kind: "expiring",
            prefs,
            hourEt,
            today,
            lastAutoPushOn: s?.lastAutoPushOn ?? null,
            bypassDailyCap: false,
            force,
          }).allow;
        const digestRes = await sendDigest(owner, today, { skipPush: !canDigestPush }).catch(
          (err) => {
            console.error("[cron] digest failed for", owner.id, err);
            return false;
          },
        );
        if (digestRes) {
          digestsSent++;
          settingsUpdate.lastDigestOn = today;
          if (canDigestPush) {
            settingsUpdate.lastAutoPushOn = today;
          }
        }
      }

      if (Object.keys(settingsUpdate).length > 0) {
        await db
          .insert(perksSettings)
          .values({ userId: owner.id, ...settingsUpdate })
          .onConflictDoUpdate({
            target: perksSettings.userId,
            set: settingsUpdate,
          });
      }
    } catch (err) {
      console.error("[cron] daily engagement failed for", owner.id, err);
    }
  }

  return {
    today,
    digestDay,
    usersProcessed: owners.length,
    notificationsCreated,
    pushesSent,
    digestsSent,
  };
}
