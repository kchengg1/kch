/**
 * Earn rates for "Which card should I use?". Points per dollar by spending
 * category for every card in the catalog, from public card terms as reviewed
 * on EARN_REVIEWED. Rates that need booking through a bank's travel site
 * are kept in `portal` as a tip rather than ranked, since most spending
 * doesn't go through a portal.
 */
export const EARN_REVIEWED = "2026-12-06";

export const CATEGORIES = [
  { id: "dining", label: "Dining" },
  { id: "groceries", label: "Groceries" },
  { id: "flights", label: "Flights" },
  { id: "hotels", label: "Hotels" },
  { id: "travel", label: "Other travel" },
  { id: "transit", label: "Rideshare & transit" },
  { id: "gas", label: "Gas" },
  { id: "streaming", label: "Streaming" },
  { id: "drugstores", label: "Drugstores" },
  { id: "wholesale", label: "Costco & warehouse" },
  { id: "phone", label: "Phone & internet" },
  { id: "office", label: "Office supplies" },
  { id: "shipping", label: "Shipping" },
  { id: "other", label: "Everything else" },
] as const;
export type Category = (typeof CATEGORIES)[number]["id"];

export type EarnRate = {
  cat: Category | "everything";
  /** Points (or percent back) per dollar. */
  x: number;
  /** Only at this chain or airline, e.g. "hyatt". */
  chain?: string;
  note?: string;
};

export type CardEarn = {
  /** Program the points go to; "Cash back" means x is percent back. */
  currency: string;
  rates: EarnRate[];
  /** Higher rates only through the bank's travel site. */
  portal?: string;
  /** Has 5% categories that change each quarter. */
  rotating?: boolean;
  /** Chase cards whose points only transfer when you also hold a Sapphire or Ink Preferred. */
  pooledWithChase?: boolean;
};

const MR = "American Express Membership Rewards";
const UR = "Chase Ultimate Rewards";
const C1 = "Capital One Venture Rewards";
const CASH = "Cash back";

