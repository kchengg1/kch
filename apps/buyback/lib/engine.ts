import { clamp, formatMoneyM, formatPct, formatPrice, formatQuarter } from "./format";
import type {
  ActionResult,
  BuybackPreview,
  CreditRating,
  GameState,
  MacroRegime,
  NewsCategory,
  NewsItem,
  PlayerCompany,
  TargetCompany,
} from "./types";

// --- Deterministic PRNG (Mulberry32) ---
function nextRand(seed: number): { value: number; nextSeed: number } {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextSeed: (seed + 0x9e3779b9) | 0 };
}

// --- Financial Math Helpers ---

export function getMarketCap(sharePrice: number, sharesOutstanding: number): number {
  return sharePrice * sharesOutstanding;
}

export function getEnterpriseValue(
  sharePrice: number,
  sharesOutstanding: number,
  debt: number,
  cash: number,
): number {
  return Math.max(1, getMarketCap(sharePrice, sharesOutstanding) + debt - cash);
}

export function getLeverage(debt: number, quarterlyEbitda: number): number {
  const annualEbitda = Math.max(1, quarterlyEbitda * 4);
  return debt / annualEbitda;
}

export function getCreditRating(leverage: number): CreditRating {
  if (leverage < 0.6) return "AAA";
  if (leverage < 1.3) return "AA";
  if (leverage < 2.1) return "A";
  if (leverage < 2.9) return "BBB";
  if (leverage < 3.8) return "BB";
  if (leverage < 4.7) return "B";
  return "CCC";
}

export function getBorrowingRate(baseRatePct: number, leverage: number): number {
  const spread =
    leverage < 1.5
      ? 0.9
      : leverage < 2.5
        ? 1.75
        : leverage < 3.5
          ? 3.1
          : leverage < 4.5
            ? 4.75
            : 6.8;
  return baseRatePct + spread;
}

export function getQuarterlyNetIncome(
  quarterlyEbitda: number,
  debt: number,
  baseRatePct: number,
): number {
  const lev = getLeverage(debt, quarterlyEbitda);
  const rate = getBorrowingRate(baseRatePct, lev) / 100;
  const quarterlyInterest = (debt * rate) / 4;
  const ebt = quarterlyEbitda - quarterlyInterest;
  if (ebt <= 0) return ebt;
  return ebt * 0.79; // 21% effective corporate tax rate
}

export function getAnnualizedEps(
  quarterlyEbitda: number,
  debt: number,
  baseRatePct: number,
  sharesOutstanding: number,
): number {
  const qni = getQuarterlyNetIncome(quarterlyEbitda, debt, baseRatePct);
  return (qni * 4) / Math.max(1, sharesOutstanding);
}

export function getMaxDebtCapacity(player: PlayerCompany): number {
  return Math.max(0, player.quarterlyEbitda * 4 * 4.5);
}

export function getAvailableCredit(player: PlayerCompany): number {
  return Math.max(0, getMaxDebtCapacity(player) - player.debt);
}

export function getPortfolioValue(targets: TargetCompany[]): number {
  return targets.reduce((sum, t) => {
    if (t.status !== "public" || t.playerStakePct <= 0) return sum;
    return sum + (t.playerStakePct / 100) * getMarketCap(t.sharePrice, t.sharesOutstanding);
  }, 0);
}

export function getPlayerEvEbitda(player: PlayerCompany): number {
  const ev = getEnterpriseValue(
    player.sharePrice,
    player.sharesOutstanding,
    player.debt,
    player.cash,
  );
  return ev / Math.max(1, player.quarterlyEbitda * 4);
}

export function getTargetEvEbitda(target: TargetCompany): number {
  const ev = getEnterpriseValue(
    target.sharePrice,
    target.sharesOutstanding,
    target.debt,
    target.cash,
  );
  return ev / Math.max(1, target.quarterlyEbitda * 4);
}

export function previewBuyback(
  state: GameState,
  spendMillions: number,
  debtFundedPct: number,
): BuybackPreview {
  const p = state.player;
  const clampedSpend = Math.max(0, spendMillions);
  const debtAdded = clampedSpend * clamp(debtFundedPct / 100, 0, 1);
  const cashUsed = clampedSpend - debtAdded;
  const mcap = getMarketCap(p.sharePrice, p.sharesOutstanding);
  const floatFraction = clamp(clampedSpend / Math.max(1, mcap), 0, 0.35);
  // Larger buybacks incur slight execution slippage (~2-5%)
  const executionPrice = p.sharePrice * (1 + floatFraction * 0.14);
  const sharesRetired = clampedSpend / Math.max(0.01, executionPrice);
  const newSharesOutstanding = Math.max(
    p.sharesOutstanding * 0.45,
    p.sharesOutstanding - sharesRetired,
  );

  const oldEps = getAnnualizedEps(
    p.quarterlyEbitda,
    p.debt,
    state.baseRatePct,
    p.sharesOutstanding,
  );
  const newDebt = p.debt + debtAdded;
  const newCash = p.cash - cashUsed;
  const newEps = getAnnualizedEps(
    p.quarterlyEbitda,
    newDebt,
    state.baseRatePct,
    newSharesOutstanding,
  );
  const epsAccretionPct = oldEps > 0 ? ((newEps - oldEps) / oldEps) * 100 : 0;
  const newLeverage = getLeverage(newDebt, p.quarterlyEbitda);
  // Market rewards EPS accretion + buyback signal, penalized if leverage gets stretched
  const leverageDrag = newLeverage > 3.5 ? (newLeverage - 3.5) * 3.5 : 0;
  const estimatedPriceLiftPct = clamp(
    epsAccretionPct * 0.72 + floatFraction * 18 - leverageDrag,
    -6,
    18,
  );

  return {
    spendMillions: clampedSpend,
    sharesRetired,
    newSharesOutstanding,
    oldEps,
    newEps,
    epsAccretionPct,
    newDebt,
    newCash,
    newLeverage,
    estimatedPriceLiftPct,
  };
}

export interface AcquisitionPreview {
  offerPrice: number;
  totalEquityValue: number;
  remainingPct: number;
  remainingCost: number;
  goldenParachuteFee: number;
  advisoryFees: number;
  totalFundingNeeded: number;
  lboDebtAdded: number;
  cashNeeded: number;
  postMergerLeverage: number;
  canAffordCash: boolean;
  withinLeverageLimit: boolean;
  pillBlocksHostile: boolean;
  friendlyNegotiationPossible: boolean;
  stripProfitEstimate: number;
}

export function previewAcquisition(
  state: GameState,
  target: TargetCompany,
  offerPremiumPct: number,
  debtFinancingPct: number,
): AcquisitionPreview {
  const offerPrice = target.sharePrice * (1 + offerPremiumPct / 100);
  const totalEquityValue = offerPrice * target.sharesOutstanding;
  const remainingPct = Math.max(0, 100 - target.playerStakePct);
  const remainingCost = totalEquityValue * (remainingPct / 100);
  const goldenParachuteFee = target.defenses.goldenParachute ? totalEquityValue * 0.05 : 0;
  const advisoryFees = totalEquityValue * 0.015;
  const totalFundingNeeded = remainingCost + goldenParachuteFee + advisoryFees;

  const maxDebtShare = clamp(debtFinancingPct / 100, 0, 0.72);
  const lboDebtAdded = totalFundingNeeded * maxDebtShare;
  const cashNeeded = totalFundingNeeded - lboDebtAdded;

  const combinedDebt = state.player.debt + target.debt + lboDebtAdded;
  const combinedAnnualEbitda =
    (state.player.quarterlyEbitda + target.quarterlyEbitda * (1 + target.synergyBonusPct)) * 4;
  const postMergerLeverage = combinedDebt / Math.max(1, combinedAnnualEbitda);

  // If the target has an active Poison Pill, only an overwhelmingly generous friendly premium
  // against a weak board can get the board to waive the pill; otherwise you MUST defeat it first.
  const friendlyNegotiationPossible =
    target.defenses.poisonPill.active &&
    !target.defenses.poisonPill.deadHand &&
    offerPremiumPct >= 42 &&
    target.boardApproval < 48;

  const pillBlocksHostile = target.defenses.poisonPill.active && !friendlyNegotiationPossible;

  // Asset-strip estimate: sell divisions at 1.22x total EV
  const targetPurchaseEv = totalEquityValue + target.debt - target.cash;
  const breakupProceeds = targetPurchaseEv * 1.24 + target.cash;
  const totalBasis =
    remainingCost + target.playerCostBasis + goldenParachuteFee + advisoryFees + target.debt;
  const stripProfitEstimate = breakupProceeds - totalBasis;

  return {
    offerPrice,
    totalEquityValue,
    remainingPct,
    remainingCost,
    goldenParachuteFee,
    advisoryFees,
    totalFundingNeeded,
    lboDebtAdded,
    cashNeeded,
    postMergerLeverage,
    canAffordCash: cashNeeded <= state.player.cash + 0.01,
    withinLeverageLimit: postMergerLeverage <= 5.5,
    pillBlocksHostile,
    friendlyNegotiationPossible,
    stripProfitEstimate,
  };
}

// --- Internal State Cloning & News Helper ---

function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

function pushNews(
  state: GameState,
  category: NewsCategory,
  headline: string,
  detail: string,
  ticker?: string,
): void {
  const item: NewsItem = {
    id: `q${state.quarter}-${state.news.length + 1}-${Math.abs(state.seed)}`,
    quarter: state.quarter,
    quarterLabel: formatQuarter(state.quarter),
    category,
    headline,
    detail,
    ticker,
  };
  state.news = [item, ...state.news].slice(0, 45);
}

function requireAction(state: GameState): ActionResult | null {
  if (state.outcome !== "playing" && !state.endlessMode) {
    return {
      state,
      ok: false,
      message: "Game has ended. Start a new scenario or continue in Endless Mode.",
    };
  }
  if (state.actionsLeft <= 0) {
    return {
      state,
      ok: false,
      message: "No Executive Actions left this quarter. Close the quarter to advance.",
    };
  }
  return null;
}

