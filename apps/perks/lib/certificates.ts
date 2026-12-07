import type { CardStyle, MobileCertificate } from "@kch/perks-types";
import { daysBetween } from "./periods";

/** Unused certificates expiring within this window surface in Overview and digest emails. */
export const CERTIFICATE_ALERT_DAYS = 60;

export type CertificateInput = {
  id: string;
  cardId: string | null;
  title: string;
  valueCents: number;
  expiresOn: string | null;
  notes: string;
  usedOn: string | null;
};

export type CertificateCardRef = {
  id: string;
  name: string;
  style: CardStyle;
};

/**
 * Computes status, countdown, and card linkage for a user's certificates/vouchers.
 * Active items sort soonest-expiring first (no expiration last); past items sort most recent first.
 */
export function buildCertificateList(
  certs: CertificateInput[],
  cardById: Map<string, CertificateCardRef>,
  today: string,
): {
  active: MobileCertificate[];
  past: MobileCertificate[];
  expiringSoon: MobileCertificate[];
  activeValueCents: number;
} {
  const mapped: MobileCertificate[] = certs.map((c) => {
    const card = c.cardId ? (cardById.get(c.cardId) ?? null) : null;
    const daysLeft = c.expiresOn ? daysBetween(today, c.expiresOn) : null;
    const status: MobileCertificate["status"] = c.usedOn
      ? "used"
      : daysLeft !== null && daysLeft < 0
        ? "expired"
        : "active";
    return {
      id: c.id,
      cardId: card?.id ?? c.cardId,
      cardName: card?.name ?? null,
      cardStyle: card?.style ?? null,
      title: c.title,
      valueCents: c.valueCents,
      expiresOn: c.expiresOn,
      daysLeft,
      notes: c.notes,
      usedOn: c.usedOn,
      status,
    };
  });

  const active = mapped
    .filter((c) => c.status === "active")
    .sort(
      (a, b) =>
        (a.daysLeft ?? 99999) - (b.daysLeft ?? 99999) ||
        b.valueCents - a.valueCents ||
        a.title.localeCompare(b.title),
    );

  const past = mapped
    .filter((c) => c.status !== "active")
    .sort((a, b) => (b.usedOn ?? b.expiresOn ?? "").localeCompare(a.usedOn ?? a.expiresOn ?? ""));

  const expiringSoon = active.filter(
    (c) => c.daysLeft !== null && c.daysLeft >= 0 && c.daysLeft <= CERTIFICATE_ALERT_DAYS,
  );

  const activeValueCents = active.reduce((sum, c) => sum + c.valueCents, 0);

  return { active, past, expiringSoon, activeValueCents };
}