export const EARN: Record<string, CardEarn> = {
  "amex-platinum": {
    currency: MR,
    rates: [
      { cat: "flights", x: 5, note: "Booked directly with the airline or through Amex Travel" },
      { cat: "everything", x: 1 },
    ],
    portal: "5x on prepaid hotels booked through Amex Travel",
  },
  "amex-business-platinum": {
    currency: MR,
    rates: [
      {
        cat: "shipping",
        x: 2,
        note: "U.S. shipping providers, electronics, software and cloud. Up to $2 million a year",
      },
      { cat: "everything", x: 1 },
    ],
    portal: "5x on flights and prepaid hotels booked through Amex Travel",
  },
  "amex-gold": {
    currency: MR,
    rates: [
      { cat: "dining", x: 4, note: "Up to $50,000 a year" },
      { cat: "groceries", x: 4, note: "U.S. supermarkets, up to $25,000 a year" },
      { cat: "flights", x: 3, note: "Booked directly with the airline" },
      { cat: "everything", x: 1 },
    ],
    portal: "5x on prepaid hotels booked through Amex Travel",
  },
  "amex-business-gold": {
    currency: MR,
    rates: [
      { cat: "dining", x: 4, note: "Only if it's one of your two top categories this month" },
      { cat: "gas", x: 4, note: "Only if it's one of your two top categories this month" },
      { cat: "shipping", x: 4, note: "Only if it's one of your two top categories this month" },
      { cat: "transit", x: 4, note: "Only if it's one of your two top categories this month" },
      { cat: "phone", x: 4, note: "Only if it's one of your two top categories this month" },
      { cat: "everything", x: 1 },
    ],
    portal: "3x on flights and prepaid hotels booked through Amex Travel",
  },
  "amex-everyday": {
    currency: MR,
    rates: [
      { cat: "groceries", x: 2, note: "U.S. supermarkets, up to $6,000 a year" },
      { cat: "everything", x: 1 },
    ],
  },
  "amex-blue-business-plus": {
    currency: MR,
    rates: [{ cat: "everything", x: 2, note: "On the first $50,000 a year" }],
  },
  "chase-sapphire-reserve": {
    currency: UR,
    rates: [
      { cat: "flights", x: 4, note: "Booked directly with the airline" },
      { cat: "hotels", x: 4, note: "Booked directly with the hotel" },
      { cat: "dining", x: 3 },
      { cat: "transit", x: 5, chain: "lyft", note: "Lyft rides" },
      { cat: "everything", x: 1 },
    ],
    portal: "8x on Chase Travel",
  },
  "chase-sapphire-preferred": {
    currency: UR,
    rates: [
      { cat: "dining", x: 3 },
      { cat: "streaming", x: 3 },
      { cat: "gas", x: 3, note: "Gas stations and EV charging" },
      { cat: "groceries", x: 3, note: "Online grocery orders only" },
      { cat: "flights", x: 2 },
      { cat: "hotels", x: 2 },
      { cat: "travel", x: 2 },
      { cat: "transit", x: 2 },
      { cat: "everything", x: 1 },
    ],
    portal: "5x on Chase Travel",
  },
  "chase-freedom-unlimited": {
    currency: UR,
    pooledWithChase: true,
    rates: [
      { cat: "dining", x: 3 },
      { cat: "drugstores", x: 3 },
      { cat: "everything", x: 1.5 },
    ],
    portal: "5x on Chase Travel",
  },
  "chase-freedom-flex": {
    currency: UR,
    pooledWithChase: true,
    rotating: true,
    rates: [
      { cat: "dining", x: 3 },
      { cat: "drugstores", x: 3 },
      { cat: "everything", x: 1 },
    ],
  },
  "chase-freedom": {
    currency: UR,
    pooledWithChase: true,
    rotating: true,
    rates: [{ cat: "everything", x: 1 }],
  },
  "chase-ink-business-preferred": {
    currency: UR,
    rates: [
      { cat: "flights", x: 3, note: "Up to $150,000 a year across the 3x categories" },
      { cat: "hotels", x: 3, note: "Up to $150,000 a year across the 3x categories" },
      { cat: "travel", x: 3, note: "Up to $150,000 a year across the 3x categories" },
      { cat: "transit", x: 3, note: "Up to $150,000 a year across the 3x categories" },
      { cat: "shipping", x: 3, note: "Up to $150,000 a year across the 3x categories" },
      { cat: "phone", x: 3, note: "Up to $150,000 a year across the 3x categories" },
      { cat: "everything", x: 1 },
    ],
  },
  "chase-ink-business-cash": {
    currency: UR,
    pooledWithChase: true,
    rates: [
      { cat: "office", x: 5, note: "Up to $25,000 a year across the 5x categories" },
      { cat: "phone", x: 5, note: "Up to $25,000 a year across the 5x categories" },
      { cat: "gas", x: 2, note: "Up to $25,000 a year across the 2x categories" },
      { cat: "dining", x: 2, note: "Up to $25,000 a year across the 2x categories" },
      { cat: "everything", x: 1 },
    ],
  },
  "chase-ink-business-unlimited": {
    currency: UR,
    pooledWithChase: true,
    rates: [{ cat: "everything", x: 1.5 }],
  },
  "capital-one-venture-x": {
    currency: C1,
    rates: [{ cat: "everything", x: 2 }],
    portal: "10x on hotels and rental cars, 5x on flights through Capital One Travel",
  },
  "capital-one-venture-x-business": {
    currency: C1,
    rates: [{ cat: "everything", x: 2 }],
    portal: "10x on hotels and rental cars, 5x on flights through Capital One Business Travel",
  },
  "chase-hyatt": {
    currency: "Hyatt",
    rates: [
      { cat: "hotels", x: 4, chain: "hyatt", note: "At Hyatt, plus points you earn as a member" },
      { cat: "dining", x: 2 },
      { cat: "flights", x: 2 },
      { cat: "transit", x: 2 },
      { cat: "everything", x: 1 },
    ],
  },
  "chase-hyatt-business": {
    currency: "Hyatt",
    rates: [
      { cat: "hotels", x: 4, chain: "hyatt", note: "At Hyatt, plus points you earn as a member" },
      { cat: "dining", x: 2, note: "Only if it's one of your top three categories" },
      { cat: "flights", x: 2, note: "Only if it's one of your top three categories" },
      { cat: "gas", x: 2, note: "Only if it's one of your top three categories" },
      { cat: "shipping", x: 2, note: "Only if it's one of your top three categories" },
      { cat: "everything", x: 1 },
    ],
  },
  "chase-marriott-boundless": {
    currency: "Marriott Bonvoy",
    rates: [
      {
        cat: "hotels",
        x: 6,
        chain: "marriott",
        note: "At Marriott, plus points you earn as a member",
      },
      { cat: "dining", x: 3, note: "On the first $6,000 a year across dining, groceries and gas" },
      {
        cat: "groceries",
        x: 3,
        note: "On the first $6,000 a year across dining, groceries and gas",
      },
      { cat: "gas", x: 3, note: "On the first $6,000 a year across dining, groceries and gas" },
      { cat: "everything", x: 2 },
    ],
  },
  "chase-ihg-premier": {
    currency: "IHG One Rewards",
    rates: [
      {
        cat: "hotels",
        x: 10,
        chain: "ihg",
        note: "At IHG hotels, plus points you earn as a member",
      },
      { cat: "flights", x: 5 },
      {
        cat: "hotels",
        x: 5,
        note: "Through Dec 31, 2026. From 2027 only flights booked directly and car rentals earn 5x",
      },
      {
        cat: "travel",
        x: 5,
        note: "Through Dec 31, 2026. From 2027 only flights booked directly and car rentals earn 5x",
      },
      { cat: "gas", x: 5 },
      { cat: "dining", x: 5 },
      { cat: "groceries", x: 5 },
      { cat: "everything", x: 3 },
    ],
  },
  "chase-aeroplan": {
    currency: "Aeroplan",
    rates: [
      { cat: "flights", x: 3, chain: "air canada", note: "Air Canada directly" },
      { cat: "dining", x: 3, note: "Drops to 2x on Jan 1, 2027" },
      { cat: "groceries", x: 3, note: "Drops to 2x on Jan 1, 2027" },
      { cat: "travel", x: 3 },
      { cat: "gas", x: 2 },
      { cat: "everything", x: 1 },
    ],
  },
  "atmos-summit": {
    currency: "Alaska / Hawaiian Atmos Rewards",
    rates: [
      { cat: "flights", x: 3, chain: "alaska", note: "Alaska and Hawaiian Airlines" },
      { cat: "dining", x: 3 },
      { cat: "everything", x: 1 },
    ],
  },
  "citi-aadvantage-platinum-select": {
    currency: "American AAdvantage",
    rates: [
      { cat: "flights", x: 2, chain: "american", note: "American Airlines" },
      { cat: "dining", x: 2 },
      { cat: "gas", x: 2 },
      { cat: "everything", x: 1 },
    ],
  },
  "costco-citi": {
    currency: CASH,
    rates: [
      {
        cat: "gas",
        x: 4,
        note: "5% at Costco gas, 4% elsewhere and on EV charging, up to $7,000 a year combined",
      },
      { cat: "dining", x: 3 },
      { cat: "flights", x: 3 },
      { cat: "hotels", x: 3 },
      { cat: "travel", x: 3 },
      { cat: "wholesale", x: 2, chain: "costco", note: "At Costco and costco.com" },
      { cat: "everything", x: 1 },
    ],
  },
  "citi-double-cash": {
    currency: CASH,
    rates: [{ cat: "everything", x: 2, note: "1% when you buy, 1% when you pay" }],
  },
  "discover-it": {
    currency: CASH,
    rotating: true,
    rates: [{ cat: "everything", x: 1 }],
  },
  "bilt-mastercard": {
    currency: "Bilt Rewards",
    rates: [
      { cat: "dining", x: 3 },
      { cat: "flights", x: 2 },
      { cat: "hotels", x: 2 },
      { cat: "travel", x: 2 },
      { cat: "everything", x: 1, note: "1x on rent with no fee (requires 5 transactions/month)" },
    ],
  },
  "amex-green": {
    currency: MR,
    rates: [
      { cat: "dining", x: 3 },
      { cat: "flights", x: 3 },
      { cat: "hotels", x: 3 },
      { cat: "travel", x: 3 },
      { cat: "transit", x: 3 },
      { cat: "everything", x: 1 },
    ],
  },
  "amex-hilton-aspire": {
    currency: "Hilton Honors",
    rates: [
      { cat: "hotels", x: 14, chain: "hilton", note: "At Hilton properties, plus member points" },
      { cat: "flights", x: 7, note: "Booked directly with airlines or via Amex Travel" },
      { cat: "dining", x: 7, note: "U.S. restaurants" },
      { cat: "travel", x: 7, note: "Select car rentals" },
      { cat: "everything", x: 3 },
    ],
  },
  "amex-marriott-bonvoy-brilliant": {
    currency: "Marriott Bonvoy",
    rates: [
      {
        cat: "hotels",
        x: 6,
        chain: "marriott",
        note: "At Marriott properties, plus member points",
      },
      { cat: "dining", x: 3 },
      { cat: "flights", x: 3, note: "Booked directly with airlines" },
      { cat: "everything", x: 2 },
    ],
  },
  "citi-strata-premier": {
    currency: "Citi ThankYou",
    rates: [
      { cat: "dining", x: 3 },
      { cat: "groceries", x: 3 },
      { cat: "gas", x: 3, note: "Gas stations and EV charging" },
      { cat: "flights", x: 3 },
      { cat: "hotels", x: 3 },
      { cat: "everything", x: 1 },
    ],
    portal: "10x on hotels, car rentals and attractions via Citi Travel",
  },
  "capital-one-savor": {
    currency: CASH,
    rates: [
      { cat: "dining", x: 3 },
      { cat: "groceries", x: 3, note: "Excludes superstores like Walmart and Target" },
      { cat: "streaming", x: 3 },
      { cat: "everything", x: 1 },
    ],
  },
  "chase-united-explorer": {
    currency: "United MileagePlus",
    rates: [
      { cat: "flights", x: 2, chain: "united", note: "United Airlines purchases" },
      { cat: "dining", x: 2 },
      { cat: "hotels", x: 2, note: "Booked directly with the hotel" },
      { cat: "everything", x: 1 },
    ],
  },
  "amex-delta-platinum": {
    currency: "Delta SkyMiles",
    rates: [
      { cat: "flights", x: 3, chain: "delta", note: "Delta Air Lines directly" },
      { cat: "hotels", x: 3, note: "Booked directly with hotels" },
      { cat: "dining", x: 2 },
      { cat: "groceries", x: 2, note: "Supermarkets worldwide" },
      { cat: "everything", x: 1 },
    ],
  },
};