function triggerPoisonPillDilution(state: GameState, target: TargetCompany, context: string): void {
  target.pillTriggeredCount += 1;
  // Flip-in rights flood the market with discounted shares to everyone except the raider
  const oldShares = target.sharesOutstanding;
  const dilutionFactor = 1.65;
  target.sharesOutstanding = Number((oldShares * dilutionFactor).toFixed(2));
  target.playerStakePct = Number((target.playerStakePct / dilutionFactor).toFixed(2));
  // Share price drops due to massive share issuance, destroying raider's value
  target.sharePrice = Number((target.sharePrice * 0.78).toFixed(2));
  target.priceHistory = [...target.priceHistory.slice(-11), target.sharePrice];
  // Poison pill is consumed once triggered
  target.defenses.poisonPill.active = false;

  pushNews(
    state,
    "defense",
    `POISON PILL TRIGGERED at ${target.ticker}! ${state.player.ticker} stake diluted to ${formatPct(target.playerStakePct)}`,
    `${context} Flip-in rights flooded ${target.name} with discounted shares, slashing your ownership by ~39% and hammering the stock to ${formatPrice(target.sharePrice)}.`,
    target.ticker,
  );
}

// ============================================================================
// PLAYER TREASURY & DEFENSE ACTIONS
// ============================================================================

export function executeBuyback(
  state: GameState,
  spendMillions: number,
  debtFundedPct: number,
  isLeveragedRecap = false,
): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  if (spendMillions < 50) {
    return { state, ok: false, message: "Minimum buyback tranche is $50M." };
  }

  const preview = previewBuyback(state, spendMillions, debtFundedPct);
  if (preview.newCash < 50) {
    return {
      state,
      ok: false,
      message: "Insufficient cash (must keep at least $50M operating buffer).",
    };
  }
  if (preview.newLeverage > 4.6) {
    return {
      state,
      ok: false,
      message: `Post-buyback leverage (${preview.newLeverage.toFixed(1)}x) exceeds 4.6x credit covenant limit.`,
    };
  }

  const next = cloneState(state);
  const p = next.player;
  const oldShares = p.sharesOutstanding;

  p.cash = Number(preview.newCash.toFixed(1));
  p.debt = Number(preview.newDebt.toFixed(1));
  p.sharesOutstanding = Number(preview.newSharesOutstanding.toFixed(2));
  p.totalBuybacksSpent = Number((p.totalBuybacksSpent + spendMillions).toFixed(1));
  p.sharesRetired = Number((p.sharesRetired + preview.sharesRetired).toFixed(2));

  // Share price reacts to EPS accretion & buyback signal
  const priceMultiplier = 1 + preview.estimatedPriceLiftPct / 100;
  p.sharePrice = Number(Math.max(5, p.sharePrice * priceMultiplier).toFixed(2));
  p.priceHistory = [...p.priceHistory.slice(-11), p.sharePrice];

  // Insider % creeps up as public float shrinks; board approval improves
  const shrinkRatio = oldShares / p.sharesOutstanding;
  p.insiderStakePct = Number(clamp(p.insiderStakePct * shrinkRatio, 5, 45).toFixed(1));
  p.boardApproval = clamp(p.boardApproval + (isLeveragedRecap ? 4 : 6), 10, 98);

  // If Leveraged Recap (Scorched Earth), raiders with tender offers lose appetite
  if (isLeveragedRecap) {
    for (const threat of next.threats) {
      if (threat.tenderOfferPrice && p.sharePrice >= threat.tenderOfferPrice * 0.96) {
        threat.tenderOfferPrice = null;
        threat.tenderDeadlineQuarter = null;
        p.hostileBidsRepelled += 1;
        pushNews(
          next,
          "defense",
          `${threat.raiderName} abandons hostile bid after ${p.ticker} leveraged recap!`,
          `Rising share price (${formatPrice(p.sharePrice)}) and added debt killed the raider's LBO math.`,
          p.ticker,
        );
      }
    }
  } else {
    // Even standard buybacks can push share price above an existing hostile tender offer
    for (const threat of next.threats) {
      if (threat.tenderOfferPrice && p.sharePrice > threat.tenderOfferPrice * 1.03) {
        threat.tenderOfferPrice = null;
        threat.tenderDeadlineQuarter = null;
        p.hostileBidsRepelled += 1;
        pushNews(
          next,
          "defense",
          `${p.ticker} buyback surge forces ${threat.raiderName} to pull lowball tender offer`,
          `${p.ticker} rallied to ${formatPrice(p.sharePrice)}, rendering the rival's bid dead on arrival.`,
          p.ticker,
        );
      }
    }
  }

  next.actionsLeft -= 1;

  const label = isLeveragedRecap ? "Leveraged Recap / ASR" : "Share Buyback";
  pushNews(
    next,
    "earnings",
    `${p.ticker} executes ${formatMoneyM(spendMillions)} ${label} — EPS ${formatPct(preview.epsAccretionPct, true)}`,
    `Retired ${preview.sharesRetired.toFixed(1)}M shares. Stock moved ${formatPct(preview.estimatedPriceLiftPct, true)} to ${formatPrice(p.sharePrice)}.`,
    p.ticker,
  );

  return {
    state: checkVictoryOrDefeat(next),
    ok: true,
    message: `Retired ${preview.sharesRetired.toFixed(1)}M shares (EPS ${formatPct(preview.epsAccretionPct, true)}).`,
  };
}

export function issueDebt(state: GameState, amountMillions: number): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  const avail = getAvailableCredit(state.player);
  if (amountMillions < 100) {
    return { state, ok: false, message: "Minimum senior note issuance is $100M." };
  }
  if (amountMillions > avail + 0.1) {
    return {
      state,
      ok: false,
      message: `Exceeds credit capacity. Max available: ${formatMoneyM(avail)}.`,
    };
  }

  const next = cloneState(state);
  next.player.debt = Number((next.player.debt + amountMillions).toFixed(1));
  next.player.cash = Number((next.player.cash + amountMillions * 0.985).toFixed(1)); // 1.5% underwriting fee
  next.actionsLeft -= 1;

  const lev = getLeverage(next.player.debt, next.player.quarterlyEbitda);
  pushNews(
    next,
    "market",
    `${next.player.ticker} prices ${formatMoneyM(amountMillions)} Senior Notes`,
    `War chest rises to ${formatMoneyM(next.player.cash)}. Leverage now ${lev.toFixed(1)}x EBITDA (${getCreditRating(lev)}).`,
    next.player.ticker,
  );

  return {
    state: next,
    ok: true,
    message: `Raised ${formatMoneyM(amountMillions * 0.985)} net cash via debt.`,
  };
}

export function repayDebt(state: GameState, amountMillions: number): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  if (amountMillions <= 0 || state.player.debt <= 0) {
    return { state, ok: false, message: "No debt to repay." };
  }
  const actual = Math.min(amountMillions, state.player.debt);
  if (state.player.cash - actual < 50) {
    return { state, ok: false, message: "Must retain at least $50M cash buffer." };
  }

  const next = cloneState(state);
  next.player.debt = Number((next.player.debt - actual).toFixed(1));
  next.player.cash = Number((next.player.cash - actual).toFixed(1));
  next.player.boardApproval = clamp(next.player.boardApproval + 2, 10, 98);
  next.actionsLeft -= 1;

  pushNews(
    next,
    "market",
    `${next.player.ticker} retires ${formatMoneyM(actual)} debt ahead of maturity`,
    `Balance sheet deleveraged to ${getLeverage(next.player.debt, next.player.quarterlyEbitda).toFixed(1)}x EBITDA.`,
    next.player.ticker,
  );

  return { state: next, ok: true, message: `Repaid ${formatMoneyM(actual)} of debt.` };
}

export function issueSecondaryEquity(state: GameState, raiseMillions: number): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  if (raiseMillions < 150) {
    return { state, ok: false, message: "Minimum secondary offering is $150M." };
  }

  const next = cloneState(state);
  const p = next.player;
  const offerPrice = p.sharePrice * 0.92;
  const newShares = raiseMillions / offerPrice;
  const oldShares = p.sharesOutstanding;
  p.sharesOutstanding = Number((oldShares + newShares).toFixed(2));
  p.cash = Number((p.cash + raiseMillions * 0.97).toFixed(1));
  p.sharePrice = Number((p.sharePrice * 0.93).toFixed(2));
  p.priceHistory = [...p.priceHistory.slice(-11), p.sharePrice];
  p.insiderStakePct = Number((p.insiderStakePct * (oldShares / p.sharesOutstanding)).toFixed(1));
  p.boardApproval = clamp(p.boardApproval - 5, 10, 98);

  // Dilutes rival raiders too!
  for (const threat of next.threats) {
    threat.stakePct = Number((threat.stakePct * (oldShares / p.sharesOutstanding)).toFixed(2));
  }

  next.actionsLeft -= 1;
  pushNews(
    next,
    "market",
    `${p.ticker} completes ${formatMoneyM(raiseMillions)} secondary equity offering`,
    `Issued ${newShares.toFixed(1)}M new shares at ${formatPrice(offerPrice)}. War chest bolstered to ${formatMoneyM(p.cash)}.`,
    p.ticker,
  );

  return {
    state: next,
    ok: true,
    message: `Raised ${formatMoneyM(raiseMillions * 0.97)} via equity offering.`,
  };
}

