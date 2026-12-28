export type ScenarioId = "conglomerate" | "raider" | "siege";

export type MacroRegime = "M&A Boom" | "Steady Growth" | "Rate Hike" | "Credit Crunch";

export type CreditRating = "AAA" | "AA" | "A" | "BBB" | "BB" | "B" | "CCC";

export type NewsCategory = "filing" | "defense" | "deal" | "market" | "threat" | "earnings";

export interface PoisonPillState {
  active: boolean;
  triggerPct: number; // typically 15%
  expiresQuarter: number;
  deadHand: boolean; // coercive pill, easier to challenge in Delaware Chancery Court
}

export interface WhiteSquireState {
  active: boolean;
  partnerName: string;
  stakePct: number;
}

export interface DefenseSuite {
  poisonPill: PoisonPillState;
  staggeredBoard: boolean;
  goldenParachute: boolean;
  whiteSquire: WhiteSquireState;
}

export interface ProxyFightState {
  active: boolean;
  attackerName: string; // "PLAYER" or rival name
  supportPct: number; // 0..100, need >= 50 to win a round
  roundsWon: number;
  roundsNeeded: number; // 1 normal, 2 if staggered board
  issEndorsed: boolean;
}

export interface BearHugOffer {
  offerPrice: number;
  premiumPct: number;
  quarterMade: number;
}

export interface AcquiredSubsidiary {
  id: string;
  ticker: string;
  name: string;
  sector: string;
  acquiredQuarter: number;
  purchasePriceTotal: number; // $M total EV/equity paid
  quarterlyEbitdaAdded: number; // $M including synergy
  mode: "absorbed" | "stripped";
}

export interface PlayerCompany {
  name: string;
  ticker: string;
  sector: string;
  description: string;
  sharePrice: number; // $
  priceHistory: number[];
  sharesOutstanding: number; // millions
  cash: number; // $M
  debt: number; // $M
  quarterlyEbitda: number; // $M
  baseMultiple: number; // EV/EBITDA target multiple
  boardApproval: number; // 0..100 institutional support for management
  insiderStakePct: number; // % owned by management/board
  defenses: DefenseSuite;
  proxyFightAgainstUs: ProxyFightState | null;
  subsidiaries: AcquiredSubsidiary[];
  totalBuybacksSpent: number; // $M lifetime
  sharesRetired: number; // millions lifetime
  pillsDefeated: number;
  hostileBidsRepelled: number;
}

export interface RivalThreatOnPlayer {
  raiderId: string;
  raiderName: string;
  raiderTicker: string | null; // non-null if public company (Pac-Man eligible!)
  stakePct: number; // 0..100
  filed13D: boolean;
  standstillUntilQuarter: number;
  tenderOfferPrice: number | null; // active hostile tender offer against player
  tenderDeadlineQuarter: number | null;
  aggression: number; // 0..1
}

export interface TargetCompany {
  id: string;
  name: string;
  ticker: string;
  sector: string;
  blurb: string;
  status: "public" | "acquired_by_player" | "acquired_by_rival";
  isRivalRaider: boolean; // e.g., Titan Global — can raid player and be Pac-Man'd
  sharePrice: number;
  priceHistory: number[];
  sharesOutstanding: number; // millions
  cash: number; // $M
  debt: number; // $M
  quarterlyEbitda: number; // $M
  baseMultiple: number;
  boardApproval: number; // 0..100 (low = vulnerable to proxy fight / activist)
  playerStakePct: number; // 0..100
  playerCostBasis: number; // total $M spent on current stake
  rivalStakePct: number; // 0..100
  filed13D: boolean;
  activistLetterSent: boolean;
  standstillUntilQuarter: number;
  bearHug: BearHugOffer | null;
  defenses: DefenseSuite;
  proxyFight: ProxyFightState | null;
  courtChallengedQuarter: number | null;
  pillTriggeredCount: number;
  synergyBonusPct: number; // e.g. 0.12 = +12% EBITDA synergy when absorbed
}

export interface NewsItem {
  id: string;
  quarter: number;
  quarterLabel: string;
  category: NewsCategory;
  headline: string;
  detail: string;
  ticker?: string;
}

export interface GameState {
  scenarioId: ScenarioId;
  quarter: number; // 1 = Q1 2026
  actionsLeft: number;
  maxActionsPerQuarter: number;
  macro: MacroRegime;
  baseRatePct: number; // e.g. 4.5%
  player: PlayerCompany;
  targets: TargetCompany[];
  threats: RivalThreatOnPlayer[];
  news: NewsItem[];
  outcome: "playing" | "victory" | "ousted" | "bankrupt";
  outcomeReason: string | null;
  endlessMode: boolean;
  victoryMarketCapGoal: number; // $M (e.g., 25000 = $25B)
  victoryAcquisitionsGoal: number; // e.g., 3
  seed: number; // deterministic PRNG state for testable randomness
}

export interface ScenarioDefinition {
  id: ScenarioId;
  title: string;
  subtitle: string;
  difficulty: "Balanced" | "Aggressive" | "Hardcore";
  badge: string;
  highlights: string[];
  startingTicker: string;
  startingName: string;
}

export interface ActionResult {
  state: GameState;
  ok: boolean;
  message: string;
}

export interface BuybackPreview {
  spendMillions: number;
  sharesRetired: number;
  newSharesOutstanding: number;
  oldEps: number;
  newEps: number;
  epsAccretionPct: number;
  newDebt: number;
  newCash: number;
  newLeverage: number;
  estimatedPriceLiftPct: number;
}