/** Merchants people type, mapped to a category and, for loyalty cards, a chain. */
const MERCHANTS: [RegExp, Category, string?][] = [
  [/\bhyatt|andaz|park hyatt|thompson hotel/i, "hotels", "hyatt"],
  [
    /marriott|westin|sheraton|ritz|st\.? regis|w hotel|courtyard|aloft|bonvoy/i,
    "hotels",
    "marriott",
  ],
  [/\bihg\b|holiday inn|intercontinental|kimpton|crowne plaza|indigo/i, "hotels", "ihg"],
  [/hilton|hampton|conrad|waldorf|doubletree|embassy suites/i, "hotels", "hilton"],
  [/airbnb|vrbo|hotel|resort|inn\b/i, "hotels"],
  [/american airlines|\baa\.com|\baadvantage/i, "flights", "american"],
  [/alaska air|hawaiian air/i, "flights", "alaska"],
  [/air canada/i, "flights", "air canada"],
  [/\bdelta\b/i, "flights", "delta"],
  [/\bunited\b/i, "flights", "united"],
  [/southwest|jetblue|airline|airways|\bflight/i, "flights"],
  [/\blyft\b/i, "transit", "lyft"],
  [/uber ?eats/i, "dining"],
  [/uber|taxi|subway|\bmta\b|metro|transit|parking|toll/i, "transit"],
  [/amtrak|rental car|hertz|avis|enterprise|turo|cruise|train/i, "travel"],
  [/costco|sam'?s club|bj'?s/i, "wholesale", "costco"],
  [
    /whole foods|trader joe|safeway|kroger|grocery|supermarket|wegmans|publix|aldi|h-?mart/i,
    "groceries",
  ],
  [/shell|exxon|chevron|\bbp\b|sunoco|mobil|\bgas\b|fuel|ev charg/i, "gas"],
  [
    /netflix|spotify|hulu|disney|hbo|youtube|peacock|paramount|apple tv|apple music|espn|streaming/i,
    "streaming",
  ],
  [/cvs|walgreens|duane reade|rite aid|pharmacy|drugstore/i, "drugstores"],
  [/verizon|at&t|t-?mobile|comcast|xfinity|spectrum|internet|phone bill|wireless/i, "phone"],
  [/staples|office depot|officemax|office supply/i, "office"],
  [/\bups\b|fedex|usps|shipping/i, "shipping"],
  [
    /restaurant|dining|resy|dunkin|starbucks|coffee|cafe|doordash|grubhub|seamless|chipotle|pizza|bar\b|sweetgreen|shake shack|cheesecake factory|five guys/i,
    "dining",
  ],
];

/** Everyday categories surfaced in the zero-typing Wallet Cheat Sheet. */
export const CHEAT_SHEET_CATEGORIES: readonly {
  id: Category;
  label: string;
  shortLabel: string;
}[] = [
  { id: "dining", label: "Dining", shortLabel: "Dining" },
  { id: "groceries", label: "Groceries", shortLabel: "Groceries" },
  { id: "flights", label: "Flights", shortLabel: "Flights" },
  { id: "hotels", label: "Hotels", shortLabel: "Hotels" },
  { id: "transit", label: "Rideshare & transit", shortLabel: "Transit" },
  { id: "gas", label: "Gas", shortLabel: "Gas & EV" },
  { id: "drugstores", label: "Drugstores", shortLabel: "Drugstores" },
  { id: "other", label: "Everything else", shortLabel: "Everyday" },
] as const;