export function togglePlayerPoisonPill(state: GameState): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  const next = cloneState(state);
  const p = next.player;

  if (p.defenses.poisonPill.active) {
    p.defenses.poisonPill.active = false;
    p.boardApproval = clamp(p.boardApproval + 7, 10, 98);
    next.actionsLeft -= 1;
    pushNews(
      next,
      "defense",
      `${p.ticker} board redeems Poison Pill to appease institutional shareholders`,
      `Governance score rises (+7% approval), though ${p.ticker} is now exposed to rapid hostile tenders.`,
      p.ticker,
    );
    return { state: next, ok: true, message: "Poison Pill redeemed (+7% board approval)." };
  }

  if (p.cash < 15) {
    return {
      state,
      ok: false,
      message: "Need $15M in legal fees to adopt a Shareholder Rights Plan.",
    };
  }

  p.cash = Number((p.cash - 15).toFixed(1));
  p.defenses.poisonPill = {
    active: true,
    triggerPct: 15,
    expiresQuarter: next.quarter + 6,
    deadHand: false,
  };
  p.boardApproval = clamp(p.boardApproval - 6, 10, 98);
  next.actionsLeft -= 1;

  pushNews(
    next,
    "defense",
    `${p.ticker} adopts 15% Poison Pill (Shareholder Rights Plan)`,
    `Any hostile raider crossing 15% without board consent faces massive flip-in dilution. Active through ${formatQuarter(p.defenses.poisonPill.expiresQuarter)}.`,
    p.ticker,
  );

  return { state: next, ok: true, message: "15% Poison Pill armed for 6 quarters." };
}

export function adoptStaggeredBoard(state: GameState): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  if (state.player.defenses.staggeredBoard) {
    return { state, ok: false, message: "Staggered Board is already active." };
  }
  if (state.player.boardApproval < 42) {
    return {
      state,
      ok: false,
      message: "Need at least 42% shareholder approval to pass a classified board charter.",
    };
  }
  if (state.player.cash < 25) {
    return { state, ok: false, message: "Need $25M for proxy solicitation & charter amendment." };
  }

  const next = cloneState(state);
  next.player.cash = Number((next.player.cash - 25).toFixed(1));
  next.player.defenses.staggeredBoard = true;
  next.player.boardApproval = clamp(next.player.boardApproval - 6, 10, 98);
  if (next.player.proxyFightAgainstUs) {
    next.player.proxyFightAgainstUs.roundsNeeded = 2;
  }
  next.actionsLeft -= 1;

  pushNews(
    next,
    "defense",
    `${next.player.ticker} enacts Staggered Board charter`,
    `Hostile activists must now win two consecutive proxy cycles to seize control of the board.`,
    next.player.ticker,
  );

  return {
    state: next,
    ok: true,
    message: "Staggered Board adopted (proxy fights require 2 rounds).",
  };
}

export function adoptGoldenParachute(state: GameState): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  if (state.player.defenses.goldenParachute) {
    return { state, ok: false, message: "Golden Parachutes are already installed." };
  }
  if (state.player.cash < 10) {
    return { state, ok: false, message: "Need $10M for compensation committee setup." };
  }

  const next = cloneState(state);
  next.player.cash = Number((next.player.cash - 10).toFixed(1));
  next.player.defenses.goldenParachute = true;
  next.player.boardApproval = clamp(next.player.boardApproval - 4, 10, 98);
  next.actionsLeft -= 1;

  pushNews(
    next,
    "defense",
    `${next.player.ticker} board approves Golden Parachute severance packages`,
    `Change-of-control payouts deter opportunistic raiders by raising acquisition costs.`,
    next.player.ticker,
  );

  return { state: next, ok: true, message: "Golden Parachutes installed." };
}

export function recruitWhiteSquire(state: GameState): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  if (state.player.defenses.whiteSquire.active) {
    return { state, ok: false, message: "You already have a White Squire blocking stake." };
  }

  const next = cloneState(state);
  const p = next.player;
  const oldShares = p.sharesOutstanding;
  const newShares = oldShares * 0.136; // ~12% post-money stake
  const issuePrice = p.sharePrice * 0.96;
  const cashRaised = newShares * issuePrice;

  p.sharesOutstanding = Number((oldShares + newShares).toFixed(2));
  p.cash = Number((p.cash + cashRaised).toFixed(1));
  p.defenses.whiteSquire = {
    active: true,
    partnerName: "Nordic Sovereign Wealth Fund",
    stakePct: 12,
  };
  p.boardApproval = clamp(p.boardApproval + 8, 10, 98);

  // Dilutes active raiders slightly and weakens any rival proxy fight
  for (const threat of next.threats) {
    threat.stakePct = Number((threat.stakePct * (oldShares / p.sharesOutstanding)).toFixed(2));
  }
  if (p.proxyFightAgainstUs) {
    p.proxyFightAgainstUs.supportPct = clamp(p.proxyFightAgainstUs.supportPct - 14, 5, 95);
  }

  next.actionsLeft -= 1;
  pushNews(
    next,
    "defense",
    `WHITE SQUIRE: Nordic Sovereign Fund takes 12% friendly stake in ${p.ticker}`,
    `Injected ${formatMoneyM(cashRaised)} cash into ${p.ticker} and locked up a loyal voting block against hostile activists.`,
    p.ticker,
  );

  return {
    state: next,
    ok: true,
    message: `White Squire invested ${formatMoneyM(cashRaised)} for a 12% friendly blocking stake.`,
  };
}

export function runRoadshowDefense(state: GameState): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  if (state.player.cash < 25) {
    return {
      state,
      ok: false,
      message: "Need $25M for proxy solicitors and institutional roadshow.",
    };
  }

  const next = cloneState(state);
  const p = next.player;
  p.cash = Number((p.cash - 25).toFixed(1));
  p.boardApproval = clamp(p.boardApproval + 11, 10, 98);

  if (p.proxyFightAgainstUs) {
    p.proxyFightAgainstUs.supportPct = clamp(p.proxyFightAgainstUs.supportPct - 18, 5, 95);
    p.proxyFightAgainstUs.issEndorsed = false;
  }

  next.actionsLeft -= 1;
  pushNews(
    next,
    "defense",
    `${p.ticker} rallies institutional funds in nationwide governance roadshow`,
    `Board approval jumped to ${p.boardApproval}%.${p.proxyFightAgainstUs ? ` Dissident proxy support dropped to ${p.proxyFightAgainstUs.supportPct}%.` : ""}`,
    p.ticker,
  );

  return {
    state: next,
    ok: true,
    message: `Roadshow lifted board approval to ${p.boardApproval}%.`,
  };
}

export function payGreenmailToRival(state: GameState, raiderId: string): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  const threat = state.threats.find((t) => t.raiderId === raiderId);
  if (!threat || threat.stakePct < 4) {
    return { state, ok: false, message: "Raider does not hold a significant stake to buy out." };
  }

  const mcap = getMarketCap(state.player.sharePrice, state.player.sharesOutstanding);
  const buyoutCost = mcap * (threat.stakePct / 100) * 1.18;
  if (state.player.cash - buyoutCost < 40) {
    return {
      state,
      ok: false,
      message: `Need ${formatMoneyM(buyoutCost)} cash (+$40M buffer) to buy out ${threat.raiderName} at an 18% greenmail premium.`,
    };
  }

  const next = cloneState(state);
  const nextThreat = next.threats.find((t) => t.raiderId === raiderId)!;
  const p = next.player;

  const retiredShares = p.sharesOutstanding * (nextThreat.stakePct / 100);
  p.cash = Number((p.cash - buyoutCost).toFixed(1));
  p.sharesOutstanding = Number(Math.max(10, p.sharesOutstanding - retiredShares).toFixed(2));
  p.sharesRetired = Number((p.sharesRetired + retiredShares).toFixed(2));
  p.totalBuybacksSpent = Number((p.totalBuybacksSpent + buyoutCost).toFixed(1));
  p.boardApproval = clamp(p.boardApproval - 5, 10, 98); // institutions dislike greenmail
  p.hostileBidsRepelled += 1;

  if (p.proxyFightAgainstUs && p.proxyFightAgainstUs.attackerName === nextThreat.raiderName) {
    p.proxyFightAgainstUs = null;
  }

  nextThreat.stakePct = 0;
  nextThreat.filed13D = false;
  nextThreat.tenderOfferPrice = null;
  nextThreat.tenderDeadlineQuarter = null;
  nextThreat.standstillUntilQuarter = next.quarter + 5;
  next.actionsLeft -= 1;

  pushNews(
    next,
    "defense",
    `GREENMAIL: ${p.ticker} pays ${formatMoneyM(buyoutCost)} to buy out ${nextThreat.raiderName}`,
    `Retired ${retiredShares.toFixed(1)}M shares and locked ${nextThreat.raiderName} into a 5-quarter standstill agreement.`,
    p.ticker,
  );

  return {
    state: next,
    ok: true,
    message: `Paid ${formatMoneyM(buyoutCost)} greenmail; raider neutralized for 5 quarters.`,
  };
}

