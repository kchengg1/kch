/**
 * Canonical mobile API contract shared between `@kch/perks` (Next.js server)
 * and `@kch/perks-ios` (Expo React Native client).
 *
 * Pure TypeScript type declarations only (zero runtime imports), so both apps
 * validate exact wire-compatibility via `pnpm check` without bundler coupling.
 */

export type Cadence =
  "monthly" | "quarterly" | "semiannual" | "annual" | "anniversary" | "quadrennial" | "perk";

export type OfferStatus = "available" | "added" | "used" | "dismissed";

export type StructuredOfferInput = {
  merchant: string;
  details: string;
  valueCents?: number | null;
  expiresOn?: string | null;
  added?: boolean;
};

export type SyncedPointsBalanceInput = {
  program: string;
  balance: number;
};

export type OfferCategory =
  "travel" | "dining" | "shopping" | "entertainment" | "health" | "home" | "services" | "other";

export type OfferSortKey = "return" | "value" | "expiry" | "category";

export type TabKey = "today" | "wallet" | "insights";

export type CardsSubTabKey = "cards" | "offers" | "pick" | "bonuses";

export type InsightsSubTabKey = "summary" | "points" | "people";

export type CardStyle = {
  from: string;
  to: string;
  chip: string;
  label: string;
};

export type Period = {
  key: string;
  label: string;
  start: string;
  end: string;
};

export type CardRow = {
  id: string;
  name: string;
  annualFeeCents: number;
  openedOn: string | null;
  closed: boolean;
  templateKey?: string | null;
  issuer?: string;
};

export type BenefitRow = {
  id: string;
  cardId: string;
  name: string;
  cadence: string;
  amountCents: number;
  notes: string;
  enrollRequired: boolean;
  enrolled: boolean;
  tracked: boolean;
  endsOn: string | null;
  sortOrder: number;
};

export type BenefitStatus = {
  benefit: BenefitRow;
  card: CardRow;
  cadence: Cadence;
  period: Period | null;
  usedCents: number;
  remainingCents: number;
  done: boolean;
  /** True when the user explicitly skipped this period rather than using it. */
  skipped?: boolean;
  daysLeft: number | null;
  deadline: string | null;
  cardStyle: CardStyle;
};

export type MsrStatus = {
  requiredCents: number;
  spentCents: number;
  leftCents: number;
  daysLeft: number | null;
  perDayCents: number | null;
  state: "active" | "met" | "missed" | "received";
};

export type MobileUsageChip = {
  key: string;
  label: string;
  shortLabel: string;
  start: string;
  end: string;
  logged: boolean;
  usedCents: number;
  full: boolean;
  partial: boolean;
  /** True when the user explicitly skipped this period. */
  skipped?: boolean;
  future: boolean;
  current: boolean;
};

export type MobileBenefit = {
  id: string;
  cardId: string;
  name: string;
  cadence: Cadence;
  cadenceLabel: string;
  amountCents: number;
  notes: string;
  enrollRequired: boolean;
  enrolled: boolean;
  myValueCents: number | null;
  tracked: boolean;
  endsOn: string | null;
  sortOrder: number;
  expired: boolean;
  inApp: boolean;
  faceYearlyCents: number;
  effectiveWorthCents: number;
  periods: MobileUsageChip[];
  openPastCount: number;
};

export type MobileCardCatalogUpdates = {
  count: number;
  added: string[];
  changed: string[];
  removed: string[];
};

export type MobileCardStanding = {
  cardId: string;
  userId: string;
  firstName: string;
  isMe: boolean;
  capturedCents: number;
  availableCents: number;
  share: number;
};

export type BreakEvenStatus = {
  /** Percentage of the annual fee recovered so far (uncapped when covered, capped at 99 when still short). */
  pct: number;
  /** Percentage of the current calendar year elapsed so far (1–100). */
  expectedPct: number;
  /** Dollars remaining to cover the annual fee (0 once covered). */
  remainingCents: number;
  /** Captured credits minus annual fee (negative when still short). */
  netCents: number;
  /** "covered" (>= annual fee), "on-pace" (within 5pp of year elapsed), or "behind". */
  state: "covered" | "on-pace" | "behind";
};

export type RenewalVerdict = "keep" | "retention" | "downgrade";

export type MobileRetentionOffer = {
  id: string;
  cardId: string;
  receivedOn: string;
  valueCents: number;
  description: string;
};