export function isCategoryQuery(query: string): boolean {
  const q = query.trim().toLowerCase();
  return CATEGORIES.some((c) => c.id === q || c.label.toLowerCase() === q);
}

/** Category and chain for a merchant or category word someone typed. */
export function classify(query: string): { category: Category; chain?: string } {
  const q = query.trim();
  const byLabel = CATEGORIES.find(
    (c) => c.id === q.toLowerCase() || c.label.toLowerCase() === q.toLowerCase(),
  );
  if (byLabel) return { category: byLabel.id };
  const hit = MERCHANTS.find(([re]) => re.test(q));
  return hit ? { category: hit[1], chain: hit[2] } : { category: "other" };
}

export type CardLike = {
  id: string;
  name: string;
  templateKey: string | null;
  issuer: string;
  closed: boolean;
};

export type Pick = {
  cardId: string;
  cardName: string;
  templateKey: string | null;
  issuer: string;
  x: number;
  currency: string;
  /** Cents per point used for the estimate. */
  centsPerPoint: number;
  /** Estimated return per dollar, as a percent (2 means 2%). */
  returnPct: number;
  note?: string;
  portal?: string;
  rotating?: boolean;
};

export type RotatingQuarterInfo = {
  quarterKey: string;
  quarterLabel: string;
  activationKey: string;
  categories: Category[];
  description: string;
};

export type RotatingOptions = {
  today: string;
  /** Map or Set of activated keys (`"<templateKey>:<YYYY-QN>"`). */
  activations?: Record<string, boolean> | Set<string>;
};

const ROTATING_SCHEDULE: Record<
  string,
  Record<1 | 2 | 3 | 4, { categories: Category[]; description: string }>
> = {
  "chase-freedom-flex": {
    1: { categories: ["groceries", "streaming"], description: "Groceries & streaming" },
    2: { categories: ["dining", "hotels"], description: "Dining & hotels" },
    3: { categories: ["gas", "transit"], description: "Gas, EV charging & transit" },
    4: { categories: ["drugstores", "wholesale"], description: "Drugstores & warehouse clubs" },
  },
  "chase-freedom": {
    1: { categories: ["groceries", "streaming"], description: "Groceries & streaming" },
    2: { categories: ["dining", "hotels"], description: "Dining & hotels" },
    3: { categories: ["gas", "transit"], description: "Gas, EV charging & transit" },
    4: { categories: ["drugstores", "wholesale"], description: "Drugstores & warehouse clubs" },
  },
  "discover-it": {
    1: { categories: ["dining", "drugstores"], description: "Restaurants & drugstores" },
    2: { categories: ["gas", "wholesale"], description: "Gas stations & wholesale clubs" },
    3: { categories: ["groceries", "streaming"], description: "Groceries & streaming" },
    4: { categories: ["wholesale", "drugstores"], description: "Target, Amazon & drugstores" },
  },
};

export function currentQuarterNumber(today: string): 1 | 2 | 3 | 4 {
  const month = Number(today.slice(5, 7)) || 1;
  if (month <= 3) return 1;
  if (month <= 6) return 2;
  if (month <= 9) return 3;
  return 4;
}

export function currentQuarterKey(today: string): string {
  return `${today.slice(0, 4)}-Q${currentQuarterNumber(today)}`;
}

export function getRotatingQuarterInfo(
  templateKey: string | null | undefined,
  today: string,
): RotatingQuarterInfo | null {
  if (!templateKey || !ROTATING_SCHEDULE[templateKey]) return null;
  const q = currentQuarterNumber(today);
  const quarterKey = `${today.slice(0, 4)}-Q${q}`;
  const entry = ROTATING_SCHEDULE[templateKey]![q];
  return {
    quarterKey,
    quarterLabel: `Q${q}`,
    activationKey: `${templateKey}:${quarterKey}`,
    categories: entry.categories,
    description: entry.description,
  };
}

function isRotatingActivated(activationKey: string, options?: RotatingOptions): boolean {
  if (!options?.activations) return false;
  if (options.activations instanceof Set) return options.activations.has(activationKey);
  return Boolean(options.activations[activationKey]);
}

/**
 * Ranks open cards for a purchase. `valueOf` gives the owner's cents per
 * point for a program. Chase cards that only earn cash back on their own get
 * the Ultimate Rewards value only when a Sapphire or Ink Preferred is open.
 */
export function rankCards(
  cards: CardLike[],
  query: { category: Category; chain?: string },
  valueOf: (program: string) => number,
  rotatingOptions?: RotatingOptions,
): Pick[] {
  const open = cards.filter((c) => !c.closed && c.templateKey && EARN[c.templateKey]);
  const premiumChase = open.some((c) =>
    ["chase-sapphire-reserve", "chase-sapphire-preferred", "chase-ink-business-preferred"].includes(
      c.templateKey!,
    ),
  );
  const picks: Pick[] = open.map((card) => {
    const earn = EARN[card.templateKey!]!;
    const rotInfo = rotatingOptions?.today
      ? getRotatingQuarterInfo(card.templateKey, rotatingOptions.today)
      : null;
    const rotActive = Boolean(
      rotInfo && isRotatingActivated(rotInfo.activationKey, rotatingOptions),
    );
    const effectiveRates: EarnRate[] =
      rotActive && rotInfo
        ? [
            ...earn.rates,
            ...rotInfo.categories.map((cat) => ({
              cat,
              x: 5,
              note: `${rotInfo.quarterLabel} 5% rotating category (up to $1,500/qtr)`,
            })),
          ]
        : earn.rates;
    const applies = (r: EarnRate) =>
      (r.cat === query.category || r.cat === "everything") && (!r.chain || r.chain === query.chain);
    const best = effectiveRates
      .filter(applies)
      .sort(
        (a, b) => b.x - a.x || Number(a.cat === "everything") - Number(b.cat === "everything"),
      )[0] ?? {
      cat: "everything" as const,
      x: 1,
    };
    const cash = earn.currency === "Cash back" || (earn.pooledWithChase && !premiumChase);
    const centsPerPoint = cash ? 1 : valueOf(earn.currency);
    return {
      cardId: card.id,
      cardName: card.name,
      templateKey: card.templateKey,
      issuer: card.issuer,
      x: best.x,
      currency: cash ? "Cash back" : earn.currency,
      centsPerPoint,
      returnPct: Math.round(best.x * centsPerPoint * 100) / 100,
      note: best.cat === "everything" ? undefined : best.note,
      portal: earn.portal,
      rotating: earn.rotating && !rotActive,
    };
  });
  return picks.sort(
    (a, b) => b.returnPct - a.returnPct || b.x - a.x || a.cardName.localeCompare(b.cardName),
  );
}