export function launchPacManDefense(state: GameState): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  const titanThreat = state.threats.find((t) => t.raiderTicker === "TITN");
  const titanTarget = state.targets.find((t) => t.id === "titn" && t.status === "public");
  if (!titanThreat || !titanTarget || (titanThreat.stakePct < 5 && !titanThreat.tenderOfferPrice)) {
    return {
      state,
      ok: false,
      message:
        "Pac-Man Defense requires Titan Global (TITN) to be actively raiding your stock (5%+ or tender offer).",
    };
  }

  const toeholdPct = Math.min(9.5, Math.max(0, 14.5 - titanTarget.playerStakePct));
  const titanMcap = getMarketCap(titanTarget.sharePrice, titanTarget.sharesOutstanding);
  const cost = titanMcap * (toeholdPct / 100);
  if (state.player.cash - cost < 40) {
    return {
      state,
      ok: false,
      message: `Need ${formatMoneyM(cost)} cash to launch a ${toeholdPct.toFixed(1)}% Pac-Man counter-raid on TITN.`,
    };
  }

  const next = cloneState(state);
  const nextTitanTarget = next.targets.find((t) => t.id === "titn")!;
  const nextTitanThreat = next.threats.find((t) => t.raiderTicker === "TITN")!;

  next.player.cash = Number((next.player.cash - cost).toFixed(1));
  nextTitanTarget.playerStakePct = Number((nextTitanTarget.playerStakePct + toeholdPct).toFixed(2));
  nextTitanTarget.playerCostBasis = Number((nextTitanTarget.playerCostBasis + cost).toFixed(1));
  nextTitanTarget.filed13D = true;
  nextTitanTarget.boardApproval = clamp(nextTitanTarget.boardApproval - 16, 10, 95);
  nextTitanTarget.bearHug = {
    offerPrice: Number((nextTitanTarget.sharePrice * 1.28).toFixed(2)),
    premiumPct: 28,
    quarterMade: next.quarter,
  };
  nextTitanTarget.sharePrice = Number((nextTitanTarget.sharePrice * 1.09).toFixed(2));
  nextTitanTarget.priceHistory = [
    ...nextTitanTarget.priceHistory.slice(-11),
    nextTitanTarget.sharePrice,
  ];

  // Turning the tables rattles Titan and forces them to suspend their hostile tender offer!
  if (nextTitanThreat.tenderOfferPrice) {
    nextTitanThreat.tenderOfferPrice = null;
    nextTitanThreat.tenderDeadlineQuarter = null;
    next.player.hostileBidsRepelled += 1;
  }
  nextTitanThreat.aggression = Math.max(0.25, nextTitanThreat.aggression - 0.35);
  next.player.boardApproval = clamp(next.player.boardApproval + 9, 10, 98);
  next.player.sharePrice = Number((next.player.sharePrice * 1.06).toFixed(2));
  next.player.priceHistory = [...next.player.priceHistory.slice(-11), next.player.sharePrice];
  next.actionsLeft -= 1;

  pushNews(
    next,
    "defense",
    `PAC-MAN DEFENSE! ${next.player.ticker} counter-raids Titan Global (TITN) with ${formatPct(nextTitanTarget.playerStakePct)} stake!`,
    `Stunned by the counter-bid, Titan suspended its hostile tender for ${next.player.ticker} and scrambled to defend its own board.`,
    "TITN",
  );

  return {
    state: next,
    ok: true,
    message: `Pac-Man Defense deployed! Acquired ${toeholdPct.toFixed(1)}% of TITN and forced Titan onto the back foot.`,
  };
}

// ============================================================================
// OFFENSE / M&A TARGET ACTIONS
// ============================================================================

export function accumulateStake(state: GameState, targetId: string, addPct: number): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  const target = state.targets.find((t) => t.id === targetId && t.status === "public");
  if (!target)
    return { state, ok: false, message: "Target company is not available on the public market." };
  if (target.standstillUntilQuarter > state.quarter) {
    return {
      state,
      ok: false,
      message: `Standstill agreement bars buying ${target.ticker} until ${formatQuarter(target.standstillUntilQuarter)}.`,
    };
  }
  if (addPct < 1 || addPct > 30) {
    return { state, ok: false, message: "Open-market tranche must be between 1% and 30%." };
  }
  if (target.playerStakePct + addPct > 49) {
    return {
      state,
      ok: false,
      message: "To acquire control above 49%, launch a formal Tender Offer / LBO.",
    };
  }

  const mcap = getMarketCap(target.sharePrice, target.sharesOutstanding);
  const marketImpact = 1 + (addPct / 100) * 0.45;
  const cost = mcap * (addPct / 100) * marketImpact;
  if (state.player.cash - cost < 30) {
    return {
      state,
      ok: false,
      message: `Need ${formatMoneyM(cost)} cash (+$30M buffer). Raise debt or pick a smaller tranche.`,
    };
  }

  const next = cloneState(state);
  const nextTarget = next.targets.find((t) => t.id === targetId)!;

  next.player.cash = Number((next.player.cash - cost).toFixed(1));
  const wasBelow5 = nextTarget.playerStakePct < 5;
  nextTarget.playerStakePct = Number((nextTarget.playerStakePct + addPct).toFixed(2));
  nextTarget.playerCostBasis = Number((nextTarget.playerCostBasis + cost).toFixed(1));

  // Open market buying pushes the stock up
  const pricePop = wasBelow5 && nextTarget.playerStakePct >= 5 ? 1.09 : 1 + (addPct / 100) * 0.42;
  nextTarget.sharePrice = Number((nextTarget.sharePrice * pricePop).toFixed(2));
  nextTarget.priceHistory = [...nextTarget.priceHistory.slice(-11), nextTarget.sharePrice];

  // SEC Schedule 13D trigger at 5%
  if (wasBelow5 && nextTarget.playerStakePct >= 5) {
    nextTarget.filed13D = true;
    pushNews(
      next,
      "filing",
      `SCHEDULE 13D: ${next.player.ticker} discloses ${formatPct(nextTarget.playerStakePct)} stake in ${nextTarget.ticker}`,
      `Shares of ${nextTarget.name} popped on takeover speculation. Activist & Proxy Fight actions are now unlocked.`,
      nextTarget.ticker,
    );
  } else {
    pushNews(
      next,
      "market",
      `${next.player.ticker} lifts stake in ${nextTarget.ticker} to ${formatPct(nextTarget.playerStakePct)}`,
      `Spent ${formatMoneyM(cost)} on the open market. ${nextTarget.ticker} trades at ${formatPrice(nextTarget.sharePrice)}.`,
      nextTarget.ticker,
    );
  }

  // POISON PILL CHECK!
  if (
    nextTarget.defenses.poisonPill.active &&
    nextTarget.playerStakePct > nextTarget.defenses.poisonPill.triggerPct
  ) {
    triggerPoisonPillDilution(
      next,
      nextTarget,
      `${next.player.ticker} breached ${nextTarget.ticker}'s ${nextTarget.defenses.poisonPill.triggerPct}% Poison Pill threshold!`,
    );
  }

  next.actionsLeft -= 1;
  return {
    state: next,
    ok: true,
    message: `Acquired ${addPct.toFixed(1)}% of ${nextTarget.ticker} for ${formatMoneyM(cost)}.`,
  };
}

export function sellStake(state: GameState, targetId: string, sellPct: number): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  const target = state.targets.find((t) => t.id === targetId && t.status === "public");
  if (!target || target.playerStakePct <= 0) {
    return { state, ok: false, message: "You hold no stake in this company." };
  }

  const actualSell = Math.min(sellPct, target.playerStakePct);
  const mcap = getMarketCap(target.sharePrice, target.sharesOutstanding);
  const discount = 1 - (actualSell / 100) * 0.35;
  const proceeds = mcap * (actualSell / 100) * discount;

  const next = cloneState(state);
  const nextTarget = next.targets.find((t) => t.id === targetId)!;
  const soldFraction = actualSell / nextTarget.playerStakePct;
  const realizedCost = nextTarget.playerCostBasis * soldFraction;
  const pnl = proceeds - realizedCost;

  next.player.cash = Number((next.player.cash + proceeds).toFixed(1));
  nextTarget.playerStakePct = Number(
    Math.max(0, nextTarget.playerStakePct - actualSell).toFixed(2),
  );
  nextTarget.playerCostBasis = Number(
    Math.max(0, nextTarget.playerCostBasis - realizedCost).toFixed(1),
  );
  nextTarget.sharePrice = Number(
    (nextTarget.sharePrice * (1 - (actualSell / 100) * 0.3)).toFixed(2),
  );
  nextTarget.priceHistory = [...nextTarget.priceHistory.slice(-11), nextTarget.sharePrice];

  if (nextTarget.playerStakePct < 5) {
    nextTarget.proxyFight = null;
  }

  next.actionsLeft -= 1;
  pushNews(
    next,
    "market",
    `${next.player.ticker} sells ${actualSell.toFixed(1)}% of ${nextTarget.ticker} for ${formatMoneyM(proceeds)}`,
    `Realized ${pnl >= 0 ? "gain" : "loss"} of ${formatMoneyM(pnl)}. Remaining stake: ${formatPct(nextTarget.playerStakePct)}.`,
    nextTarget.ticker,
  );

  return {
    state: next,
    ok: true,
    message: `Sold ${actualSell.toFixed(1)}% for ${formatMoneyM(proceeds)} (${pnl >= 0 ? "+" : ""}${formatMoneyM(pnl)} P&L).`,
  };
}

export function sendActivistLetter(state: GameState, targetId: string): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  const target = state.targets.find((t) => t.id === targetId && t.status === "public");
  if (!target || target.playerStakePct < 5) {
    return {
      state,
      ok: false,
      message: "Must hold a 5%+ Schedule 13D stake to launch an activist campaign.",
    };
  }
  if (target.activistLetterSent) {
    return {
      state,
      ok: false,
      message: "You have already published an activist campaign letter on this board.",
    };
  }
  if (state.player.cash < 15) {
    return { state, ok: false, message: "Need $15M for activist whitepaper & PR blitz." };
  }

  const next = cloneState(state);
  const nextTarget = next.targets.find((t) => t.id === targetId)!;

  next.player.cash = Number((next.player.cash - 15).toFixed(1));
  nextTarget.activistLetterSent = true;
  nextTarget.boardApproval = clamp(nextTarget.boardApproval - 14, 10, 95);
  nextTarget.sharePrice = Number((nextTarget.sharePrice * 1.07).toFixed(2));
  nextTarget.priceHistory = [...nextTarget.priceHistory.slice(-11), nextTarget.sharePrice];
  if (nextTarget.proxyFight) {
    nextTarget.proxyFight.supportPct = clamp(nextTarget.proxyFight.supportPct + 14, 5, 95);
  }
  next.actionsLeft -= 1;

  pushNews(
    next,
    "filing",
    `ACTIVIST BLITZ: ${next.player.ticker} slams ${nextTarget.ticker} board in scathing open letter`,
    `Stock jumped +7% to ${formatPrice(nextTarget.sharePrice)}. Institutional confidence in ${nextTarget.ticker} management fell to ${nextTarget.boardApproval}%.`,
    nextTarget.ticker,
  );

  return {
    state: next,
    ok: true,
    message: `Activist letter cut ${nextTarget.ticker} board approval to ${nextTarget.boardApproval}% (+7% stock pop).`,
  };
}

