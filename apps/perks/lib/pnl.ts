import type {
  MobilePortfolioPnl,
  MobileRenewalScorecard,
  MobileRetentionOffer,
  RenewalVerdict,
} from "@kch/perks-types";
import { EARN } from "./earn";
import { offerReturn } from "./offer-value";
import { daysBetween } from "./periods";
import { defaultCentsPerPoint } from "./points";

/** Fee renewal window (in days) that triggers proactive renewal alerts. */
export const RENEWAL_WINDOW_DAYS = 60;

export const DOWNGRADE_PATHS: Record<string, { options: string[]; note: string }> = {
  "amex-platinum": {
    options: ["Amex Gold ($325)", "Amex Green ($150)"],
    note: "No $0 downgrade path on Amex charge cards — ask chat for a retention offer first and keep a no-fee MR card open to preserve points.",
  },
  "amex-business-platinum": {
    options: ["Amex Business Gold ($375)", "Amex Business Green ($95)"],
    note: "Ask Amex chat for a retention offer after the fee posts; keep Blue Business Plus open to protect MR points.",
  },
  "amex-gold": {
    options: ["Amex Green ($150)"],
    note: "No $0 downgrade path; check retention offers in Amex chat before cancelling.",
  },
  "amex-business-gold": {
    options: ["Amex Business Green ($95)"],
    note: "Ask chat for a retention offer after the annual fee posts.",
  },
  "chase-sapphire-reserve": {
    options: [
      "Chase Freedom with Ultimate Rewards ($0)",
      "Chase Freedom Unlimited ($0)",
      "Chase Sapphire Preferred ($95)",
    ],
    note: "Product changing preserves credit age and Ultimate Rewards points; call within 30 days of the fee posting for a full refund.",
  },
  "chase-sapphire-preferred": {
    options: ["Chase Freedom with Ultimate Rewards ($0)", "Chase Freedom Unlimited ($0)"],
    note: "Keep at least one Sapphire or Ink Business Preferred open if you want to transfer UR points to travel partners.",
  },
  "chase-ink-business-preferred": {
    options: ["Chase Ink Business Cash ($0)", "Chase Ink Business Unlimited ($0)"],
    note: "Product change to Ink Cash or Ink Unlimited for $0/yr while keeping your points.",
  },
  "capital-one-venture-x": {
    options: ["Capital One VentureOne ($0)", "Capital One Quicksilver ($0)"],
    note: "The $300 travel credit + 10,000 anniversary miles usually offset the $395 fee; check the Capital One app for downgrade offers.",
  },
  "capital-one-venture-x-business": {
    options: ["Ask Capital One for retention or close within 30 days"],
    note: "Check whether the $300 travel credit and 10,000 anniversary miles cover the $395 fee.",
  },
  "chase-hyatt": {
    options: ["Keep for annual Category 1–4 Free Night"],
    note: "No $0 downgrade path; a single Category 1–4 free night routinely beats the $95 annual fee.",
  },
  "chase-hyatt-business": {
    options: ["No $0 downgrade path"],
    note: "Weigh the $100 Hyatt credits and Discoverist status against the $199 annual fee.",
  },
  "chase-marriott-boundless": {
    options: ["Chase Marriott Bonvoy Bold ($0)"],
    note: "Downgrade to Bonvoy Bold ($0) or keep if the annual 35k Free Night beats the $95 fee.",
  },
  "chase-ihg-premier": {
    options: ["Chase IHG One Rewards Traveler ($0)"],
    note: "Downgrade to IHG Traveler ($0); otherwise the 40k Free Night easily beats the $99 fee.",
  },
  "chase-aeroplan": {
    options: ["No $0 downgrade path"],
    note: "Call Chase for a retention offer or cancel within 30 days of the annual fee posting.",
  },
  "atmos-summit": {
    options: ["Atmos Rewards Ascent ($95)"],
    note: "Check if the 25,000-point companion award and lounge passes beat the annual fee.",
  },
  "citi-aadvantage-platinum-select": {
    options: ["Citi AAdvantage MileUp ($0)", "Citi Custom Cash ($0)"],
    note: "Easy product change to MileUp or Custom Cash ($0) keeps your account history open.",
  },
  "amex-green": {
    options: ["Ask Amex chat for a retention offer"],
    note: "No $0 downgrade path on Amex charge cards; evaluate CLEAR Plus credit + 3x transit/travel against the $150 fee.",
  },
  "amex-hilton-aspire": {
    options: ["Hilton Honors Surpass ($150)", "Hilton Honors Card ($0)"],
    note: "Easy downgrade to the $0 Hilton Honors card keeps account history open, though the uncapped Free Night + $600 credits usually beat $550.",
  },
  "amex-marriott-bonvoy-brilliant": {
    options: ["Marriott Bonvoy Bevy ($250)", "Amex Marriott Bonvoy ($95)"],
    note: "Weigh the $300 dining credit + 85k Free Night against $650; ask Amex chat for a retention offer first.",
  },
  "citi-strata-premier": {
    options: ["Citi Custom Cash ($0)", "Citi Double Cash ($0)"],
    note: "Easy $0 downgrade to Custom Cash or Double Cash preserves your credit line and age.",
  },
  "chase-united-explorer": {
    options: ["Chase United Gateway ($0)"],
    note: "Product change to the $0 United Gateway card if you no longer use the checked bag and Club passes.",
  },
  "amex-delta-platinum": {
    options: ["Delta SkyMiles Blue ($0)", "Delta SkyMiles Gold ($150)"],
    note: "Downgrade to Delta SkyMiles Blue ($0) to keep credit history open with no annual fee.",
  },
};

