import type { Metadata } from "next";
import { CardsNav } from "@/components/dashboard-nav";
import { SmartCardPicker } from "@/components/smart-card-picker";
import { CATALOG } from "@/lib/catalog";
import {
  EARN,
  normalizeSpendProfile,
  type ActiveBonusInput,
  type LiveOfferInput,
  type UnusedCreditInput,
} from "@/lib/earn";
import { msrStatus } from "@/lib/msr";
import { offerReturn } from "@/lib/offer-value";
import {
  getSettings,
  listOffers,
  listPoints,
  loadPortfolio,
  parseJsonRecord,
  today as getToday,
} from "@/lib/perks";
import { defaultCentsPerPoint, effectiveCentsPerPointX100 } from "@/lib/points";
import { requireSession } from "@/lib/session";
import { actionable, buildStatuses } from "@/lib/summary";
import { saveSpendProfileAction, toggleRotatingAction } from "../actions";

export const metadata: Metadata = { title: "Which card?" };

export default async function PickPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { user } = await requireSession();
  const { q = "" } = await searchParams;
  const query = q.trim().slice(0, 80);
  const today = getToday();

  const [{ cards, benefits, usage }, points, offers, settings] = await Promise.all([
    loadPortfolio(user.id),
    listPoints(user.id),
    listOffers(user.id),
    getSettings(user.id),
  ]);
  const initialSpendProfile = normalizeSpendProfile(
    parseJsonRecord<number>(settings.spendProfileJson),
  );
  const initialRotatingActivations = parseJsonRecord<boolean>(settings.rotatingActivationsJson);
  const catalogCandidates = CATALOG.map((c) => ({
    key: c.key,
    name: c.name,
    issuer: c.issuer,
    annualFeeCents: Math.round(c.annualFee * 100),
  }));

  const pointValues: Record<string, number> = {};
  for (const earn of Object.values(EARN)) {
    pointValues[earn.currency] = defaultCentsPerPoint(earn.currency);
  }
  for (const p of points) {
    pointValues[p.program] = effectiveCentsPerPointX100(p) / 100;
  }

  const statuses = buildStatuses(cards, benefits, usage, today);
  const unusedCredits: UnusedCreditInput[] = actionable(statuses).map((s) => ({
    benefitId: s.benefit.id,
    benefitName: s.benefit.name,
    benefitNotes: s.benefit.notes,
    cardId: s.card.id,
    cardName: s.card.name,
    remainingCents: s.remainingCents,
    daysLeft: s.daysLeft,
    deadline: s.deadline,
  }));

  const liveOffers: LiveOfferInput[] = offers
    .filter(
      (o) =>
        (o.status === "available" || o.status === "added") && !(o.expiresOn && o.expiresOn < today),
    )
    .map((o) => {
      const parsed = offerReturn(o.details);
      return {
        id: o.id,
        cardId: o.cardId,
        merchant: o.merchant,
        details: o.details,
        status: o.status,
        expiresOn: o.expiresOn,
        rate: parsed?.rate ?? null,
        maxCents: parsed?.maxCents ?? null,
      };
    });

  const open = cards.filter((c) => !c.closed);
  const activeBonuses: ActiveBonusInput[] = open
    .map((card) => ({ card, msr: msrStatus(card, today) }))
    .filter(
      (b): b is { card: (typeof open)[number]; msr: NonNullable<ReturnType<typeof msrStatus>> } =>
        b.msr?.state === "active",
    )
    .sort((a, b) => (a.msr.daysLeft ?? 9999) - (b.msr.daysLeft ?? 9999))
    .map((b) => ({
      cardId: b.card.id,
      cardName: b.card.name,
      leftCents: b.msr.leftCents,
      targetCents: b.msr.requiredCents,
      spentCents: b.msr.spentCents,
      daysLeft: b.msr.daysLeft,
      bonusText: b.card.bonusText,
    }));

  const unknownCardNames = open.filter((c) => !c.templateKey).map((c) => c.name);

  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-4">
        <CardsNav />
        <div>
          <h1 className="text-2xl font-bold">Which card should I use?</h1>
          <p className="text-muted-foreground">
            Your everyday cheat sheet plus live unused credits, saved offers, and sign-up bonuses.
          </p>
        </div>
      </div>

      <SmartCardPicker
        initialQuery={query}
        today={today}
        cards={open.map((c) => ({
          id: c.id,
          name: c.name,
          templateKey: c.templateKey,
          issuer: c.issuer,
          closed: c.closed,
        }))}
        pointValues={pointValues}
        credits={unusedCredits}
        offers={liveOffers}
        activeBonuses={activeBonuses}
        unknownCardNames={unknownCardNames}
        initialSpendProfile={initialSpendProfile}
        initialRotatingActivations={initialRotatingActivations}
        catalogCandidates={catalogCandidates}
        onSaveSpendProfile={saveSpendProfileAction}
        onToggleRotating={toggleRotatingAction}
      />
    </div>
  );
}