export function demandGreenmail(state: GameState, targetId: string): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  const target = state.targets.find((t) => t.id === targetId && t.status === "public");
  if (!target || target.playerStakePct < 9) {
    return {
      state,
      ok: false,
      message: "Need at least a 9% threatening stake to extract Greenmail.",
    };
  }
  if (target.cash < 150) {
    return {
      state,
      ok: false,
      message: `${target.ticker} does not have enough cash on hand to pay greenmail.`,
    };
  }

  const next = cloneState(state);
  const nextTarget = next.targets.find((t) => t.id === targetId)!;
  const r = nextRand(next.seed);
  next.seed = r.nextSeed;

  const acceptChance = clamp(
    0.45 +
      (nextTarget.playerStakePct - 9) * 0.05 +
      (nextTarget.boardApproval < 55 ? 0.2 : 0) +
      (nextTarget.defenses.poisonPill.active ? -0.1 : 0.12),
    0.2,
    0.92,
  );

  next.actionsLeft -= 1;

  if (r.value <= acceptChance) {
    const mcap = getMarketCap(nextTarget.sharePrice, nextTarget.sharesOutstanding);
    const payout = Math.min(
      nextTarget.cash * 0.85,
      mcap * (nextTarget.playerStakePct / 100) * 1.21,
    );
    const pnl = payout - nextTarget.playerCostBasis;

    next.player.cash = Number((next.player.cash + payout).toFixed(1));
    nextTarget.cash = Number(Math.max(40, nextTarget.cash - payout).toFixed(1));
    const retired = nextTarget.sharesOutstanding * (nextTarget.playerStakePct / 100);
    nextTarget.sharesOutstanding = Number(
      Math.max(10, nextTarget.sharesOutstanding - retired).toFixed(2),
    );
    nextTarget.playerStakePct = 0;
    nextTarget.playerCostBasis = 0;
    nextTarget.proxyFight = null;
    nextTarget.standstillUntilQuarter = next.quarter + 4;

    pushNews(
      next,
      "deal",
      `GREENMAIL PAYDAY! ${nextTarget.ticker} pays ${next.player.ticker} ${formatMoneyM(payout)} to walk away`,
      `Net profit of ${formatMoneyM(pnl)}! ${next.player.ticker} signed a 4-quarter standstill on ${nextTarget.ticker}.`,
      nextTarget.ticker,
    );

    return {
      state: checkVictoryOrDefeat(next),
      ok: true,
      message: `Greenmail accepted! Pocketed ${formatMoneyM(payout)} (${pnl >= 0 ? "+" : ""}${formatMoneyM(pnl)} profit).`,
    };
  }

  nextTarget.boardApproval = clamp(nextTarget.boardApproval - 6, 10, 95);
  pushNews(
    next,
    "defense",
    `${nextTarget.ticker} rejects ${next.player.ticker}'s greenmail demand`,
    `Management refused to pay off the raider, daring ${next.player.ticker} to launch a full proxy fight.`,
    nextTarget.ticker,
  );

  return {
    state: next,
    ok: true,
    message: `${nextTarget.ticker} refused greenmail (-6% board approval).`,
  };
}

export function sendBearHug(state: GameState, targetId: string, premiumPct: number): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  const target = state.targets.find((t) => t.id === targetId && t.status === "public");
  if (!target) return { state, ok: false, message: "Target not available." };
  if (state.player.cash < 10)
    return { state, ok: false, message: "Need $10M for M&A banker & legal letter." };

  const clampedPremium = clamp(premiumPct, 20, 45);
  const next = cloneState(state);
  const nextTarget = next.targets.find((t) => t.id === targetId)!;

  const offerPrice = Number((nextTarget.sharePrice * (1 + clampedPremium / 100)).toFixed(2));
  next.player.cash = Number((next.player.cash - 10).toFixed(1));
  nextTarget.bearHug = {
    offerPrice,
    premiumPct: clampedPremium,
    quarterMade: next.quarter,
  };
  nextTarget.boardApproval = clamp(
    nextTarget.boardApproval - Math.round(clampedPremium * 0.35),
    10,
    95,
  );
  nextTarget.sharePrice = Number((nextTarget.sharePrice * (1 + clampedPremium * 0.003)).toFixed(2));
  nextTarget.priceHistory = [...nextTarget.priceHistory.slice(-11), nextTarget.sharePrice];

  if (nextTarget.proxyFight) {
    nextTarget.proxyFight.supportPct = clamp(nextTarget.proxyFight.supportPct + 14, 5, 95);
  }

  // If the offer is rich (>=35%) and board is weak, the board may waive their Poison Pill to fulfill Revlon duties!
  let pillWaived = false;
  if (
    nextTarget.defenses.poisonPill.active &&
    !nextTarget.defenses.poisonPill.deadHand &&
    clampedPremium >= 35 &&
    nextTarget.boardApproval < 45
  ) {
    nextTarget.defenses.poisonPill.active = false;
    next.player.pillsDefeated += 1;
    pillWaived = true;
  }

  next.actionsLeft -= 1;

  pushNews(
    next,
    "deal",
    `BEAR HUG: ${next.player.ticker} publicly bids ${formatPrice(offerPrice)} (+${clampedPremium}%) for ${nextTarget.ticker}`,
    pillWaived
      ? `Under intense Revlon fiduciary pressure, ${nextTarget.ticker}'s board WAIVED its Poison Pill to engage in talks!`
      : `Fiduciary pressure spikes! Delaware Court & Proxy Fight odds against ${nextTarget.ticker} jumped dramatically.`,
    nextTarget.ticker,
  );

  return {
    state: next,
    ok: true,
    message: pillWaived
      ? `Bear Hug forced ${nextTarget.ticker} to WAIVE its Poison Pill!`
      : `Bear Hug at ${formatPrice(offerPrice)} (+${clampedPremium}%) rattled the board.`,
  };
}

export function launchOrEscalateProxyFight(
  state: GameState,
  targetId: string,
  spendMillions: number,
): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  const target = state.targets.find((t) => t.id === targetId && t.status === "public");
  if (!target) return { state, ok: false, message: "Target unavailable." };
  if (target.playerStakePct < 5) {
    return {
      state,
      ok: false,
      message: "Need at least a 5% Schedule 13D stake to nominate a dissident board slate.",
    };
  }
  const spend = clamp(spendMillions, 25, 90);
  if (state.player.cash < spend + 20) {
    return { state, ok: false, message: `Need ${formatMoneyM(spend)} war chest (+$20M buffer).` };
  }

  const next = cloneState(state);
  const nextTarget = next.targets.find((t) => t.id === targetId)!;
  const r = nextRand(next.seed);
  next.seed = r.nextSeed;

  next.player.cash = Number((next.player.cash - spend).toFixed(1));
  next.actionsLeft -= 1;

  const spendBoost = (spend / 30) * 10; // $30M -> +10%, $90M -> +30%
  const issRoll = r.value < (100 - nextTarget.boardApproval) / 100 + (nextTarget.bearHug ? 0.2 : 0);

  if (!nextTarget.proxyFight) {
    const baseSupport =
      18 +
      nextTarget.playerStakePct * 1.15 +
      (65 - nextTarget.boardApproval) * 0.55 +
      (nextTarget.activistLetterSent ? 9 : 0) +
      (nextTarget.bearHug ? 12 : 0) +
      spendBoost +
      (issRoll ? 11 : 0);

    nextTarget.proxyFight = {
      active: true,
      attackerName: next.player.ticker,
      supportPct: Math.round(clamp(baseSupport, 18, 86)),
      roundsWon: 0,
      roundsNeeded: nextTarget.defenses.staggeredBoard ? 2 : 1,
      issEndorsed: issRoll,
    };

    pushNews(
      next,
      "filing",
      `PROXY FIGHT: ${next.player.ticker} nominates rival board slate at ${nextTarget.ticker}`,
      `Polling at ${nextTarget.proxyFight.supportPct}% institutional support${issRoll ? " with ISS endorsement!" : "."} Vote resolves at quarter close (${nextTarget.proxyFight.roundsNeeded} cycle${nextTarget.proxyFight.roundsNeeded > 1 ? "s" : ""} needed).`,
      nextTarget.ticker,
    );

    return {
      state: next,
      ok: true,
      message: `Proxy Fight launched at ${nextTarget.proxyFight.supportPct}% support${issRoll ? " (ISS backed!)" : ""}.`,
    };
  }

  // Escalate existing proxy fight
  const added = Math.round(
    spendBoost * 0.9 + (issRoll && !nextTarget.proxyFight.issEndorsed ? 10 : 4),
  );
  nextTarget.proxyFight.supportPct = Math.round(
    clamp(nextTarget.proxyFight.supportPct + added, 10, 94),
  );
  if (issRoll) nextTarget.proxyFight.issEndorsed = true;

  pushNews(
    next,
    "filing",
    `${next.player.ticker} pours ${formatMoneyM(spend)} into ${nextTarget.ticker} proxy blitz`,
    `Dissident slate climbs to ${nextTarget.proxyFight.supportPct}% institutional backing.`,
    nextTarget.ticker,
  );

  return {
    state: next,
    ok: true,
    message: `Proxy support surged to ${nextTarget.proxyFight.supportPct}%.`,
  };
}