export type CheatSheetItem = {
  category: Category;
  label: string;
  shortLabel: string;
  pick: Pick | null;
};

/** Best card per everyday category for the zero-typing Wallet Cheat Sheet. */
export function buildCheatSheet(
  cards: CardLike[],
  valueOf: (program: string) => number,
  rotatingOptions?: RotatingOptions,
): CheatSheetItem[] {
  return CHEAT_SHEET_CATEGORIES.map((cat) => ({
    category: cat.id,
    label: cat.label,
    shortLabel: cat.shortLabel,
    pick: rankCards(cards, { category: cat.id }, valueOf, rotatingOptions)[0] ?? null,
  }));
}

export type UnusedCreditInput = {
  benefitId: string;
  benefitName: string;
  benefitNotes?: string | null;
  cardId: string;
  cardName: string;
  remainingCents: number;
  daysLeft: number | null;
  deadline: string | null;
};

export type MatchedCredit = UnusedCreditInput & {
  /** True when the typed query directly matches the credit's merchant/program. */
  exact: boolean;
};

export type LiveOfferInput = {
  id: string;
  cardId: string | null;
  merchant: string;
  details: string;
  status: string;
  expiresOn: string | null;
  /** Share of qualifying spend paid back, e.g. 0.2 for 20% back. */
  rate?: number | null;
  /** Maximum cashback/points value in cents, when known. */
  maxCents?: number | null;
};

export type ActiveBonusInput = {
  cardId: string;
  cardName: string;
  leftCents: number;
  targetCents: number;
  spentCents: number;
  daysLeft: number | null;
  bonusText: string | null;
};

type CreditRule = {
  creditPattern: RegExp;
  /** Matches a specific merchant typed by the user (100% back direct hit). */
  queryPattern: RegExp;
  /** Broad categories where this credit is helpful to surface on category browse. */
  categories?: Category[];
  /** Specific hotel/airline/rideshare chain if applicable. */
  chain?: string;
  /** True when the credit applies broadly across a whole category (e.g. CSR $300 travel credit). */
  broad?: boolean;
};

const CREDIT_RULES: CreditRule[] = [
  {
    creditPattern: /\buber\b/i,
    queryPattern: /\buber\b|uber ?eats/i,
    categories: ["transit"],
  },
  {
    creditPattern: /\blyft\b/i,
    queryPattern: /\blyft\b/i,
    categories: ["transit"],
    chain: "lyft",
  },
  {
    creditPattern: /\bresy\b/i,
    queryPattern: /\bresy\b/i,
    categories: ["dining"],
  },
  {
    creditPattern: /\bdunkin/i,
    queryPattern: /\bdunkin/i,
    categories: ["dining"],
  },
  {
    creditPattern: /\bdoordash\b/i,
    queryPattern: /\bdoordash\b/i,
    categories: ["dining", "groceries"],
  },
  {
    creditPattern: /\bdining credit\b/i,
    queryPattern:
      /grubhub|cheesecake factory|goldbelly|wine\.com|five guys|seamless|exclusive tables/i,
    categories: ["dining"],
  },
  {
    creditPattern: /digital entertainment/i,
    queryPattern:
      /disney|hulu|espn|nytimes|new york times|peacock|wsj|wall street journal|youtube|paramount/i,
    categories: ["streaming"],
  },
  {
    creditPattern: /apple tv|apple music/i,
    queryPattern: /apple tv|apple music/i,
    categories: ["streaming"],
  },
  {
    creditPattern: /airline fee/i,
    queryPattern:
      /delta|united|american airlines|alaska air|southwest|jetblue|airline|airways|\bflight/i,
    categories: ["flights"],
    broad: true,
  },
  {
    creditPattern: /air canada/i,
    queryPattern: /air canada/i,
    categories: ["flights"],
    chain: "air canada",
  },
  {
    creditPattern: /\bhyatt\b/i,
    queryPattern: /\bhyatt|andaz|park hyatt|thompson/i,
    categories: ["hotels"],
    chain: "hyatt",
  },
  {
    creditPattern: /\bhilton\b/i,
    queryPattern: /\bhilton|hampton|conrad|waldorf|doubletree/i,
    categories: ["hotels"],
    chain: "hilton",
  },
  {
    creditPattern: /hotel credit|the edit|select chase travel hotels/i,
    queryPattern: /fine hotels|\bfhr\b|hotel collection|the edit/i,
    categories: ["hotels"],
  },
  {
    creditPattern: /\btravel credit\b/i,
    queryPattern:
      /airline|flight|delta|united|southwest|jetblue|hotel|airbnb|vrbo|amtrak|uber|lyft|transit|rental car|hertz|avis|parking|toll|turo/i,
    categories: ["flights", "hotels", "travel", "transit"],
    broad: true,
  },
  {
    creditPattern: /\bwireless\b/i,
    queryPattern: /verizon|at&t|t-?mobile|wireless|phone bill/i,
    categories: ["phone"],
    broad: true,
  },
  { creditPattern: /\bairbnb\b/i, queryPattern: /\bairbnb\b/i, categories: ["hotels", "travel"] },
  { creditPattern: /\bturo\b/i, queryPattern: /\bturo\b/i, categories: ["travel"] },
  { creditPattern: /lululemon/i, queryPattern: /lululemon/i },
  { creditPattern: /\bsaks\b/i, queryPattern: /\bsaks\b/i },
  { creditPattern: /\bequinox\b/i, queryPattern: /\bequinox\b/i },
  { creditPattern: /\bsoulcycle\b/i, queryPattern: /\bsoulcycle\b/i },
  { creditPattern: /\bpeloton\b/i, queryPattern: /\bpeloton\b/i },
  { creditPattern: /\bwalmart\b/i, queryPattern: /\bwalmart\b/i, categories: ["groceries"] },
  { creditPattern: /\bdell\b/i, queryPattern: /\bdell\b/i },
  { creditPattern: /\bindeed\b/i, queryPattern: /\bindeed\b/i },
  { creditPattern: /\badobe\b/i, queryPattern: /\badobe\b/i },
  { creditPattern: /\bchatgpt\b/i, queryPattern: /\bchatgpt\b|\bopenai\b/i },
  { creditPattern: /\bsquarespace\b/i, queryPattern: /\bsquarespace\b/i },
  { creditPattern: /\boura\b/i, queryPattern: /\boura\b/i },
  { creditPattern: /stubhub|viagogo/i, queryPattern: /stubhub|viagogo/i },
  { creditPattern: /\bclear\b/i, queryPattern: /\bclear\b/i, categories: ["flights"] },
  {
    creditPattern: /global entry|tsa precheck|nexus/i,
    queryPattern: /global entry|tsa|precheck|nexus/i,
    categories: ["flights"],
  },
];