export type MobileRenewalScorecard = {
  verdict: RenewalVerdict;
  headline: string;
  daysUntilFee: number | null;
  inRenewalWindow: boolean;
  creditsBasisCents: number;
  usedOffersCents: number;
  usedCertificatesCents: number;
  retentionCents: number;
  totalValueCents: number;
  annualFeeCents: number;
  netCents: number;
  downgradeOptions: string[];
  downgradeNote: string;
};

export type MobilePortfolioPnl = {
  year: string;
  creditsCents: number;
  offersCents: number;
  certificatesCents: number;
  bonusesCents: number;
  retentionCents: number;
  totalValueCents: number;
  annualFeesCents: number;
  netProfitCents: number;
  roiPct: number | null;
};

export type MobileCard = {
  id: string;
  name: string;
  issuer: string;
  templateKey: string | null;
  style: CardStyle;
  business: boolean;
  annualFeeCents: number;
  openedOn: string | null;
  closedOn: string | null;
  closed: boolean;
  msrCents: number | null;
  msrDeadline: string | null;
  msrSpentCents: number;
  bonusText: string;
  bonusReceivedOn: string | null;
  offersCheckedOn: string | null;
  availableCents: number;
  capturedCents: number;
  nextFeeOn: string | null;
  msr: MsrStatus | null;
  worth: { advertisedCents: number; worthCents: number; netCents: number };
  breakEven: BreakEvenStatus | null;
  renewal: MobileRenewalScorecard | null;
  retentionOffers: MobileRetentionOffer[];
  catalogUpdates: MobileCardCatalogUpdates;
  standings: MobileCardStanding[];
  benefits: MobileBenefit[];
};

export type MobileOfferItem = {
  id: string;
  cardId: string | null;
  cardName: string;
  cardStyle: CardStyle;
  status: string;
};

export type MobileOfferGroup = {
  key: string;
  merchant: string;
  details: string;
  category: OfferCategory;
  valueCents: number | null;
  maxCents: number | null;
  rate: number | null;
  rateLabel: string | null;
  weak: boolean;
  expiresOn: string | null;
  daysLeft: number | null;
  items: MobileOfferItem[];
};

export type MobileOfferRow = {
  id: string;
  cardId: string | null;
  merchant: string;
  details: string;
  valueCents: number | null;
  expiresOn: string | null;
  status: string;
};

export type MobileHiddenMerchant = {
  merchantKey: string;
  label: string;
};

export type MobilePointsBalance = {
  id: string;
  program: string;
  balance: number;
  centsPerPointX100: number;
  defaultCentsPerPointX100: number;
  customValue: boolean;
  valueCents: number;
};

export type MobileCertificate = {
  id: string;
  cardId: string | null;
  cardName: string | null;
  cardStyle: CardStyle | null;
  title: string;
  valueCents: number;
  expiresOn: string | null;
  daysLeft: number | null;
  notes: string;
  usedOn: string | null;
  status: "active" | "used" | "expired";
};

export type RedemptionCheck = {
  centsPerPoint: number;
  verdict: "points" | "cash" | "even";
  gainCents: number;
};

export type MobileRedemption = {
  id: string;
  program: string;
  redeemedOn: string;
  points: number;
  feesCents: number;
  cashCents: number;
  note: string;
  centsPerPoint: number;
  targetCentsPerPoint: number;
  check: RedemptionCheck | null;
};

export type RuleResult = {
  id: string;
  title: string;
  detail: string;
  status: "clear" | "wait";
  until?: string;
};

export type BonusOffer = {
  id: string;
  card: string;
  issuer: string;
  business: boolean;
  bonus: string;
  spend: string | null;
  annualFee: number;
  estValue: number | null;
  note?: string;
  url?: string;
  match: string;
  templateKey?: string;
  noLifetimeLanguage?: boolean;
  elevated?: boolean;
};

export type BonusVerdict = {
  status: "eligible" | "caution" | "ineligible";
  reasons: string[];
};

export type CatalogEntry = {
  key: string;
  name: string;
  issuer: string;
  business: boolean;
  annualFeeCents: number;
  style: CardStyle;
};

export type MobileSpendTarget = {
  id: string;
  cardId: string;
  cardName: string;
  cardStyle: CardStyle;
  name: string;
  reward: string;
  targetCents: number;
  spentCents: number;
  tracked: boolean;
};