export function challengePillInCourt(state: GameState, targetId: string): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  const target = state.targets.find((t) => t.id === targetId && t.status === "public");
  if (!target || !target.defenses.poisonPill.active) {
    return {
      state,
      ok: false,
      message: "Target does not have an active Poison Pill to challenge.",
    };
  }
  if (target.courtChallengedQuarter && state.quarter - target.courtChallengedQuarter < 2) {
    return {
      state,
      ok: false,
      message: "Delaware Chancery Court just ruled on this pill — wait 1 quarter before appealing.",
    };
  }
  if (state.player.cash < 20) {
    return { state, ok: false, message: "Need $20M for expedited Delaware Chancery litigation." };
  }

  const next = cloneState(state);
  const nextTarget = next.targets.find((t) => t.id === targetId)!;
  const r = nextRand(next.seed);
  next.seed = r.nextSeed;

  next.player.cash = Number((next.player.cash - 20).toFixed(1));
  nextTarget.courtChallengedQuarter = next.quarter;
  next.actionsLeft -= 1;

  // Unocal / Revlon judicial probability
  const winProb = clamp(
    0.34 +
      (nextTarget.defenses.poisonPill.deadHand ? 0.34 : 0) +
      (nextTarget.bearHug ? 0.22 : 0) +
      (nextTarget.boardApproval < 45 ? 0.14 : 0) +
      (nextTarget.playerStakePct >= 5 ? 0.08 : 0),
    0.2,
    0.92,
  );

  if (r.value <= winProb) {
    nextTarget.defenses.poisonPill.active = false;
    nextTarget.defenses.poisonPill.deadHand = false;
    nextTarget.boardApproval = clamp(nextTarget.boardApproval - 10, 10, 95);
    next.player.pillsDefeated += 1;

    pushNews(
      next,
      "defense",
      `COURT VICTORY! Delaware Chancery STRIKES DOWN ${nextTarget.ticker}'s Poison Pill!`,
      `The Chancellor ruled the rights plan violated Unocal fiduciary duties. ${nextTarget.ticker} is now wide open for a Tender Offer!`,
      nextTarget.ticker,
    );

    return {
      state: next,
      ok: true,
      message: `Delaware Court VOIDED ${nextTarget.ticker}'s Poison Pill! You can now tender freely.`,
    };
  }

  pushNews(
    next,
    "defense",
    `Delaware Chancery upholds ${nextTarget.ticker}'s Poison Pill for now`,
    `Court deferred to the Business Judgment Rule. Send a richer Bear Hug or win a Proxy Fight to dismantle the pill.`,
    nextTarget.ticker,
  );

  return {
    state: next,
    ok: true,
    message: `Court upheld the pill (win odds were ${Math.round(winProb * 100)}%). Try a Bear Hug or Proxy Fight!`,
  };
}

export function executeAcquisition(
  state: GameState,
  targetId: string,
  offerPremiumPct: number,
  debtFinancingPct: number,
  postMergerMode: "absorbed" | "stripped",
): ActionResult {
  const guard = requireAction(state);
  if (guard) return guard;

  const target = state.targets.find((t) => t.id === targetId && t.status === "public");
  if (!target) return { state, ok: false, message: "Target is not available for acquisition." };
  if (target.standstillUntilQuarter > state.quarter) {
    return {
      state,
      ok: false,
      message: `Standstill blocks any bid for ${target.ticker} until ${formatQuarter(target.standstillUntilQuarter)}.`,
    };
  }

  const preview = previewAcquisition(state, target, offerPremiumPct, debtFinancingPct);

  const next = cloneState(state);
  const nextTarget = next.targets.find((t) => t.id === targetId)!;

  // Check Poison Pill FIRST!
  if (preview.pillBlocksHostile) {
    next.actionsLeft -= 1;
    // Hostile tender slammed straight into an armed Poison Pill!
    if (nextTarget.playerStakePct > 0) {
      triggerPoisonPillDilution(
        next,
        nextTarget,
        `${next.player.ticker} tried to force a hostile tender offer through ${nextTarget.ticker}'s armed Poison Pill!`,
      );
    } else {
      next.player.cash = Number(Math.max(0, next.player.cash - 35).toFixed(1));
      pushNews(
        next,
        "defense",
        `HOSTILE TENDER BLOCKED: ${nextTarget.ticker}'s Poison Pill repels ${next.player.ticker}`,
        `Wasted $35M in broken-deal legal fees. Dismantle the pill via Proxy Fight or Delaware Court before tendering.`,
        nextTarget.ticker,
      );
    }
    return {
      state: next,
      ok: false,
      message: `Poison Pill blocked the hostile tender! Dismantle the pill first via Proxy Fight or Court Challenge.`,
    };
  }

  if (!preview.canAffordCash) {
    return {
      state,
      ok: false,
      message: `Insufficient cash. Need ${formatMoneyM(preview.cashNeeded)}, have ${formatMoneyM(state.player.cash)}. Increase LBO debt or issue Senior Notes.`,
    };
  }
  if (!preview.withinLeverageLimit) {
    return {
      state,
      ok: false,
      message: `Combined LBO leverage (${preview.postMergerLeverage.toFixed(1)}x) exceeds 5.5x bank syndication limit.`,
    };
  }

  const p = next.player;

  if (preview.friendlyNegotiationPossible) {
    nextTarget.defenses.poisonPill.active = false;
    p.pillsDefeated += 1;
  }

  nextTarget.status = "acquired_by_player";
  const acquiredEbitda = Number(
    (nextTarget.quarterlyEbitda * (1 + nextTarget.synergyBonusPct)).toFixed(1),
  );

  // If we acquired Titan Global, neutralize its threat on us permanently!
  if (nextTarget.id === "titn") {
    const titanThreat = next.threats.find((t) => t.raiderId === "titn");
    if (titanThreat) {
      titanThreat.stakePct = 0;
      titanThreat.tenderOfferPrice = null;
      titanThreat.tenderDeadlineQuarter = null;
      titanThreat.filed13D = false;
      titanThreat.standstillUntilQuarter = 999;
    }
  }

  if (postMergerMode === "absorbed") {
    p.cash = Number(Math.max(0, p.cash - preview.cashNeeded + nextTarget.cash).toFixed(1));
    p.debt = Number((p.debt + preview.lboDebtAdded + nextTarget.debt).toFixed(1));
    p.quarterlyEbitda = Number((p.quarterlyEbitda + acquiredEbitda).toFixed(1));
    p.sharePrice = Number((p.sharePrice * 1.11).toFixed(2));
    p.priceHistory = [...p.priceHistory.slice(-11), p.sharePrice];
    p.boardApproval = clamp(p.boardApproval + 7, 10, 98);

    p.subsidiaries.push({
      id: nextTarget.id,
      ticker: nextTarget.ticker,
      name: nextTarget.name,
      sector: nextTarget.sector,
      acquiredQuarter: next.quarter,
      purchasePriceTotal: Number(preview.totalEquityValue.toFixed(1)),
      quarterlyEbitdaAdded: acquiredEbitda,
      mode: "absorbed",
    });

    pushNews(
      next,
      "deal",
      `MEGA-DEAL CLOSED: ${p.ticker} acquires ${nextTarget.name} (${nextTarget.ticker}) for ${formatMoneyM(preview.totalEquityValue)}!`,
      `Absorbed into conglomerate with +${formatMoneyM(acquiredEbitda)}/qtr synergistic EBITDA. ${p.ticker} surged +11% to ${formatPrice(p.sharePrice)}.`,
      nextTarget.ticker,
    );
  } else {
    // Asset-strip / corporate raider breakup flip
    const targetPurchaseEv = preview.totalEquityValue + nextTarget.debt - nextTarget.cash;
    const breakupProceeds = targetPurchaseEv * 1.24 + nextTarget.cash;
    const cashAfterOutlay = p.cash - preview.cashNeeded;
    const netProceedsAfterDebt = breakupProceeds - preview.lboDebtAdded - nextTarget.debt;
    p.cash = Number(Math.max(0, cashAfterOutlay + netProceedsAfterDebt).toFixed(1));
    p.sharePrice = Number((p.sharePrice * 1.05).toFixed(2));
    p.priceHistory = [...p.priceHistory.slice(-11), p.sharePrice];

    p.subsidiaries.push({
      id: nextTarget.id,
      ticker: nextTarget.ticker,
      name: nextTarget.name,
      sector: nextTarget.sector,
      acquiredQuarter: next.quarter,
      purchasePriceTotal: Number(preview.totalEquityValue.toFixed(1)),
      quarterlyEbitdaAdded: 0,
      mode: "stripped",
    });

    pushNews(
      next,
      "deal",
      `LBO BREAKUP FLIP: ${p.ticker} takes ${nextTarget.ticker} private and strips divisions for ${formatMoneyM(breakupProceeds)}!`,
      `Paid off all LBO debt and boosted ${p.ticker}'s cash war chest to ${formatMoneyM(p.cash)}.`,
      nextTarget.ticker,
    );
  }

  next.actionsLeft -= 1;
  return {
    state: checkVictoryOrDefeat(next),
    ok: true,
    message:
      postMergerMode === "absorbed"
        ? `Acquired & absorbed ${nextTarget.name}! +${formatMoneyM(acquiredEbitda)}/qtr EBITDA.`
        : `Acquired & stripped ${nextTarget.name}! War chest now ${formatMoneyM(p.cash)}.`,
  };
}

// ============================================================================
// QUARTER CLOSE, MARKET REPRICING, PROXY RESOLUTION & RIVAL AI
// ============================================================================

