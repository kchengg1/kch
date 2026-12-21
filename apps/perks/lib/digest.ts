import "server-only";
import { sendEmail, type EmailContent } from "@kch/email";
import { appConfig } from "../app.config";
import { formatCents } from "./money";
import { msrStatus } from "./msr";
import { sendPush } from "./push";
import { CERTIFICATE_ALERT_DAYS } from "./certificates";
import { groupOffers, merchantKey } from "./offer-groups";
import { isWeakOffer } from "./offer-value";
import { listCertificates, listHiddenMerchants, listOffers, loadPortfolio } from "./perks";
import { daysBetween, formatDate } from "./periods";
import { actionable, buildStatuses, type BenefitStatus } from "./summary";

/** Credits ending within this many days make it into the email. */
export const DIGEST_WINDOW_DAYS = 21;
export const OFFER_WINDOW_DAYS = 10;

export type DigestOffer = {
  merchant: string;
  details: string;
  expiresOn: string;
  /** Every card the offer is on; the same offer often appears on several. */
  cardNames: string[];
};

export type DigestCertificate = {
  title: string;
  valueCents: number;
  expiresOn: string;
  cardName: string | null;
};

const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const due = (days: number) => (days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);

/** Pure: builds the email from what is expiring. Null when there is nothing to say. */
/** A sign-up bonus whose spend deadline is close. */
export type DigestSpend = {
  cardName: string;
  leftCents: number;
  deadline: string;
  bonusText: string;
};