export type MobileReferral = {
  id: string;
  userId: string;
  firstName: string;
  templateKey: string | null;
  cardName: string;
  cardStyle: CardStyle;
  url: string;
  reward: string;
};

export type MobileShareableCard = {
  cardId: string;
  name: string;
  templateKey: string;
  style: CardStyle;
};

export type MobileLeaderboardRow = {
  userId: string;
  firstName: string;
  isMe: boolean;
  capturedCents: number;
  availableCents: number;
  share: number;
  monthlyStreak: number;
};

export type MobileCreditBreakdownLine = {
  benefitId: string;
  name: string;
  usedCents: number;
  availableCents: number;
  leftCents: number;
};

export type MobilePersonCard = {
  cardId: string;
  name: string;
  issuer: string;
  templateKey: string | null;
  style: CardStyle;
  annualFeeCents: number;
  capturedCents: number;
  availableCents: number;
  share: number;
  place: { rank: number; of: number } | null;
  credits: {
    used: MobileCreditBreakdownLine[];
    unused: MobileCreditBreakdownLine[];
  };
};

export type MobilePersonOfferGroup = {
  key: string;
  merchant: string;
  details: string;
  category: OfferCategory;
  maxCents: number | null;
  rate: number | null;
  rateLabel: string | null;
  weak: boolean;
  missingFromMine: boolean;
  expiresOn: string | null;
  daysLeft: number | null;
  cards: {
    id: string;
    cardName: string;
    cardStyle: CardStyle;
  }[];
};

export type MobilePersonEntry = {
  id: string;
  firstName: string;
  /** ISO timestamp of when they were last active in the app, or null if never recorded. */
  lastActiveAt: string | null;
  sharing: boolean;
  cards: MobilePersonCard[] | null;
  offers: {
    lastPastedOn: string | null;
    daysAgo: number | null;
    stale: boolean;
    groups: MobilePersonOfferGroup[];
  } | null;
};

export type MobileInvite = {
  id: string;
  email: string;
  name: string;
  invitedByFirstName: string;
  invitedByMe: boolean;
  inviteUrl: string;
  createdAt: string;
  acceptedAt: string | null;
};

export type MobilePeopleData = {
  leaderboard: MobileLeaderboardRow[];
  others: MobilePersonEntry[];
  invites: MobileInvite[];
  emailConfigured: boolean;
  testflightUrl: string | null;
};

export type MobileYearEndNote = {
  kind: "cap" | "goal" | "change" | "info";
  text: string;
};

export type MobileJan1Cadence = "annual" | "semiannual" | "quarterly" | "monthly";

export type MobileJan1Credit = {
  benefitId: string;
  cardId: string;
  cardName: string;
  cardStyle: CardStyle;
  benefitName: string;
  cadence: MobileJan1Cadence;
  cadenceLabel: string;
  periodLabel: string;
  amountCents: number;
  enrollRequired: boolean;
  enrolled: boolean;
  notes: string;
};

export type MobileJan1RetiringCredit = {
  benefitId: string;
  cardId: string;
  cardName: string;
  cardStyle: CardStyle;
  benefitName: string;
  amountCents: number;
  endsOn: string;
};

export type MobileJan1AnniversaryCredit = {
  benefitId: string;
  cardId: string;
  cardName: string;
  cardStyle: CardStyle;
  benefitName: string;
  amountCents: number;
  renewsOn: string | null;
};

export type MobileJan1ResetPreview = {
  nextYear: string;
  resetDate: string;
  daysUntilReset: number;
  totalUnlockingCents: number;
  fullYearCents: number;
  byCadence: Record<MobileJan1Cadence, { count: number; cents: number }>;
  credits: MobileJan1Credit[];
  retiring: MobileJan1RetiringCredit[];
  anniversaryNotResetting: MobileJan1AnniversaryCredit[];
  upcomingNotes: {
    cardId: string;
    cardName: string;
    cardStyle: CardStyle;
    notes: MobileYearEndNote[];
  }[];
};

export type MobileYearEnd = {
  inWindow: boolean;
  daysLeft: number;
  expiringCount: number;
  expiringCents: number;
  expiring: BenefitStatus[];
  goneForGoodNames: string[];
  renewingCount: number;
  renewingCents: number;
  renewing: BenefitStatus[];
  jan1Preview: MobileJan1ResetPreview;
  cardNotes: {
    cardId: string;
    cardName: string;
    cardStyle: CardStyle;
    notes: MobileYearEndNote[];
  }[];
  applyNow: { name: string; text: string }[];
  applyLater: { name: string; text: string }[];
  hasAmex: boolean;
  hasChase: boolean;
  source: { title: string; url: string };
};