function repriceCompany(
  sharePrice: number,
  sharesOutstanding: number,
  quarterlyEbitda: number,
  debt: number,
  cash: number,
  baseMultiple: number,
  macro: MacroRegime,
  noise: number,
): number {
  const macroMult =
    macro === "M&A Boom"
      ? 1.07
      : macro === "Steady Growth"
        ? 1.0
        : macro === "Rate Hike"
          ? 0.94
          : 0.87;
  const intrinsicEv = quarterlyEbitda * 4 * baseMultiple * macroMult;
  const intrinsicEquity = Math.max(sharesOutstanding * 4, intrinsicEv - debt + cash);
  const targetPrice = intrinsicEquity / Math.max(1, sharesOutstanding);
  // Smooth convergence (30%) + modest market noise (-5%..+5%)
  const blended = sharePrice * 0.72 + targetPrice * 0.28;
  const nextPrice = blended * (1 + (noise - 0.5) * 0.1);
  return Number(Math.max(4, nextPrice).toFixed(2));
}

export function endQuarter(state: GameState): GameState {
  if (state.outcome !== "playing" && !state.endlessMode) return state;

  const next = cloneState(state);
  next.quarter += 1;
  next.actionsLeft = next.maxActionsPerQuarter;

  const p = next.player;

  // 1. Macro Regime Evolution (every 3 quarters chance to shift)
  if (next.quarter % 3 === 0) {
    const rMacro = nextRand(next.seed);
    next.seed = rMacro.nextSeed;
    const regimes: { name: MacroRegime; rate: number }[] = [
      { name: "M&A Boom", rate: 4.25 },
      { name: "Steady Growth", rate: 4.75 },
      { name: "Rate Hike", rate: 5.75 },
      { name: "Credit Crunch", rate: 6.5 },
    ];
    const fallbackRegime: { name: MacroRegime; rate: number } = {
      name: "Steady Growth",
      rate: 4.75,
    };
    const picked = regimes[Math.floor(rMacro.value * regimes.length)] ?? fallbackRegime;
    if (picked.name !== next.macro) {
      next.macro = picked.name;
      next.baseRatePct = picked.rate;
      pushNews(
        next,
        "market",
        `MACRO SHIFT: Markets enter ${picked.name} (Fed funds ${picked.rate.toFixed(2)}%)`,
        picked.name === "M&A Boom"
          ? "Multiples expand and cheap LBO credit fuels Wall Street dealmaking."
          : picked.name === "Credit Crunch"
            ? "Debt spreads widen and multiples compress — cash-rich balance sheets are king."
            : "Valuation multiples adjust to new interest rate expectations.",
      );
    }
  }

  // 2. Player Quarterly Earnings & Cash Flow
  const qni = getQuarterlyNetIncome(p.quarterlyEbitda, p.debt, next.baseRatePct);
  p.cash = Number((p.cash + qni).toFixed(1));
  // Small organic EBITDA drift (+1.5% in boom/growth, -0.5% in crunch)
  const organicGrowth =
    next.macro === "M&A Boom"
      ? 1.02
      : next.macro === "Steady Growth"
        ? 1.012
        : next.macro === "Rate Hike"
          ? 1.0
          : 0.99;
  p.quarterlyEbitda = Number((p.quarterlyEbitda * organicGrowth).toFixed(1));

  // Expire player's poison pill if past expiry
  if (p.defenses.poisonPill.active && next.quarter >= p.defenses.poisonPill.expiresQuarter) {
    p.defenses.poisonPill.active = false;
    pushNews(
      next,
      "defense",
      `${p.ticker}'s Poison Pill sunset clause expired`,
      `Your Shareholder Rights Plan has lapsed. Re-adopt it if hostile raiders are circling.`,
      p.ticker,
    );
  }

  // Reprice player stock
  const rPlayerPrice = nextRand(next.seed);
  next.seed = rPlayerPrice.nextSeed;
  p.sharePrice = repriceCompany(
    p.sharePrice,
    p.sharesOutstanding,
    p.quarterlyEbitda,
    p.debt,
    p.cash,
    p.baseMultiple,
    next.macro,
    rPlayerPrice.value,
  );
  p.priceHistory = [...p.priceHistory.slice(-11), p.sharePrice];

  // 3. Process Public Targets (Earnings, Repricing, Proxy Fights, Defensive AI)
  for (const t of next.targets) {
    if (t.status !== "public") continue;

    // Target earnings
    const tNet = getQuarterlyNetIncome(t.quarterlyEbitda, t.debt, next.baseRatePct);
    t.cash = Number(Math.max(20, t.cash + tNet * 0.75).toFixed(1));

    // Expire target pill if expired
    if (t.defenses.poisonPill.active && next.quarter >= t.defenses.poisonPill.expiresQuarter) {
      t.defenses.poisonPill.active = false;
      pushNews(
        next,
        "defense",
        `${t.ticker}'s Poison Pill expired without renewal`,
        `${t.name} is temporarily unprotected against hostile tender offers.`,
        t.ticker,
      );
    }

    // Reprice target
    const rT = nextRand(next.seed);
    next.seed = rT.nextSeed;
    t.sharePrice = repriceCompany(
      t.sharePrice,
      t.sharesOutstanding,
      t.quarterlyEbitda,
      t.debt,
      t.cash,
      t.baseMultiple,
      next.macro,
      rT.value,
    );
    t.priceHistory = [...t.priceHistory.slice(-11), t.sharePrice];

    // Target board reactive defense: if player accumulated >= 7% and no pill yet, board may arm a pill!
    if (
      t.playerStakePct >= 7 &&
      !t.defenses.poisonPill.active &&
      !t.proxyFight &&
      t.pillTriggeredCount === 0
    ) {
      const rDef = nextRand(next.seed);
      next.seed = rDef.nextSeed;
      if (rDef.value < 0.55) {
        t.defenses.poisonPill = {
          active: true,
          triggerPct: 15,
          expiresQuarter: next.quarter + 6,
          deadHand: false,
        };
        pushNews(
          next,
          "defense",
          `ALERT: ${t.ticker} board panics and adopts 15% Poison Pill!`,
          `Spooked by ${p.ticker}'s ${formatPct(t.playerStakePct)} stake, ${t.name} armed a Shareholder Rights Plan. Crack it via Proxy Fight or Delaware Chancery Court.`,
          t.ticker,
        );
      }
    }

    // Resolve Player's Proxy Fight against Target
    if (t.proxyFight && t.proxyFight.active) {
      const rVote = nextRand(next.seed);
      next.seed = rVote.nextSeed;
      const swing = (rVote.value - 0.45) * 10;
      const finalVote = clamp(t.proxyFight.supportPct + swing, 15, 95);

      if (finalVote >= 50) {
        t.proxyFight.roundsWon += 1;
        if (t.proxyFight.roundsWon >= t.proxyFight.roundsNeeded) {
          // VICTORY IN PROXY FIGHT! Dismantle defenses!
          const hadPill = t.defenses.poisonPill.active;
          t.defenses.poisonPill.active = false;
          t.defenses.poisonPill.deadHand = false;
          t.defenses.staggeredBoard = false;
          t.boardApproval = 22;
          t.proxyFight = null;
          if (hadPill) p.pillsDefeated += 1;

          pushNews(
            next,
            "deal",
            `PROXY LANDSLIDE! ${p.ticker} wins ${t.ticker} board vote (${finalVote.toFixed(1)}%) & REDEEMS POISON PILL!`,
            `Your dissident directors took control of ${t.name} and dismantled all anti-takeover barriers. Clear to launch a Tender Offer!`,
            t.ticker,
          );
        } else {
          // Won round 1 of 2 on a staggered board
          t.proxyFight.supportPct = Math.round(clamp(t.proxyFight.supportPct + 6, 40, 90));
          pushNews(
            next,
            "filing",
            `${p.ticker} wins Round 1 of ${t.ticker} Staggered Board proxy vote (${finalVote.toFixed(1)}%)`,
            `One more proxy cycle needed to seize a board majority and strip ${t.ticker}'s Poison Pill.`,
            t.ticker,
          );
        }
      } else {
        // Narrowly lost vote — fight stays alive if >= 40%, otherwise collapses
        if (finalVote >= 40) {
          t.proxyFight.supportPct = Math.round(finalVote);
          pushNews(
            next,
            "defense",
            `${t.ticker} incumbents survive proxy vote (${(100 - finalVote).toFixed(1)}% vs ${finalVote.toFixed(1)}%)`,
            `Fight stays alive — deploy more war chest or send a Bear Hug to flip institutional swing votes next quarter.`,
            t.ticker,
          );
        } else {
          t.proxyFight = null;
          pushNews(
            next,
            "defense",
            `${t.ticker} defeats ${p.ticker}'s proxy slate (${finalVote.toFixed(1)}% support)`,
            `Shareholders sided with management. Regroup with an activist letter or richer Bear Hug.`,
            t.ticker,
          );
        }
      }
    }
  }

  // 4. Resolve Rival Proxy Fight AGAINST Player
  if (p.proxyFightAgainstUs && p.proxyFightAgainstUs.active) {
    const rOurVote = nextRand(next.seed);
    next.seed = rOurVote.nextSeed;
    const whiteSquireBlock = p.defenses.whiteSquire.active ? 10 : 0;
    const mgmtAdvantage =
      (p.boardApproval - 50) * 0.4 + p.insiderStakePct * 0.45 + whiteSquireBlock;
    const raiderFinalVote = clamp(
      p.proxyFightAgainstUs.supportPct - mgmtAdvantage * 0.35 + (rOurVote.value - 0.5) * 10,
      10,
      92,
    );

    if (raiderFinalVote >= 50) {
      p.proxyFightAgainstUs.roundsWon += 1;
      if (p.proxyFightAgainstUs.roundsWon >= p.proxyFightAgainstUs.roundsNeeded) {
        // Raider won our board -> strips our Poison Pill and can force takeover or oust us!
        if (p.defenses.poisonPill.active) {
          p.defenses.poisonPill.active = false;
          p.proxyFightAgainstUs = null;
          p.boardApproval = clamp(p.boardApproval - 15, 10, 95);
          pushNews(
            next,
            "threat",
            `BOARDROOM COUP: Activists win ${p.ticker} proxy vote (${raiderFinalVote.toFixed(1)}%) and REDEEM YOUR POISON PILL!`,
            `Your Poison Pill has been dismantled! Execute buybacks, pay greenmail, or bring in a White Squire fast before a tender offer closes!`,
            p.ticker,
          );
        } else {
          next.outcome = "ousted";
          next.outcomeReason = `${p.proxyFightAgainstUs.attackerName} won ${raiderFinalVote.toFixed(1)}% of institutional votes in a hostile proxy fight and ousted you as CEO of ${p.name}.`;
          pushNews(
            next,
            "threat",
            `OUSTED: ${p.proxyFightAgainstUs.attackerName} wins proxy vote and removes ${p.ticker} CEO`,
            next.outcomeReason,
            p.ticker,
          );
        }
      } else {
        pushNews(
          next,
          "threat",
          `STAGGERED BOARD SAVES YOU: ${p.proxyFightAgainstUs.attackerName} won Round 1 (${raiderFinalVote.toFixed(1)}%)`,
          `Your classified board bought you 1 more quarter! Run a Roadshow, buy back shares, or recruit a White Squire!`,
          p.ticker,
        );
      }
    } else {
      const defeatedName = p.proxyFightAgainstUs.attackerName;
      p.proxyFightAgainstUs = null;
      p.hostileBidsRepelled += 1;
      p.boardApproval = clamp(p.boardApproval + 8, 10, 98);
      pushNews(
        next,
        "defense",
        `BOARDROOM VICTORY! ${p.ticker} defeats ${defeatedName}'s proxy fight (${(100 - raiderFinalVote).toFixed(1)}% in favor of management)`,
        `Institutions backed your leadership! ${defeatedName}'s slate was crushed.`,
        p.ticker,
      );
    }
  }

  // 5. Rival AI Raiders Act Against Player
  if (next.outcome === "playing" || next.endlessMode) {
    const playerEvMult = getPlayerEvEbitda(p);
    const playerVulnerability =
      (playerEvMult < 8.5 ? 0.25 : 0) +
      (p.cash > 1200 ? 0.15 : 0) +
      (p.boardApproval < 58 ? 0.2 : 0) -
      (p.defenses.poisonPill.active ? 0.12 : 0) -
      (p.defenses.whiteSquire.active ? 0.15 : 0);

    for (const threat of next.threats) {
      if (threat.standstillUntilQuarter > next.quarter) continue;
      // Skip Titan if player already acquired Titan!
      if (threat.raiderId === "titn") {
        const titanObj = next.targets.find((t) => t.id === "titn");
        if (titanObj && titanObj.status !== "public") continue;
      }

      // Check existing hostile tender offer deadline
      if (threat.tenderOfferPrice && threat.tenderDeadlineQuarter) {
        if (p.sharePrice >= threat.tenderOfferPrice * 1.02) {
          threat.tenderOfferPrice = null;
          threat.tenderDeadlineQuarter = null;
          p.hostileBidsRepelled += 1;
          pushNews(
            next,
            "defense",
            `${threat.raiderName} withdraws hostile tender — ${p.ticker} trades above bid!`,
            `At ${formatPrice(p.sharePrice)}, shareholders ignored the rival's bid.`,
            p.ticker,
          );
          continue;
        }

        if (next.quarter >= threat.tenderDeadlineQuarter) {
          if (p.defenses.poisonPill.active) {
            // POISON PILL BLOCKS THE HOSTILE TENDER OFFER!
            threat.tenderOfferPrice = null;
            threat.tenderDeadlineQuarter = null;
            p.hostileBidsRepelled += 1;
            pushNews(
              next,
              "defense",
              `POISON PILL HOLDS! ${p.ticker}'s Shareholder Rights Plan blocks ${threat.raiderName}'s hostile tender!`,
              `Unable to cross the 15% flip-in threshold, ${threat.raiderName} was forced to drop its tender offer.`,
              p.ticker,
            );
            // Raider pivots to a proxy fight to strip your pill!
            if (!p.proxyFightAgainstUs) {
              p.proxyFightAgainstUs = {
                active: true,
                attackerName: threat.raiderName,
                supportPct: Math.round(clamp(44 + (65 - p.boardApproval) * 0.45, 32, 68)),
                roundsWon: 0,
                roundsNeeded: p.defenses.staggeredBoard ? 2 : 1,
                issEndorsed: p.boardApproval < 52,
              };
              pushNews(
                next,
                "threat",
                `ESCALATION: ${threat.raiderName} launches PROXY FIGHT to strip ${p.ticker}'s Poison Pill!`,
                `Counter with a Roadshow Defense, White Squire, Staggered Board, or Greenmail before next quarter's vote!`,
                p.ticker,
              );
            }
          } else {
            // NO POISON PILL -> HOSTILE TAKEOVER SUCCEEDS!
            next.outcome = "ousted";
            next.outcomeReason = `${threat.raiderName} closed its ${formatPrice(threat.tenderOfferPrice)} hostile tender offer for ${p.name} while your Poison Pill was inactive.`;
            pushNews(
              next,
              "threat",
              `HOSTILE TAKEOVER COMPLETE: ${threat.raiderName} acquires ${p.ticker} at ${formatPrice(threat.tenderOfferPrice)}`,
              next.outcomeReason,
              p.ticker,
            );
            break;
          }
          continue;
        }
      }

      // Otherwise, raider may accumulate shares or launch an attack
      const rAct = nextRand(next.seed);
      next.seed = rAct.nextSeed;
      const maxOpenStake = p.defenses.poisonPill.active ? 14.4 : 19.5;

      if (
        threat.stakePct < maxOpenStake &&
        rAct.value < threat.aggression * 0.52 + playerVulnerability * 0.35
      ) {
        const buyStep = Number(
          Math.min(maxOpenStake - threat.stakePct, 2.2 + rAct.value * 3.2).toFixed(1),
        );
        if (buyStep >= 0.8) {
          const wasUnder5 = threat.stakePct < 5;
          threat.stakePct = Number((threat.stakePct + buyStep).toFixed(1));
          if (wasUnder5 && threat.stakePct >= 5) {
            threat.filed13D = true;
            pushNews(
              next,
              "threat",
              `13D ALERT: ${threat.raiderName} discloses ${formatPct(threat.stakePct)} activist stake in ${p.ticker}!`,
              `A Wall Street raider is building a position in your company. Consider buybacks, a Poison Pill, or greenmail.`,
              p.ticker,
            );
          }
        }
      } else if (
        threat.stakePct >= 10 &&
        !threat.tenderOfferPrice &&
        !p.proxyFightAgainstUs &&
        rAct.value < 0.45 + playerVulnerability * 0.3
      ) {
        if (p.defenses.poisonPill.active) {
          // Launch proxy fight to remove our pill
          p.proxyFightAgainstUs = {
            active: true,
            attackerName: threat.raiderName,
            supportPct: Math.round(clamp(42 + (62 - p.boardApproval) * 0.5, 30, 66)),
            roundsWon: 0,
            roundsNeeded: p.defenses.staggeredBoard ? 2 : 1,
            issEndorsed: p.boardApproval < 50,
          };
          pushNews(
            next,
            "threat",
            `PROXY FIGHT ON YOUR BOARD! ${threat.raiderName} (${formatPct(threat.stakePct)} stake) challenges ${p.ticker} directors`,
            `They aim to redeem your Poison Pill. Defend with Roadshow, Buybacks, White Squire, or Greenmail!`,
            p.ticker,
          );
        } else {
          // Launch hostile tender offer with 2-quarter deadline!
          const bidPrice = Number((p.sharePrice * 1.24).toFixed(2));
          threat.tenderOfferPrice = bidPrice;
          threat.tenderDeadlineQuarter = next.quarter + 2;
          pushNews(
            next,
            "threat",
            `HOSTILE TENDER OFFER! ${threat.raiderName} bids ${formatPrice(bidPrice)} (+24%) for ${p.ticker}!`,
            `Bid closes in ${formatQuarter(threat.tenderDeadlineQuarter)}. Arm a Poison Pill, pump the stock above ${formatPrice(bidPrice)} via Buybacks, or launch a Pac-Man Defense!`,
            p.ticker,
          );
        }
      }
    }
  }

  return checkVictoryOrDefeat(next);
}