export function buildDigest(
  credits: BenefitStatus[],
  offers: DigestOffer[],
  today: string,
  spend: DigestSpend[] = [],
  certificates: DigestCertificate[] = [],
): EmailContent | null {
  if (
    credits.length === 0 &&
    offers.length === 0 &&
    spend.length === 0 &&
    certificates.length === 0
  )
    return null;
  const total = credits.reduce((sum, c) => sum + c.remainingCents, 0);
  const creditLine = (c: BenefitStatus) =>
    `${c.remainingCents > 0 ? `${formatCents(c.remainingCents)} ` : ""}${c.benefit.name} (${c.card.name}), ends ${formatDate(c.deadline!, today)}, ${due(c.daysLeft!)}`;
  const offerLine = (o: DigestOffer) =>
    `${o.merchant}${o.details ? `: ${o.details}` : ""}${o.cardNames.length ? ` (${o.cardNames.join(", ")})` : ""}, expires ${formatDate(o.expiresOn, today)}, ${due(daysBetween(today, o.expiresOn))}`;

  const spendLine = (s: DigestSpend) =>
    `Spend ${formatCents(s.leftCents)} more on ${s.cardName} by ${formatDate(s.deadline, today)} (${due(daysBetween(today, s.deadline))})${s.bonusText ? ` for ${s.bonusText}` : ""}`;

  const certLine = (c: DigestCertificate) =>
    `${c.title}${c.valueCents > 0 ? ` (~${formatCents(c.valueCents)})` : ""}${c.cardName ? ` (${c.cardName})` : ""}, expires ${formatDate(c.expiresOn, today)}, ${due(daysBetween(today, c.expiresOn))}`;

  const headline =
    spend.length > 0
      ? `${formatCents(spend[0]!.leftCents)} left to spend for your ${spend[0]!.cardName} bonus`
      : credits.length > 0
        ? `${formatCents(total)} in card credits to use soon`
        : certificates.length > 0
          ? `${certificates.length} certificate${certificates.length === 1 ? "" : "s"} expiring soon`
          : `${offers.length} card offer${offers.length === 1 ? "" : "s"} expiring soon`;
  const tag = `[${appConfig.name}]`;
  const subject = `${tag} ${headline}`;
  const url = `${appConfig.url}/dashboard`;
  const offersUrl = `${appConfig.url}/dashboard/offers`;

  const text = [
    subject,
    spend.length ? `Sign-up bonuses:\n${spend.map((s) => `- ${spendLine(s)}`).join("\n")}` : "",
    credits.length ? `Credits to use:\n${credits.map((c) => `- ${creditLine(c)}`).join("\n")}` : "",
    certificates.length
      ? `Certificates expiring:\n${certificates.map((c) => `- ${certLine(c)}`).join("\n")}`
      : "",
    offers.length ? `Offers expiring:\n${offers.map((o) => `- ${offerLine(o)}`).join("\n")}` : "",
    `Mark them off: ${url}`,
    `Add your Amex/Chase offers to receive alerts before they expire: ${offersUrl}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const list = (title: string, items: string[]) =>
    items.length
      ? `<h3 style="margin:24px 0 8px;font-size:15px">${title}</h3><ul style="margin:0;padding-left:20px;line-height:1.6">${items
          .map((i) => `<li>${escape(i)}</li>`)
          .join("")}</ul>`
      : "";
  const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;color:#1c2030;max-width:560px">
<p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.04em;color:#475569">${escape(tag)}</p>
<h2 style="font-size:18px;margin:0">${escape(headline)}</h2>
${list("Sign-up bonuses", spend.map(spendLine))}
${list("Credits to use", credits.map(creditLine))}
${list("Certificates expiring", certificates.map(certLine))}
${list("Offers expiring", offers.map(offerLine))}
<p style="margin-top:24px"><a href="${url}">Open ${escape(appConfig.name)}</a> to mark them off.</p>
<p style="margin-top:16px;padding:12px 14px;background:#f4f6fb;border-radius:8px;color:#334155">Add your Amex/Chase offers to receive alerts before they expire: <a href="${offersUrl}" style="color:#1e3a8a;font-weight:600">Add offers</a>.</p>
</div>`;

  return { subject, html, text };
}

/** Gather what is expiring for one user and email it. Returns false when there was nothing to send. */
export async function sendDigest(
  user: { id: string; email: string; name: string },
  today: string,
  options?: { skipPush?: boolean },
): Promise<boolean> {
  const [{ cards, benefits, usage }, offers, hidden, certs] = await Promise.all([
    loadPortfolio(user.id),
    listOffers(user.id),
    listHiddenMerchants(user.id),
    listCertificates(user.id),
  ]);
  const hiddenKeys = new Set(hidden.map((h) => h.merchantKey));
  const credits = actionable(buildStatuses(cards, benefits, usage, today)).filter(
    (s) => s.daysLeft !== null && s.daysLeft <= DIGEST_WINDOW_DAYS,
  );
  const cardName = new Map(cards.map((c) => [c.id, c.name]));
  const expiringCerts: DigestCertificate[] = certs
    .filter(
      (c) =>
        !c.usedOn &&
        c.expiresOn !== null &&
        c.expiresOn >= today &&
        daysBetween(today, c.expiresOn) <= CERTIFICATE_ALERT_DAYS,
    )
    .map((c) => ({
      title: c.title,
      valueCents: c.valueCents,
      expiresOn: c.expiresOn!,
      cardName: c.cardId ? (cardName.get(c.cardId) ?? null) : null,
    }));
  const live = offers.filter(
    (o) =>
      (o.status === "available" || o.status === "added") &&
      o.expiresOn !== null &&
      o.expiresOn >= today &&
      daysBetween(today, o.expiresOn) <= OFFER_WINDOW_DAYS &&
      // Merchants marked not interested and offers under 10% back are not worth an email.
      !hiddenKeys.has(merchantKey(o.merchant)) &&
      !isWeakOffer(o.details),
  );
  const expiring = groupOffers(live).map((g) => ({
    merchant: g.merchant,
    details: g.details,
    expiresOn: g.expiresOn!,
    cardNames: g.items.flatMap((o) =>
      o.cardId && cardName.has(o.cardId) ? [cardName.get(o.cardId)!] : [],
    ),
  }));
  const spend = cards
    .filter((c) => !c.closed)
    .flatMap((c) => {
      const m = msrStatus(c, today);
      return m && m.state === "active" && m.daysLeft !== null && m.daysLeft <= DIGEST_WINDOW_DAYS
        ? [
            {
              cardName: c.name,
              leftCents: m.leftCents,
              deadline: c.msrDeadline!,
              bonusText: c.bonusText,
            },
          ]
        : [];
    });
  const content = buildDigest(credits, expiring, today, spend, expiringCerts);
  if (!content) return false;
  // Email and push are independent: one failing (e.g. an address Resend won't
  // deliver to yet) must not stop the other.
  try {
    await sendEmail({ to: user.email, ...content });
  } catch (err) {
    console.error("[digest] email failed for", user.id, err);
  }
  if (!options?.skipPush) {
    const parts = [
      spend.length ? `${formatCents(spend[0]!.leftCents)} to spend on ${spend[0]!.cardName}` : "",
      credits.length
        ? `${formatCents(credits.reduce((n, c) => n + c.remainingCents, 0))} in credits ending soon`
        : "",
      expiringCerts.length
        ? `${expiringCerts.length} certificate${expiringCerts.length === 1 ? "" : "s"} expiring`
        : "",
      expiring.length ? `${expiring.length} offer${expiring.length === 1 ? "" : "s"} expiring` : "",
    ].filter(Boolean);
    await sendPush(user.id, {
      title: content.subject.replace(/^\[[^\]]+\]\s*/, ""),
      body: parts.join(" · "),
      url: "/dashboard",
      tag: "digest",
    }).catch((err) => console.error("[digest] push failed for", user.id, err));
  }
  return true;
}

/** Digests go out every Monday, plus the 25th as a last call for monthly credits. */
export function isDigestDay(today: string): boolean {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 1 || d === 25;
}
