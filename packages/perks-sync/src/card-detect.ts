import type { SyncIssuer } from "./issuer-sync";

const GENERIC_CARD_WORDS = new Set([
  "amex",
  "american",
  "express",
  "chase",
  "capital",
  "one",
  "card",
  "credit",
  "charge",
  "the",
  "from",
  "by",
  "personal",
  "rewards",
  "reward",
]);

const CARD_LINE_HINT =
  /\b(card|american express|amex|chase|capital one|ending in)\b|\.\.\.\d{4}\b|-\d{4,5}\b/i;

function normalizeForCardMatch(value: string): string {
  return value
    .replace(/[®™℠]/g, " ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cardTokens(name: string): string[] {
  return normalizeForCardMatch(name)
    .split(" ")
    .filter((w) => w.length > 0 && !GENERIC_CARD_WORDS.has(w));
}

function containsTokensInOrder(lineWords: string[], tokens: string[]): boolean {
  let idx = 0;
  for (const word of lineWords) {
    if (word === tokens[idx]) {
      idx++;
      if (idx === tokens.length) return true;
    }
  }
  return false;
}

/**
 * Mirror of `detectCardFromOffersText` in `apps/perks/lib/offer-parse.ts`.
 * Scans pasted Amex/Chase/Capital One offers text to auto-select the matching
 * card when there is a unique best match.
 */
export function detectCardFromOffersText(
  text: string,
  cards: { id: string; name: string }[],
): string | null {
  if (!text.trim() || cards.length === 0) return null;
  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (rawLines.length === 0) return null;

  const prepared = cards
    .map((c) => {
      const tokens = cardTokens(c.name);
      return {
        id: c.id,
        tokens,
        charScore: tokens.reduce((sum, t) => sum + t.length, 0),
      };
    })
    .filter((c) => c.tokens.length > 0);

  const matchInLines = (lines: string[]): string | null => {
    let bestId: string | null = null;
    let bestTokenCount = 0;
    let bestCharScore = 0;
    let tied = false;

    for (const c of prepared) {
      let matched = false;
      for (const rawLine of lines) {
        if (c.tokens.length === 1 && !CARD_LINE_HINT.test(rawLine)) continue;
        const words = normalizeForCardMatch(rawLine).split(" ").filter(Boolean);
        if (containsTokensInOrder(words, c.tokens)) {
          matched = true;
          break;
        }
      }
      if (!matched) continue;
      if (
        c.tokens.length > bestTokenCount ||
        (c.tokens.length === bestTokenCount && c.charScore > bestCharScore)
      ) {
        bestId = c.id;
        bestTokenCount = c.tokens.length;
        bestCharScore = c.charScore;
        tied = false;
      } else if (c.tokens.length === bestTokenCount && c.charScore === bestCharScore) {
        tied = true;
      }
    }
    return tied ? null : bestId;
  };

  return matchInLines(rawLines.slice(0, 50)) ?? matchInLines(rawLines.slice(50));
}

export function cardMatchesIssuer(cardIssuer: string, syncIssuer: SyncIssuer): boolean {
  const normalized = cardIssuer.toLowerCase();
  if (syncIssuer === "amex") {
    return /american express|\bamex\b/.test(normalized);
  }
  if (syncIssuer === "chase") {
    return /\bchase\b/.test(normalized);
  }
  return /capital one/.test(normalized);
}

export type CardMatchConfidence = "remembered" | "high" | "low" | "none";

export type CardMatchResult = {
  /** Card ID to pre-select in the UI (may be null if nothing matched). */
  cardId: string | null;
  /** Whether this match is confident enough for unattended auto-sync. */
  confident: boolean;
  confidence: CardMatchConfidence;
  reason: string;
};

/**
 * Matches a captured issuer payload to one of the user's open Perks cards.
 * Only marks `confident: true` when:
 * 1. `accountToken` matches a previously confirmed user mapping,
 * 2. `cardHint` (the active card header/account object) uniquely identifies one card for that issuer, or
 * 3. the user only has a single open card for that issuer.
 *
 * Raw page text matches return `confidence: "low"` (`confident: false`) so
 * auto-sync never accidentally attributes offers between similarly named cards.
 */
export function matchCardForIssuer(input: {
  issuer: SyncIssuer;
  cards: { id: string; name: string; issuer: string; closed?: boolean }[];
  accountToken?: string;
  cardHint?: string;
  rawText?: string;
  rememberedTokenMap?: Record<string, string>;
}): CardMatchResult {
  const openCards = input.cards.filter((c) => !c.closed);
  const issuerCards = openCards.filter((c) => cardMatchesIssuer(c.issuer, input.issuer));
  const candidates = issuerCards.length > 0 ? issuerCards : openCards;

  const token = input.accountToken?.trim() ?? "";
  if (token && input.rememberedTokenMap) {
    const rememberedId = input.rememberedTokenMap[token];
    if (rememberedId && openCards.some((c) => c.id === rememberedId)) {
      return {
        cardId: rememberedId,
        confident: true,
        confidence: "remembered",
        reason: "Remembered from previous card selection",
      };
    }
  }

  const hint = input.cardHint?.trim() ?? "";
  if (hint) {
    const fromHint = detectCardFromOffersText(hint, candidates);
    if (fromHint) {
      return {
        cardId: fromHint,
        confident: true,
        confidence: "high",
        reason: "Matched active card from page",
      };
    }
  }

  if (issuerCards.length === 1) {
    return {
      cardId: issuerCards[0]!.id,
      confident: true,
      confidence: "high",
      reason: "Only open card for this issuer",
    };
  }

  const rawText = input.rawText?.trim() ?? "";
  if (rawText) {
    const fromRaw = detectCardFromOffersText(rawText, candidates);
    if (fromRaw) {
      return {
        cardId: fromRaw,
        confident: false,
        confidence: "low",
        reason: "Suggested from page text — confirm card before syncing",
      };
    }
  }

  return {
    cardId: null,
    confident: false,
    confidence: "none",
    reason: "Pick which card these offers belong to",
  };
}