export type CatalogNewsChangeType =
  | "fee"
  | "benefit_added"
  | "benefit_changed"
  | "benefit_retired"
  | "earn_changed"
  | "note"
  | "new_card";

export type CatalogNewsSource = {
  title: string;
  url: string;
};

export type MobileCatalogNewsItem = {
  id: string;
  cardKey: string | null;
  cardName: string;
  cardStyle: CardStyle;
  changeType: CatalogNewsChangeType;
  headline: string;
  detail: string;
  effectiveOn: string | null;
  sources: CatalogNewsSource[];
  affectsUser: boolean;
  userCardId: string | null;
  hasPendingSync: boolean;
};

export type MobileCatalogNewsRelease = {
  id: string;
  date: string;
  title: string;
  summary: string;
  sourceLabel: string;
  sourceUrl: string | null;
  myCardsCount: number;
  items: MobileCatalogNewsItem[];
};

export type MobileCatalogNews = {
  latestDate: string | null;
  totalChanges: number;
  myCardsChangeCount: number;
  latestMyCardsCount: number;
  releases: MobileCatalogNewsRelease[];
};

export type NotificationKind =
  | "expiring"
  | "last_call"
  | "reset"
  | "rotating_5pct"
  | "annual_fee"
  | "card_news"
  | "stale_sync"
  | "msr_pace"
  | "nudge"
  | "rank_change"
  | "group_offer"
  | "monthly_recap"
  | "referral_invite"
  | "winback"
  | "system";

export type MobileNotification = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  url: string;
  actorFirstName: string | null;
  readAt: string | null;
  createdAt: string;
};

export type NotificationPrefs = {
  notifyExpiring: boolean;
  notifyResets: boolean;
  notifyGroup: boolean;
  notifyCardNews: boolean;
  /** Preferred automated delivery hour in America/New_York (0–23). */
  notifyHourEt: number;
  /** Quiet hours start in America/New_York (0–23), e.g. 22 for 10 PM. */
  quietStartHour: number;
  /** Quiet hours end in America/New_York (0–23), e.g. 8 for 8 AM. */
  quietEndHour: number;
};

export type MobileCloseoutCredit = {
  benefitId: string;
  cardId: string;
  cardName: string;
  cardStyle: CardStyle;
  benefitName: string;
  periodKey: string;
  remainingCents: number;
  amountCents: number;
};

export type MobileStreakSummary = {
  currentMonthlyStreak: number;
  bestMonthlyStreak: number;
  thisMonthCapturedCount: number;
  thisMonthTotalCount: number;
  thisMonthComplete: boolean;
  inCloseoutWindow: boolean;
  closeoutDaysLeft: number;
  closeoutRemainingCents: number;
  closeoutCredits: MobileCloseoutCredit[];
};

export type MobileMonthlyRecap = {
  monthKey: string;
  monthLabel: string;
  capturedCents: number;
  availableCents: number;
  capturePct: number;
  creditsUsedCount: number;
  groupRank: number | null;
  groupSize: number;
  topCardName: string | null;
  topCardCents: number;
};

export type MobileEngagementData = {
  streak: MobileStreakSummary;
  monthlyRecap: MobileMonthlyRecap | null;
  winbackSuggested: boolean;
  daysSinceActive: number | null;
  nudgedTodayUserIds: string[];
};

export type MobileNotificationsState = {
  unreadCount: number;
  items: MobileNotification[];
  mobilePushRegistered: boolean;
};