const GENERIC_CREDIT_WORDS = new Set([
  "credit",
  "card",
  "annual",
  "monthly",
  "quarterly",
  "member",
  "membership",
  "statement",
  "select",
  "cash",
  "travel",
  "hotel",
  "hotels",
  "dining",
  "back",
  "points",
  "free",
  "plus",
  "business",
  "offer",
  "offers",
  "other",
]);

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Matches actionable unused statement credits to a typed merchant or category.
 * Merchant searches only surface direct brand/broad-category hits; category
 * taps surface every unused credit in that category so nothing expires unused.
 */
export function matchUnusedCredits(
  query: string,
  target: { category: Category; chain?: string },
  credits: UnusedCreditInput[],
): MatchedCredit[] {
  const trimmed = query.trim();
  if (!trimmed || credits.length === 0) return [];
  const catWord = isCategoryQuery(trimmed);
  const normQuery = normalizeText(trimmed);
  const matched: MatchedCredit[] = [];

  for (const credit of credits) {
    if (credit.remainingCents <= 0) continue;
    const nameText = credit.benefitName;
    const matchedRules = CREDIT_RULES.filter((r) => r.creditPattern.test(nameText));

    let isMatch = false;
    let exact = false;

    if (matchedRules.length > 0) {
      for (const rule of matchedRules) {
        if (catWord) {
          if (rule.categories?.includes(target.category)) {
            isMatch = true;
            // Broad credits like CSR Travel credit are still shown in the credits strip,
            // while specific merchant credits stay non-exact during broad category browse.
          }
        } else {
          if (rule.queryPattern.test(trimmed)) {
            isMatch = true;
            if (!rule.broad) exact = true;
          } else if (rule.chain && target.chain && rule.chain === target.chain) {
            isMatch = true;
            exact = true;
          }
        }
      }
    } else if (!catWord && normQuery.length >= 4 && !GENERIC_CREDIT_WORDS.has(normQuery)) {
      const normName = normalizeText(nameText);
      if (normName.includes(normQuery)) {
        isMatch = true;
        exact = true;
      }
    }

    if (isMatch) {
      matched.push({ ...credit, exact });
    }
  }

  return matched.sort(
    (a, b) =>
      Number(b.exact) - Number(a.exact) ||
      (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999) ||
      b.remainingCents - a.remainingCents,
  );
}

/** Matches live (available or added, non-expired) offers for a merchant query. */
export function matchLiveOffers(
  query: string,
  offers: LiveOfferInput[],
  today?: string,
): LiveOfferInput[] {
  const trimmed = query.trim();
  if (!trimmed || isCategoryQuery(trimmed)) return [];
  const key = normalizeText(trimmed);
  if (key.length < 3) return [];

  return offers.filter((o) => {
    if (o.status !== "available" && o.status !== "added") return false;
    if (today && o.expiresOn && o.expiresOn < today) return false;
    const merchant = normalizeText(o.merchant);
    if (!merchant) return false;
    const firstWord = merchant.split(" ")[0] ?? "";
    return (
      merchant.includes(key) ||
      (merchant.length >= 3 && key.includes(merchant)) ||
      (firstWord.length >= 4 && key.includes(firstWord))
    );
  });
}

export type SmartPick = Pick & {
  /** Combined estimated return % (base earn + matched offer rate). */
  effectiveReturnPct: number;
  /** Matched live offers linked to this card. */
  matchedOffers: LiveOfferInput[];
  /** Best matched offer return %, e.g. 10 for 10% back. */
  offerBoostPct: number;
  /** Matched unused statement credits on this card. */
  matchedCredits: MatchedCredit[];
  /** Active sign-up bonus on this card, if any. */
  activeBonus: ActiveBonusInput | null;
  /** Primary reason this card is highlighted. */
  reason: "credit" | "offer" | "bonus" | "earn";
  /** Concise human-readable highlight tag. */
  reasonLabel: string;
};

export type SmartRecommendation = {
  query: string;
  isCategory: boolean;
  target: { category: Category; chain?: string };
  categoryLabel: string;
  picks: SmartPick[];
  matchedCredits: MatchedCredit[];
  matchedOffers: LiveOfferInput[];
  activeBonuses: ActiveBonusInput[];
};

/**
 * Full wallet-aware card recommendation: combines earn multipliers, unused
 * statement credits (100% back), saved Amex/Chase offers, and active sign-up
 * bonuses into a single ranked recommendation list.
 */
