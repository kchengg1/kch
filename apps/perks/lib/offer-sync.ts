import "server-only";
import { and, db, eq, inArray, perksCard, perksOffer, type PerksCard } from "@kch/db";
import { merchantKey } from "./offer-groups";
import { offerKey, rewardCents, type ParsedOffer } from "./offer-parse";
import { listHiddenMerchants, listOffers } from "./perks";
import { parseSheetDate } from "./sheet-import";

export type PersistOffersResult = {
  savedCount: number;
  shownCount: number;
  upgradedCount: number;
  skippedCount: number;
  hiddenCount: number;
  message: string;
};

/**
 * Persists a batch of parsed or structured offers for a user/card.
 * - Skips duplicates already saved on that card.
 * - Upgrades existing "available" offers to "added" when a fresh sync reports them enrolled.
 * - Stores hidden-merchant offers with status "hidden" so the People tab stays complete.
 * - Updates `perksCard.offersCheckedAt` whenever a card is attached.
 */
export async function persistOffersForUser({
  userId,
  card,
  offers,
}: {
  userId: string;
  card: PerksCard | null;
  offers: ParsedOffer[];
}): Promise<PersistOffersResult> {
  const [existing, hidden] = await Promise.all([listOffers(userId), listHiddenMerchants(userId)]);
  const hiddenKeys = new Set(hidden.map((h) => h.merchantKey));
  const cardId = card?.id ?? null;
  const existingByKey = new Map(
    existing.filter((o) => o.cardId === cardId).map((o) => [offerKey(o), o]),
  );

  let hiddenCount = 0;
  const upgradeIds = new Set<string>();
  const rows: {
    id: string;
    userId: string;
    cardId: string | null;
    merchant: string;
    details: string;
    valueCents: number | null;
    expiresOn: string | null;
    status: string;
  }[] = [];

  for (const o of offers.slice(0, 300)) {
    const merchant = String(o.merchant ?? "")
      .trim()
      .slice(0, 120);
    const details = String(o.details ?? "")
      .trim()
      .slice(0, 300);
    const expiresOn = o.expiresOn ? parseSheetDate(String(o.expiresOn)) : null;
    if (!merchant) continue;
    const key = offerKey({ merchant, details, expiresOn });
    const prior = existingByKey.get(key);
    if (prior) {
      if (o.added && prior.status === "available") {
        upgradeIds.add(prior.id);
      }
      continue;
    }

    const isHidden = hiddenKeys.has(merchantKey(merchant));
    if (isHidden) hiddenCount++;
    const valueCents =
      typeof o.valueCents === "number" && Number.isInteger(o.valueCents) && o.valueCents >= 0
        ? o.valueCents
        : details
          ? rewardCents(details)
          : null;

    const status = isHidden ? "hidden" : o.added ? "added" : "available";
    const row = {
      id: crypto.randomUUID(),
      userId,
      cardId,
      merchant,
      details,
      valueCents,
      expiresOn,
      status,
    };
    existingByKey.set(key, { ...row, createdAt: new Date() });
    rows.push(row);
  }

  if (rows.length > 0) {
    await db.insert(perksOffer).values(rows);
  }
  if (upgradeIds.size > 0) {
    await db
      .update(perksOffer)
      .set({ status: "added" })
      .where(and(eq(perksOffer.userId, userId), inArray(perksOffer.id, [...upgradeIds])));
  }
  if (card) {
    await db
      .update(perksCard)
      .set({ offersCheckedAt: new Date() })
      .where(and(eq(perksCard.id, card.id), eq(perksCard.userId, userId)));
  }

  const upgradedCount = upgradeIds.size;
  const skippedCount = Math.max(0, offers.length - rows.length - upgradedCount);
  const shownCount = rows.length - hiddenCount;
  const notes = [
    upgradedCount ? `marked ${upgradedCount} added` : "",
    skippedCount ? `skipped ${skippedCount} already saved` : "",
    hiddenCount ? `left out ${hiddenCount} from merchants you hid` : "",
  ].filter(Boolean);

  const cardSuffix = card ? ` to ${card.name}` : "";
  const message =
    shownCount === 0 && upgradedCount > 0
      ? `Updated ${upgradedCount} offer${upgradedCount === 1 ? "" : "s"} to added${card ? ` on ${card.name}` : ""}${skippedCount ? `, skipped ${skippedCount} already saved` : ""}.`
      : `Saved ${shownCount} offer${shownCount === 1 ? "" : "s"}${cardSuffix}${notes.length ? `, ${notes.join(", ")}` : ""}.`;

  return {
    savedCount: rows.length,
    shownCount,
    upgradedCount,
    skippedCount,
    hiddenCount,
    message,
  };
}