export function checkVictoryOrDefeat(state: GameState): GameState {
  if (state.outcome !== "playing") return state;

  const p = state.player;
  const mcap = getMarketCap(p.sharePrice, p.sharesOutstanding);

  // Bankruptcy check
  if (p.cash < -250 && getAvailableCredit(p) <= 0) {
    state.outcome = "bankrupt";
    state.outcomeReason = `${p.name} defaulted on senior debt covenants with ${formatMoneyM(p.cash)} cash and ${getLeverage(p.debt, p.quarterlyEbitda).toFixed(1)}x leverage.`;
    pushNews(
      state,
      "threat",
      `CHAPTER 11: ${p.ticker} defaults on debt covenants`,
      state.outcomeReason,
      p.ticker,
    );
    return state;
  }

  if (state.endlessMode) return state;

  // Victory check
  if (
    mcap >= state.victoryMarketCapGoal ||
    p.subsidiaries.length >= state.victoryAcquisitionsGoal
  ) {
    state.outcome = "victory";
    state.outcomeReason =
      mcap >= state.victoryMarketCapGoal
        ? `You grew ${p.name} (${p.ticker}) into a ${formatMoneyM(mcap)} Wall Street juggernaut!`
        : `You successfully acquired ${p.subsidiaries.length} public companies and built a dominant M&A empire!`;
    pushNews(
      state,
      "deal",
      `TITAN OF WALL STREET: ${p.name} achieves victory!`,
      state.outcomeReason,
      p.ticker,
    );
  }

  return state;
}

export function continueEndlessMode(state: GameState): GameState {
  const next = cloneState(state);
  next.endlessMode = true;
  next.outcome = "playing";
  next.outcomeReason = null;
  return next;
}