function currencyFromBonusText(bonusText: string, templateKey: string | null): string | null {
  if (/membership rewards|\bmr\b/i.test(bonusText)) return "American Express Membership Rewards";
  if (/ultimate rewards|\bur\b/i.test(bonusText)) return "Chase Ultimate Rewards";
  if (/venture/i.test(bonusText)) return "Capital One Venture Rewards";
  if (/hyatt/i.test(bonusText)) return "Hyatt";
  if (/marriott|bonvoy/i.test(bonusText)) return "Marriott Bonvoy";
  if (/hilton/i.test(bonusText)) return "Hilton Honors";
  if (/\bihg\b/i.test(bonusText)) return "IHG One Rewards";
  if (/aeroplan/i.test(bonusText)) return "Aeroplan";
  if (/alaska|atmos/i.test(bonusText)) return "Alaska / Hawaiian Atmos Rewards";
  if (/aadvantage|american/i.test(bonusText)) return "American AAdvantage";
  if (templateKey && EARN[templateKey]) return EARN[templateKey]!.currency;
  return null;
}

/**
 * Estimates dollar value (in cents) of a sign-up bonus text such as
 * "100,000 points", "75k miles", or "$500 cash back".
 */
export function estimateBonusValueCents(
  bonusText: string,
  templateKey: string | null,
  valueOf: (program: string) => number = defaultCentsPerPoint,
): number {
  const text = bonusText.trim();
  if (!text) return 0;

  // Cash bonus like "$500" or "$1,200 cash back".
  const cash = /\$\s*([\d,]+(?:\.\d{1,2})?)/.exec(text);
  if (cash) {
    const dollars = Number(cash[1]!.replace(/,/g, ""));
    return Number.isFinite(dollars) && dollars > 0 ? Math.round(dollars * 100) : 0;
  }

  // Points / miles like "100,000 points", "75k miles", "60,000 UR".
  const kMatch = /\b(\d+(?:\.\d+)?)\s*k\b/i.exec(text);
  const numMatch = /\b([\d,]{4,})\b/.exec(text);
  const points = kMatch
    ? Math.round(Number(kMatch[1]) * 1000)
    : numMatch
      ? Math.round(Number(numMatch[1]!.replace(/,/g, "")))
      : 0;
  if (!Number.isFinite(points) || points <= 0) return 0;

  const currency = currencyFromBonusText(text, templateKey);
  const cpp = currency && currency !== "Cash back" ? valueOf(currency) : 1.5;
  return Math.round(points * cpp);
}

export type PnlOfferInput = {
  cardId: string | null;
  details: string;
  valueCents: number | null;
  status: string;
  expiresOn: string | null;
};

export type PnlCertificateInput = {
  cardId: string | null;
  valueCents: number;
  usedOn: string | null;
};

export type PnlRetentionInput = {
  id: string;
  cardId: string;
  receivedOn: string;
  valueCents: number;
  description: string;
};

export function usedOfferValueCents(offer: PnlOfferInput): number {
  if (offer.status !== "used") return 0;
  const parsed = offerReturn(offer.details);
  return offer.valueCents ?? parsed?.maxCents ?? 0;
}

/**
 * Computes annual portfolio P&L for the calendar year of `today`:
 * Credits captured + Used offers + Used certificates + Sign-up bonuses + Retention offers - Annual fees.
 */