export function recommendCards({
  cards,
  query,
  valueOf,
  credits = [],
  offers = [],
  activeBonuses = [],
  today,
  prioritizeBonus = false,
  rotatingActivations,
}: {
  cards: CardLike[];
  query: string;
  valueOf: (program: string) => number;
  credits?: UnusedCreditInput[];
  offers?: LiveOfferInput[];
  activeBonuses?: ActiveBonusInput[];
  today?: string;
  prioritizeBonus?: boolean;
  rotatingActivations?: Record<string, boolean> | Set<string>;
}): SmartRecommendation {
  const trimmed = query.trim();
  const target = classify(trimmed || "other");
  const isCategory = isCategoryQuery(trimmed);
  const categoryLabel =
    CATEGORIES.find((c) => c.id === target.category)?.label ?? "Everything else";

  const basePicks = rankCards(
    cards,
    target,
    valueOf,
    today ? { today, activations: rotatingActivations } : undefined,
  );
  const matchedCredits = trimmed ? matchUnusedCredits(trimmed, target, credits) : [];
  const matchedOffers = trimmed ? matchLiveOffers(trimmed, offers, today) : [];

  const creditsByCard = new Map<string, MatchedCredit[]>();
  for (const credit of matchedCredits) {
    const list = creditsByCard.get(credit.cardId) ?? [];
    list.push(credit);
    creditsByCard.set(credit.cardId, list);
  }

  const offersByCard = new Map<string, LiveOfferInput[]>();
  for (const offer of matchedOffers) {
    if (!offer.cardId) continue;
    const list = offersByCard.get(offer.cardId) ?? [];
    list.push(offer);
    offersByCard.set(offer.cardId, list);
  }

  const bonusByCard = new Map(activeBonuses.map((b) => [b.cardId, b]));
  const rankedIds = new Set(basePicks.map((p) => p.cardId));

  // Include open custom/unmapped cards if they have a matching credit, offer, or active SUB.
  const extraPicks: Pick[] = cards
    .filter(
      (c) =>
        !c.closed &&
        !rankedIds.has(c.id) &&
        (creditsByCard.has(c.id) || offersByCard.has(c.id) || bonusByCard.has(c.id)),
    )
    .map((c) => ({
      cardId: c.id,
      cardName: c.name,
      templateKey: c.templateKey,
      issuer: c.issuer,
      x: 1,
      currency: "Cash back",
      centsPerPoint: 1,
      returnPct: 1,
    }));

  const smartPicks: SmartPick[] = [...basePicks, ...extraPicks].map((pick) => {
    const cardCredits = creditsByCard.get(pick.cardId) ?? [];
    const cardOffers = offersByCard.get(pick.cardId) ?? [];
    const activeBonus = bonusByCard.get(pick.cardId) ?? null;

    const bestOfferRate = cardOffers.reduce(
      (max, o) => (typeof o.rate === "number" && o.rate > max ? o.rate : max),
      0,
    );
    const offerBoostPct = Math.round(bestOfferRate * 1000) / 10;
    const effectiveReturnPct = Math.round((pick.returnPct + offerBoostPct) * 100) / 100;

    const hasExactCredit = cardCredits.some((c) => c.exact);
    let reason: SmartPick["reason"] = "earn";
    let reasonLabel = "Best earn";

    if (hasExactCredit) {
      reason = "credit";
      reasonLabel = "100% back · Unused credit";
    } else if (prioritizeBonus && activeBonus) {
      reason = "bonus";
      reasonLabel = "Sign-up bonus spend";
    } else if (cardOffers.length > 0) {
      reason = "offer";
      reasonLabel = offerBoostPct > 0 ? `+${offerBoostPct}% offer + earn` : "Saved offer";
    }

    return {
      ...pick,
      effectiveReturnPct,
      matchedOffers: cardOffers,
      offerBoostPct,
      matchedCredits: cardCredits,
      activeBonus,
      reason,
      reasonLabel,
    };
  });

  smartPicks.sort((a, b) => {
    // 1. Direct merchant-matched unused statement credit (100% back) always wins.
    const aExactCredit = a.matchedCredits.some((c) => c.exact) ? 1 : 0;
    const bExactCredit = b.matchedCredits.some((c) => c.exact) ? 1 : 0;
    if (aExactCredit !== bExactCredit) return bExactCredit - aExactCredit;
    if (aExactCredit && bExactCredit) {
      const aDays = a.matchedCredits[0]?.daysLeft ?? 9999;
      const bDays = b.matchedCredits[0]?.daysLeft ?? 9999;
      if (aDays !== bDays) return aDays - bDays;
    }

    // 2. Active sign-up bonus cards when user toggled bonus-spend priority.
    if (prioritizeBonus) {
      const aSub = a.activeBonus ? 1 : 0;
      const bSub = b.activeBonus ? 1 : 0;
      if (aSub !== bSub) return bSub - aSub;
      if (a.activeBonus && b.activeBonus) {
        const aDays = a.activeBonus.daysLeft ?? 9999;
        const bDays = b.activeBonus.daysLeft ?? 9999;
        if (aDays !== bDays) return aDays - bDays;
      }
    }

    // 3. Highest combined return % (earn + offer boost).
    if (b.effectiveReturnPct !== a.effectiveReturnPct) {
      return b.effectiveReturnPct - a.effectiveReturnPct;
    }

    // 4. Tie-break: unscored live offer > higher multiplier > name.
    const aOffer = a.matchedOffers.length > 0 ? 1 : 0;
    const bOffer = b.matchedOffers.length > 0 ? 1 : 0;
    if (aOffer !== bOffer) return bOffer - aOffer;

    return b.x - a.x || a.cardName.localeCompare(b.cardName);
  });

  return {
    query: trimmed,
    isCategory,
    target,
    categoryLabel,
    picks: smartPicks,
    matchedCredits,
    matchedOffers,
    activeBonuses,
  };
}

/* ---- Monthly Spend Profile & Wallet Gap Optimizer ----------------------- */

export type SpendCategoryId =
  "dining" | "groceries" | "flights" | "hotels" | "transit" | "gas" | "other";