export type MobileBootstrap = {
  user: { id: string; name: string; email: string };
  today: string;
  catalogReviewed: string;
  catalog: CatalogEntry[];
  news: MobileCatalogNews;
  overview: {
    expiringThisMonthCents: number;
    expiringThisMonthCount: number;
    capturedCents: number;
    availableCents: number;
    annualFeesCents: number;
    breakEven: BreakEvenStatus | null;
    pnl: MobilePortfolioPnl;
    soon: BenefitStatus[];
    later: BenefitStatus[];
    activeBonuses: {
      cardId: string;
      cardName: string;
      cardStyle: CardStyle;
      bonusText: string;
      msr: MsrStatus;
    }[];
    spendTargets: MobileSpendTarget[];
    untrackedSpendTargets: MobileSpendTarget[];
    catalogUpdateCards: {
      cardId: string;
      cardName: string;
      cardStyle: CardStyle;
      count: number;
      summary: string[];
    }[];
    expiringOffers: MobileOfferGroup[];
    expiringCertificates: MobileCertificate[];
    feesDue: {
      cardId: string;
      cardName: string;
      cardStyle: CardStyle;
      annualFeeCents: number;
      nextFeeOn: string | null;
      daysUntilFee: number | null;
      capturedCents: number;
      worthCents: number;
      netCents: number;
      verdict: RenewalVerdict;
      inRenewalWindow: boolean;
    }[];
  };
  cards: MobileCard[];
  offers: {
    strongValueCents: number;
    weakRateThreshold: number;
    strong: MobileOfferGroup[];
    weak: MobileOfferGroup[];
    past: MobileOfferRow[];
    hiddenMerchants: MobileHiddenMerchant[];
    cardChecks: {
      cardId: string;
      cardName: string;
      cardStyle: CardStyle;
      checkedOn: string | null;
      daysAgo: number | null;
      stale: boolean;
    }[];
  };
  points: {
    totalPoints: number;
    totalValueCents: number;
    valuationSource: {
      name: string;
      label: string;
      url: string;
      reviewed: string;
    };
    balances: MobilePointsBalance[];
    redemptions: MobileRedemption[];
    programs: { program: string; centsPerPoint: number; defaultCentsPerPoint: number }[];
    certificates: {
      active: MobileCertificate[];
      past: MobileCertificate[];
      activeValueCents: number;
      expiringSoonCount: number;
    };
  };
  bonuses: {
    asOf: string;
    fiveTwentyFour: number;
    rules: RuleResult[];
    offers: {
      offer: BonusOffer;
      verdict: BonusVerdict;
      friendReferrals: MobileReferral[];
    }[];
  };
  referrals: {
    mine: MobileReferral[];
    others: MobileReferral[];
    shareableCards: MobileShareableCard[];
  };
  people: MobilePeopleData;
  yearEnd: MobileYearEnd;
  notifications: MobileNotificationsState;
  engagement: MobileEngagementData;
  settings: {
    digestEnabled: boolean;
    lastDigestOn: string | null;
    shareRankings: boolean;
    /** ISO timestamp of the user's last authenticated activity, or null if never recorded. */
    lastActiveAt: string | null;
    /** Monthly spend in whole dollars by category for the Wallet Spend Optimizer. */
    spendProfile: Record<string, number>;
    /** Activated rotating 5% quarters keyed by "<templateKey>:<YYYY-QN>". */
    rotatingActivations: Record<string, boolean>;
    notificationPrefs: NotificationPrefs;
  };
};

export type StatementPreviewPayload = {
  charges: number;
  benefits: { id: string; name: string }[];
  rows: {
    date: string;
    description: string;
    amountCents: number;
    suggestedBenefitId: string | null;
  }[];
};