export function buildPortfolioPnl({
  today,
  creditsCents,
  annualFeesCents,
  cards,
  offers,
  certificates,
  retentionOffers,
  valueOf,
}: {
  today: string;
  creditsCents: number;
  annualFeesCents: number;
  cards: {
    id: string;
    templateKey: string | null;
    bonusText: string;
    bonusReceivedOn: string | null;
  }[];
  offers: PnlOfferInput[];
  certificates: PnlCertificateInput[];
  retentionOffers: PnlRetentionInput[];
  valueOf: (program: string) => number;
}): MobilePortfolioPnl {
  const year = today.slice(0, 4);

  const offersCents = offers.reduce((sum, o) => {
    if (o.status !== "used") return sum;
    if (o.expiresOn && o.expiresOn.slice(0, 4) < year) return sum;
    return sum + usedOfferValueCents(o);
  }, 0);

  const certificatesCents = certificates.reduce((sum, c) => {
    if (!c.usedOn || c.usedOn.slice(0, 4) !== year) return sum;
    return sum + Math.max(0, c.valueCents);
  }, 0);

  const bonusesCents = cards.reduce((sum, c) => {
    if (!c.bonusReceivedOn || c.bonusReceivedOn.slice(0, 4) !== year) return sum;
    return sum + estimateBonusValueCents(c.bonusText, c.templateKey, valueOf);
  }, 0);

  const retentionCents = retentionOffers.reduce((sum, r) => {
    if (r.receivedOn.slice(0, 4) !== year) return sum;
    return sum + Math.max(0, r.valueCents);
  }, 0);

  const totalValueCents =
    creditsCents + offersCents + certificatesCents + bonusesCents + retentionCents;
  const netProfitCents = totalValueCents - annualFeesCents;
  const roiPct = annualFeesCents > 0 ? Math.round((netProfitCents / annualFeesCents) * 100) : null;

  return {
    year,
    creditsCents,
    offersCents,
    certificatesCents,
    bonusesCents,
    retentionCents,
    totalValueCents,
    annualFeesCents,
    netProfitCents,
    roiPct,
  };
}

/**
 * Per-card renewal decision scorecard for annual-fee cards: Keep, Ask for retention,
 * or Downgrade/Cancel, backed by real value captured + built-in product-change paths.
 */
export function buildRenewalScorecard({
  card,
  today,
  capturedCents,
  worthCents,
  nextFeeOn,
  offers,
  certificates,
  retentionOffers,
}: {
  card: {
    id: string;
    templateKey: string | null;
    issuer: string;
    annualFeeCents: number;
    closed: boolean;
  };
  today: string;
  capturedCents: number;
  worthCents: number;
  nextFeeOn: string | null;
  offers: PnlOfferInput[];
  certificates: PnlCertificateInput[];
  retentionOffers: MobileRetentionOffer[];
}): MobileRenewalScorecard | null {
  if (card.closed || card.annualFeeCents <= 0) return null;
  const year = today.slice(0, 4);

  const usedOffersCents = offers.reduce((sum, o) => {
    if (o.cardId !== card.id || o.status !== "used") return sum;
    if (o.expiresOn && o.expiresOn.slice(0, 4) < year) return sum;
    return sum + usedOfferValueCents(o);
  }, 0);

  const usedCertificatesCents = certificates.reduce((sum, c) => {
    if (c.cardId !== card.id || !c.usedOn || c.usedOn.slice(0, 4) !== year) return sum;
    return sum + Math.max(0, c.valueCents);
  }, 0);

  const retentionCents = retentionOffers.reduce((sum, r) => {
    if (r.receivedOn.slice(0, 4) !== year) return sum;
    return sum + Math.max(0, r.valueCents);
  }, 0);

  const creditsBasisCents = Math.max(worthCents, capturedCents);
  const totalValueCents =
    creditsBasisCents + usedOffersCents + usedCertificatesCents + retentionCents;
  const netCents = totalValueCents - card.annualFeeCents;

  const daysUntilFee = nextFeeOn ? daysBetween(today, nextFeeOn) : null;
  const inRenewalWindow =
    daysUntilFee !== null && daysUntilFee >= 0 && daysUntilFee <= RENEWAL_WINDOW_DAYS;

  let verdict: RenewalVerdict = "keep";
  let headline = "Worth keeping";
  if (netCents < 0) {
    if (Math.abs(netCents) <= Math.round(card.annualFeeCents * 0.45)) {
      verdict = "retention";
      headline = "Ask for a retention offer";
    } else {
      verdict = "downgrade";
      headline = "Consider downgrading or cancelling";
    }
  }

  const path = (card.templateKey && DOWNGRADE_PATHS[card.templateKey]) || {
    options: ["Call issuer for a retention offer or $0 product change"],
    note: "Wait for the annual fee to post, then ask for retention or cancel/downgrade within 30 days for a refund.",
  };

  return {
    verdict,
    headline,
    daysUntilFee,
    inRenewalWindow,
    creditsBasisCents,
    usedOffersCents,
    usedCertificatesCents,
    retentionCents,
    totalValueCents,
    annualFeeCents: card.annualFeeCents,
    netCents,
    downgradeOptions: path.options,
    downgradeNote: path.note,
  };
}