export const SPEND_CATEGORIES: readonly {
  id: SpendCategoryId;
  label: string;
  maxMonthlyDollars: number;
  step: number;
}[] = [
  { id: "dining", label: "Dining", maxMonthlyDollars: 2500, step: 50 },
  { id: "groceries", label: "Groceries", maxMonthlyDollars: 2500, step: 50 },
  { id: "flights", label: "Flights", maxMonthlyDollars: 2000, step: 50 },
  { id: "hotels", label: "Hotels", maxMonthlyDollars: 2000, step: 50 },
  { id: "transit", label: "Transit & rides", maxMonthlyDollars: 1000, step: 25 },
  { id: "gas", label: "Gas & EV", maxMonthlyDollars: 1000, step: 25 },
  { id: "other", label: "Everyday spend", maxMonthlyDollars: 5000, step: 100 },
] as const;

export type SpendProfile = Record<SpendCategoryId, number>;

export const DEFAULT_SPEND_PROFILE: SpendProfile = {
  dining: 450,
  groceries: 500,
  flights: 200,
  hotels: 150,
  transit: 100,
  gas: 150,
  other: 1000,
};

export function normalizeSpendProfile(raw?: Record<string, unknown> | null): SpendProfile {
  const out: SpendProfile = { ...DEFAULT_SPEND_PROFILE };
  if (!raw) return out;
  for (const cat of SPEND_CATEGORIES) {
    const v = raw[cat.id];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 50000) {
      out[cat.id] = Math.round(v);
    }
  }
  return out;
}

export type CatalogCandidate = {
  key: string;
  name: string;
  issuer: string;
  annualFeeCents: number;
};

export type WalletGapRecommendation = {
  templateKey: string;
  name: string;
  issuer: string;
  annualFeeCents: number;
  /** Extra annual rewards value gained over your current wallet, in cents. */
  extraAnnualRewardsCents: number;
  /** Extra annual rewards minus the card's annual fee, in cents. */
  netAnnualGainCents: number;
  /** Categories where this card beats your current wallet. */
  improvedCategories: string[];
};

export type WalletSpendAnalysis = {
  annualSpendCents: number;
  annualRewardsCents: number;
  blendedReturnPct: number;
  byCategory: {
    category: SpendCategoryId;
    label: string;
    monthlyDollars: number;
    annualSpendCents: number;
    annualRewardsCents: number;
    bestCardName: string | null;
    returnPct: number;
  }[];
  recommendations: WalletGapRecommendation[];
};

/**
 * Estimates annual rewards earned by the user's open wallet on their monthly
 * spend profile and ranks missing catalog cards by incremental net value.
 */
export function analyzeWalletSpend({
  cards,
  catalogCandidates,
  spendProfile,
  valueOf,
  rotatingOptions,
}: {
  cards: CardLike[];
  catalogCandidates: CatalogCandidate[];
  spendProfile: SpendProfile;
  valueOf: (program: string) => number;
  rotatingOptions?: RotatingOptions;
}): WalletSpendAnalysis {
  const open = cards.filter((c) => !c.closed);
  const heldKeys = new Set(open.map((c) => c.templateKey).filter(Boolean));

  const byCategory = SPEND_CATEGORIES.map((cat) => {
    const monthlyDollars = Math.max(0, spendProfile[cat.id] ?? 0);
    const annualSpendCents = Math.round(monthlyDollars * 12 * 100);
    const best = rankCards(open, { category: cat.id }, valueOf, rotatingOptions)[0] ?? null;
    const returnPct = best?.returnPct ?? 0;
    const annualRewardsCents = Math.round((annualSpendCents * returnPct) / 100);
    return {
      category: cat.id,
      label: cat.label,
      monthlyDollars,
      annualSpendCents,
      annualRewardsCents,
      bestCardName: best?.cardName ?? null,
      returnPct,
    };
  });

  const annualSpendCents = byCategory.reduce((n, r) => n + r.annualSpendCents, 0);
  const annualRewardsCents = byCategory.reduce((n, r) => n + r.annualRewardsCents, 0);
  const blendedReturnPct =
    annualSpendCents > 0 ? Math.round((annualRewardsCents / annualSpendCents) * 10000) / 100 : 0;

  const recommendations: WalletGapRecommendation[] = [];
  for (const cand of catalogCandidates) {
    if (heldKeys.has(cand.key) || !EARN[cand.key]) continue;
    const simulatedWallet: CardLike[] = [
      ...open,
      {
        id: `__sim:${cand.key}`,
        name: cand.name,
        templateKey: cand.key,
        issuer: cand.issuer,
        closed: false,
      },
    ];
    let simRewardsCents = 0;
    const improvedCategories: string[] = [];
    for (const row of byCategory) {
      if (row.annualSpendCents <= 0) continue;
      const best =
        rankCards(simulatedWallet, { category: row.category }, valueOf, rotatingOptions)[0] ?? null;
      const simCatRewards = Math.round((row.annualSpendCents * (best?.returnPct ?? 0)) / 100);
      simRewardsCents += simCatRewards;
      if (simCatRewards > row.annualRewardsCents) {
        improvedCategories.push(row.label);
      }
    }
    const extraAnnualRewardsCents = simRewardsCents - annualRewardsCents;
    if (extraAnnualRewardsCents <= 0) continue;
    recommendations.push({
      templateKey: cand.key,
      name: cand.name,
      issuer: cand.issuer,
      annualFeeCents: cand.annualFeeCents,
      extraAnnualRewardsCents,
      netAnnualGainCents: extraAnnualRewardsCents - cand.annualFeeCents,
      improvedCategories,
    });
  }

  recommendations.sort(
    (a, b) =>
      b.netAnnualGainCents - a.netAnnualGainCents ||
      b.extraAnnualRewardsCents - a.extraAnnualRewardsCents ||
      a.name.localeCompare(b.name),
  );

  return {
    annualSpendCents,
    annualRewardsCents,
    blendedReturnPct,
    byCategory,
    recommendations: recommendations.slice(0, 2),
  };
}