export type MobileActionPayload =
  | { type: "usage.markUsed"; benefitId: string; periodKey: string }
  | { type: "usage.clearUsed"; benefitId: string; periodKey: string }
  | { type: "usage.logAmount"; benefitId: string; periodKey: string; amount: string }
  | { type: "usage.markPastUsed"; benefitId: string }
  | { type: "usage.skipPeriod"; benefitId: string; periodKey: string }
  | { type: "statement.preview"; cardId: string; csv: string }
  | {
      type: "usage.saveStatementCredits";
      cardId: string;
      credits: { date: string; amountCents: number; benefitId: string }[];
    }
  | {
      type: "card.add";
      template?: string;
      name?: string;
      issuer?: string;
      annualFee?: string;
      openedOn?: string;
      business?: boolean;
    }
  | {
      type: "card.update";
      id: string;
      name: string;
      issuer?: string;
      annualFee?: string;
      openedOn?: string;
      business?: boolean;
      closed?: boolean;
    }
  | { type: "card.delete"; id: string }
  | { type: "card.applyTemplate"; id: string; template: string }
  | { type: "card.applyCatalogUpdates"; cardId: string }
  | { type: "card.importSheet"; sheet: string }
  | {
      type: "benefit.add";
      cardId: string;
      name: string;
      cadence: Cadence;
      amount?: string;
      notes?: string;
      enrollRequired?: boolean;
      endsOn?: string;
    }
  | {
      type: "benefit.update";
      id: string;
      name: string;
      cadence: Cadence;
      amount?: string;
      notes?: string;
      enrollRequired?: boolean;
      endsOn?: string;
    }
  | { type: "benefit.setFlag"; id: string; flag: "tracked" | "enrolled"; value: boolean }
  | { type: "benefit.delete"; id: string }
  | { type: "worth.save"; cardId: string; values: Record<string, string> }
  | {
      type: "bonus.update";
      cardId: string;
      bonus?: string;
      msr?: string;
      deadline?: string;
      spent?: string;
      received?: string;
    }
  | { type: "bonus.setSpent"; cardId: string; spent: string }
  | { type: "bonus.markReceived"; cardId: string }
  | { type: "offers.paste"; cardId?: string; text: string }
  | {
      type: "offers.syncStructured";
      cardId?: string;
      cardHint?: string;
      offers: StructuredOfferInput[];
      pointsBalances?: SyncedPointsBalanceInput[];
      source?: "amex-webview" | "chase-webview" | "capital-one-webview" | "amex-json" | "manual";
    }
  | { type: "offers.markChecked"; cardId: string }
  | { type: "offers.setStatus"; id: string; status: OfferStatus }
  | { type: "offers.setGroupStatus"; ids: string[]; status: "used" | "dismissed" }
  | { type: "offers.restore"; items: { id: string; status: OfferStatus }[] }
  | { type: "offers.hideMerchant"; merchant: string }
  | { type: "offers.unhideMerchant"; merchantKey: string }
  | { type: "offers.delete"; id: string }
  | { type: "points.save"; program: string; balance: string; cpp?: string }
  | { type: "points.importBalances"; balances: string }
  | { type: "points.delete"; id: string }
  | {
      type: "redemption.add";
      program: string;
      points: string;
      cash: string;
      fees?: string;
      date?: string;
      note?: string;
    }
  | { type: "redemption.delete"; id: string }
  | {
      type: "certificate.add";
      title: string;
      value?: string;
      expiresOn?: string;
      cardId?: string;
      notes?: string;
    }
  | {
      type: "certificate.update";
      id: string;
      title: string;
      value?: string;
      expiresOn?: string;
      cardId?: string;
      notes?: string;
    }
  | { type: "certificate.toggleUsed"; id: string; used: boolean }
  | { type: "certificate.delete"; id: string }
  | {
      type: "retention.add";
      cardId: string;
      description: string;
      value?: string;
      receivedOn?: string;
    }
  | { type: "retention.delete"; id: string }
  | {
      type: "referral.add";
      card?: string;
      cardName?: string;
      url: string;
      reward?: string;
    }
  | { type: "referral.delete"; id: string }
  | { type: "spendTarget.setSpent"; id: string; spent: string }
  | { type: "spendTarget.setTracked"; id: string; tracked: boolean }
  | { type: "invite.create"; email: string; name?: string; sendEmail?: boolean }
  | { type: "invite.resend"; id: string }
  | { type: "invite.revoke"; id: string }
  | { type: "settings.setDigest"; enabled: boolean }
  | { type: "settings.setShareRankings"; enabled: boolean }
  | { type: "settings.saveSpendProfile"; spendProfile: Record<string, number> }
  | { type: "settings.toggleRotating"; key: string; active: boolean }
  | { type: "settings.sendDigestNow" }
  | { type: "settings.setNotificationPrefs"; prefs: Partial<NotificationPrefs> }
  | { type: "notifications.markRead"; id?: string; all?: boolean }
  | { type: "notifications.dismiss"; id: string }
  | {
      type: "notifications.registerPushToken";
      token: string;
      platform: "ios" | "android";
      deviceName?: string;
    }
  | { type: "notifications.unregisterPushToken"; token: string }
  | { type: "notifications.sendTestPush" }
  | {
      type: "people.nudge";
      targetUserId: string;
      benefitName?: string;
      cardName?: string;
      remainingCents?: number;
    };

export type MobileActionResponse = {
  ok: true;
  message?: string;
  cardId?: string;
  inviteUrl?: string;
  statementPreview?: StatementPreviewPayload;
  bootstrap?: MobileBootstrap;
};
