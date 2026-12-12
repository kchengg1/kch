import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import {
  AppIcon,
  Badge,
  Button,
  CardSwatch,
  CollapsibleSection,
  DisclosureChevron,
  FieldInput,
  GroupedCard,
  HairlineDivider,
  IconButton,
  isLightHex,
  LargeTitleHeader,
  Meter,
  ModalSheetHeader,
  NUM_STYLE,
  ScalePressable,
  SearchInput,
  SectionCard,
  SectionHeader,
  SegmentedBar,
  useTabBarClearance,
  useTheme,
  useThemedStyles,
  type ThemeColors,
} from "../components/ui";
import { WalletCardStack } from "../components/WalletCard";
import {
  analyzeWalletSpend,
  buildCheatSheet,
  CATEGORIES,
  EARN_REVIEWED,
  getRotatingQuarterInfo,
  normalizeSpendProfile,
  recommendCards,
  SPEND_CATEGORIES,
  type ActiveBonusInput,
  type LiveOfferInput,
  type SpendProfile,
  type UnusedCreditInput,
} from "../lib/earn";
import {
  centsToInputDollars,
  formatCents,
  formatCpp,
  formatDate,
  formatSignedCents,
} from "../lib/format";
import { tapHaptic } from "../lib/haptics";
import type {
  CardsSubTabKey,
  MobileActionPayload,
  MobileBootstrap,
  MobileCard,
  TabKey,
} from "../types";
import { BonusesScreen } from "./BonusesScreen";

const SUB_TABS: { key: CardsSubTabKey; label: string }[] = [
  { key: "cards", label: "Wallet" },
  { key: "pick", label: "Which card?" },
  { key: "bonuses", label: "Bonuses" },
];

type AddSheetTab = "catalog" | "custom" | "import";
const ADD_SHEET_TABS: { key: AddSheetTab; label: string }[] = [
  { key: "catalog", label: "Catalog" },
  { key: "custom", label: "Custom" },
  { key: "import", label: "Import" },
];

/** Copilot-style compact inset-grouped row for List view and Closed cards. */
const CompactCardRow = React.memo(function CompactCardRow({
  card,
  today,
  onOpenCard,
}: {
  card: MobileCard;
  today: string;
  onOpenCard: (cardId: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const feeLabel = card.annualFeeCents > 0 ? `${formatCents(card.annualFeeCents)}/yr` : "No fee";
  const hasCredits = !card.closed && card.availableCents > 0;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tapHaptic();
        onOpenCard(card.id);
      }}
      style={({ pressed }) => [styles.compactRow, pressed && styles.rowPressed]}
    >
      <CardSwatch style={card.style} size="md" />
      <View style={styles.compactBody}>
        <View style={styles.compactTopLine}>
          <Text style={[styles.compactName, styles.flexShrink]} numberOfLines={1}>
            {card.name}
          </Text>
          <Text style={[styles.compactAmount, NUM_STYLE]} numberOfLines={1}>
            {hasCredits ? formatCents(card.capturedCents) : feeLabel}
          </Text>
        </View>

        <View style={styles.compactSubLine}>
          <Text style={[styles.compactSub, styles.flexShrink, NUM_STYLE]} numberOfLines={1}>
            {card.closed
              ? `${card.issuer || "Card"} · Closed`
              : hasCredits
                ? `of ${formatCents(card.availableCents)} · ${feeLabel}`
                : `${card.issuer || "Card"}${card.openedOn ? ` · ${formatDate(card.openedOn, today)}` : ""}`}
          </Text>
          {!card.closed && card.breakEven ? (
            <Text
              style={[
                styles.compactStatus,
                NUM_STYLE,
                {
                  color:
                    card.breakEven.state === "covered"
                      ? colors.greenInk
                      : card.breakEven.state === "behind"
                        ? colors.amberInk
                        : colors.muted,
                },
              ]}
            >
              {card.breakEven.state === "covered" ? "Covered" : `${card.breakEven.pct}%`}
            </Text>
          ) : null}
        </View>

        {hasCredits ? (
          <View style={styles.compactMeterWrap}>
            <Meter
              value={card.capturedCents}
              max={card.availableCents}
              marker={card.annualFeeCents > 0 ? card.annualFeeCents : undefined}
              tone={card.capturedCents >= card.availableCents ? "green" : "dark"}
            />
          </View>
        ) : null}
      </View>
      <DisclosureChevron />
    </Pressable>
  );
});

function shortDue(daysLeft: number | null): string | null {
  if (daysLeft === null) return null;
  if (daysLeft <= 0) return "ends today";
  if (daysLeft === 1) return "1d left";
  return `${daysLeft}d left`;
}

function shortCurrency(currency: string): string {
  if (currency === "American Express Membership Rewards") return "Amex MR";
  if (currency === "Chase Ultimate Rewards") return "Chase UR";
  if (currency === "Capital One Venture Rewards") return "Venture";
  if (currency === "Alaska / Hawaiian Atmos Rewards") return "Atmos";
  if (currency === "American AAdvantage") return "AAdvantage";
  return currency;
}

const WhichCardPane = React.memo(function WhichCardPane({
  data,
  refreshing,
  busyKey,
  onRefresh,
  onAction,
  onOpenCard,
  onNavigateTab,
  onAddFirstCard,
}: {
  data: MobileBootstrap;
  refreshing: boolean;
  busyKey: string | null;
  onRefresh: () => void;
  onAction: (payload: MobileActionPayload, key: string) => Promise<void>;
  onOpenCard: (cardId: string) => void;
  onNavigateTab: (tab: TabKey) => void;
  onAddFirstCard: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tabBarClearance = useTabBarClearance();
  const [query, setQuery] = useState("");
  const [prioritizeBonus, setPrioritizeBonus] = useState(false);
  const [spendSheetOpen, setSpendSheetOpen] = useState(false);
  const [spendDraft, setSpendDraft] = useState<SpendProfile>(() =>
    normalizeSpendProfile(data.settings.spendProfile),
  );
  const [rotatingMap, setRotatingMap] = useState<Record<string, boolean>>(
    () => data.settings.rotatingActivations ?? {},
  );

  useEffect(() => {
    setSpendDraft(normalizeSpendProfile(data.settings.spendProfile));
  }, [data.settings.spendProfile]);

  useEffect(() => {
    setRotatingMap(data.settings.rotatingActivations ?? {});
  }, [data.settings.rotatingActivations]);

  const openCards = useMemo(() => data.cards.filter((c) => !c.closed), [data.cards]);
  const cardById = useMemo(() => new Map(openCards.map((c) => [c.id, c])), [openCards]);
  const catalogByKey = useMemo(() => new Map(data.catalog.map((c) => [c.key, c])), [data.catalog]);
  const valueByProgram = useMemo(
    () => new Map(data.points.programs.map((p) => [p.program, p.centsPerPoint])),
    [data.points.programs],
  );
  const valueOf = useCallback(
    (program: string) => valueByProgram.get(program) ?? 1,
    [valueByProgram],
  );
  const rotatingOptions = useMemo(
    () => ({ today: data.today, activations: rotatingMap }),
    [data.today, rotatingMap],
  );

  const rotatingCards = useMemo(() => {
    const seen = new Set<string>();
    const list: {
      card: MobileCard;
      info: NonNullable<ReturnType<typeof getRotatingQuarterInfo>>;
    }[] = [];
    for (const card of openCards) {
      if (!card.templateKey || seen.has(card.templateKey)) continue;
      const info = getRotatingQuarterInfo(card.templateKey, data.today);
      if (!info) continue;
      seen.add(card.templateKey);
      list.push({ card, info });
    }
    return list;
  }, [openCards, data.today]);

  const unusedCredits = useMemo<UnusedCreditInput[]>(
    () =>
      [...data.overview.soon, ...data.overview.later].map((s) => ({
        benefitId: s.benefit.id,
        benefitName: s.benefit.name,
        benefitNotes: s.benefit.notes,
        cardId: s.card.id,
        cardName: s.card.name,
        remainingCents: s.remainingCents,
        daysLeft: s.daysLeft,
        deadline: s.deadline,
      })),
    [data.overview.soon, data.overview.later],
  );

  const liveOffers = useMemo<LiveOfferInput[]>(
    () =>
      [...data.offers.strong, ...data.offers.weak].flatMap((g) =>
        g.items.map((item) => ({
          id: item.id,
          cardId: item.cardId,
          merchant: g.merchant,
          details: g.details,
          status: item.status,
          expiresOn: g.expiresOn,
          rate: g.rate,
          maxCents: g.maxCents,
        })),
      ),
    [data.offers.strong, data.offers.weak],
  );

  const activeBonuses = useMemo<ActiveBonusInput[]>(
    () =>
      data.overview.activeBonuses.map((b) => ({
        cardId: b.cardId,
        cardName: b.cardName,
        leftCents: b.msr.leftCents,
        targetCents: b.msr.requiredCents,
        spentCents: b.msr.spentCents,
        daysLeft: b.msr.daysLeft,
        bonusText: b.bonusText || null,
      })),
    [data.overview.activeBonuses],
  );

  const trimmed = query.trim();
  const cheatSheet = useMemo(
    () => buildCheatSheet(openCards, valueOf, rotatingOptions),
    [openCards, valueOf, rotatingOptions],
  );
  const cheatRows = useMemo(() => {
    const rows: [(typeof cheatSheet)[number], (typeof cheatSheet)[number] | null][] = [];
    for (let i = 0; i < cheatSheet.length; i += 2) {
      rows.push([cheatSheet[i]!, cheatSheet[i + 1] ?? null]);
    }
    return rows;
  }, [cheatSheet]);
  const spendAnalysis = useMemo(
    () =>
      analyzeWalletSpend({
        cards: openCards,
        catalogCandidates: data.catalog.map((c) => ({
          key: c.key,
          name: c.name,
          issuer: c.issuer,
          annualFeeCents: c.annualFeeCents,
        })),
        spendProfile: spendDraft,
        valueOf,
        rotatingOptions,
      }),
    [openCards, data.catalog, spendDraft, valueOf, rotatingOptions],
  );
  const rec = useMemo(
    () =>
      trimmed
        ? recommendCards({
            cards: openCards,
            query: trimmed,
            valueOf,
            credits: unusedCredits,
            offers: liveOffers,
            activeBonuses,
            today: data.today,
            prioritizeBonus,
            rotatingActivations: rotatingMap,
          })
        : null,
    [
      openCards,
      trimmed,
      valueOf,
      unusedCredits,
      liveOffers,
      activeBonuses,
      data.today,
      prioritizeBonus,
      rotatingMap,
    ],
  );

  const primaryBonus = activeBonuses[0] ?? null;
  const winner = rec?.picks[0] ?? null;
  const winnerCard = winner ? cardById.get(winner.cardId) : null;
  const runnerUps = rec ? rec.picks.slice(1) : [];

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: tabBarClearance + 18 }]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
      }
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <LargeTitleHeader title="Which card?" />

      {openCards.length === 0 ? (
        <SectionCard style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No open cards yet</Text>
          <Button label="Add a card" size="sm" icon="plus" onPress={onAddFirstCard} />
        </SectionCard>
      ) : (
        <>
          <SearchInput
            value={query}
            onChangeText={setQuery}
            placeholder="Store or category (Uber, Whole Foods, Hyatt…)"
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.catScrollView}
            contentContainerStyle={styles.catScroll}
          >
            {CATEGORIES.map((cat) => {
              const active =
                trimmed.toLowerCase() === cat.label.toLowerCase() ||
                trimmed.toLowerCase() === cat.id.toLowerCase();
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => {
                    tapHaptic();
                    setQuery(active ? "" : cat.label);
                  }}
                  style={[styles.catChip, active && styles.catChipActive]}
                >
                  <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                    {cat.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Active sign-up bonus toggle banner */}
          {primaryBonus ? (
            <SectionCard
              style={[
                styles.bonusBanner,
                prioritizeBonus && { backgroundColor: colors.primarySoft },
              ]}
            >
              <View style={styles.bonusBannerTop}>
                <View style={styles.bonusIconBox}>
                  <AppIcon
                    name="sparkles"
                    size={15}
                    color={prioritizeBonus ? colors.primary : colors.amberFill}
                    weight="semibold"
                  />
                </View>
                <View style={styles.flexShrink}>
                  <Text style={styles.bonusTitle} numberOfLines={1}>
                    {primaryBonus.cardName} bonus
                    {activeBonuses.length > 1 ? ` (+${activeBonuses.length - 1})` : ""}
                  </Text>
                  <Text style={[styles.compactSub, NUM_STYLE]} numberOfLines={1}>
                    {formatCents(primaryBonus.leftCents)} left
                    {primaryBonus.daysLeft !== null ? ` · ${primaryBonus.daysLeft}d left` : ""}
                  </Text>
                </View>
                <Button
                  label={prioritizeBonus ? "Prioritizing ✓" : "Prioritize"}
                  size="sm"
                  variant={prioritizeBonus ? "primary" : "secondary"}
                  onPress={() => {
                    tapHaptic();
                    setPrioritizeBonus((v) => !v);
                  }}
                />
              </View>
            </SectionCard>
          ) : null}

          {/* Quarterly 5% Rotating Categories */}
          {rotatingCards.length > 0 ? (
            <View style={styles.sectionGroup}>
              <SectionHeader title={`${rotatingCards[0]!.info.quarterLabel} 5% rotating`} />
              <GroupedCard>
                {rotatingCards.map(({ card, info }, idx) => {
                  const active = Boolean(rotatingMap[info.activationKey]);
                  return (
                    <React.Fragment key={info.activationKey}>
                      {idx > 0 ? <HairlineDivider inset={62} /> : null}
                      <View style={styles.offerBannerRow}>
                        <CardSwatch style={card.style} />
                        <View style={styles.flexShrink}>
                          <Text style={styles.offerBannerTitle} numberOfLines={1}>
                            {card.name}
                          </Text>
                          <Text style={styles.compactSub} numberOfLines={2}>
                            5% on {info.description}
                          </Text>
                        </View>
                        <Button
                          label={active ? "Active ✓" : "Activate"}
                          size="sm"
                          variant={active ? "primary" : "secondary"}
                          loading={busyKey === `rot:${info.activationKey}`}
                          onPress={() => {
                            const next = !active;
                            setRotatingMap((prev) => ({ ...prev, [info.activationKey]: next }));
                            void onAction(
                              {
                                type: "settings.toggleRotating",
                                key: info.activationKey,
                                active: next,
                              },
                              `rot:${info.activationKey}`,
                            );
                          }}
                        />
                      </View>
                    </React.Fragment>
                  );
                })}
              </GroupedCard>
            </View>
          ) : null}

          {/* Zero-typing Wallet Cheat Sheet */}
          {!rec ? (
            <>
              <View style={styles.sectionGroup}>
                <SectionHeader title="Wallet cheat sheet" trailing="Tap a category" />
                <View style={styles.cheatGrid}>
                  {cheatRows.map(([left, right]) => (
                    <View key={left.category} style={styles.cheatRow}>
                      {[left, right].map((item, colIdx) => {
                        if (!item) {
                          return <View key={`spacer-${colIdx}`} style={styles.cheatTileSpacer} />;
                        }
                        const card = item.pick ? cardById.get(item.pick.cardId) : null;
                        return (
                          <View key={item.category} style={styles.cheatCol}>
                            <ScalePressable
                              haptic
                              scaleTo={0.975}
                              onPress={() => setQuery(item.label)}
                              style={styles.cheatTile}
                            >
                              <View style={styles.cheatTileTop}>
                                <Text style={styles.cheatCat} numberOfLines={1}>
                                  {item.shortLabel.toUpperCase()}
                                </Text>
                                {item.pick ? (
                                  <View style={styles.cheatPctPill}>
                                    <Text style={[styles.cheatPct, NUM_STYLE]} numberOfLines={1}>
                                      ~{item.pick.returnPct}%
                                    </Text>
                                  </View>
                                ) : null}
                              </View>
                              <Text style={styles.cheatCardName} numberOfLines={1}>
                                {item.pick ? item.pick.cardName : "None"}
                              </Text>
                              <View style={styles.cheatCardRow}>
                                {card ? <CardSwatch style={card.style} size="sm" /> : null}
                                <Text
                                  style={[styles.cheatRate, styles.flexShrink, NUM_STYLE]}
                                  numberOfLines={1}
                                >
                                  {item.pick
                                    ? `${Number(item.pick.x.toFixed(1))}x ${shortCurrency(item.pick.currency)}`
                                    : "No catalog card"}
                                </Text>
                              </View>
                            </ScalePressable>
                          </View>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </View>

              {/* Monthly Spend Optimizer summary & top wallet upgrades */}
              <View style={styles.sectionGroup}>
                <SectionHeader
                  title="Spend optimizer"
                  trailing="Adjust spend"
                  onTrailingPress={() => setSpendSheetOpen(true)}
                />
                <SectionCard style={styles.optimizerCard}>
                  <View style={styles.optimizerTopRow}>
                    <View style={styles.flexShrink}>
                      <Text style={styles.microLabel}>PROJECTED ANNUAL REWARDS</Text>
                      <Text style={[styles.optimizerTotal, NUM_STYLE]}>
                        ~{formatCents(spendAnalysis.annualRewardsCents)}/yr
                      </Text>
                      <Text style={[styles.compactSub, NUM_STYLE]}>
                        {spendAnalysis.blendedReturnPct}% blended on{" "}
                        {formatCents(spendAnalysis.annualSpendCents)}/yr spend
                      </Text>
                    </View>
                    <Button
                      label="Edit spend"
                      size="sm"
                      variant="secondary"
                      onPress={() => setSpendSheetOpen(true)}
                    />
                  </View>

                  {spendAnalysis.recommendations.length > 0 ? (
                    <View style={styles.optimizerGapList}>
                      <Text style={styles.microLabel}>TOP WALLET UPGRADES</Text>
                      {spendAnalysis.recommendations.map((r, idx) => {
                        const catEntry = catalogByKey.get(r.templateKey);
                        return (
                          <React.Fragment key={r.templateKey}>
                            {idx > 0 ? <HairlineDivider inset={46} /> : null}
                            <View style={styles.optimizerGapRow}>
                              {catEntry ? <CardSwatch style={catEntry.style} size="sm" /> : null}
                              <View style={styles.flexShrink}>
                                <Text style={styles.offerBannerTitle} numberOfLines={1}>
                                  {r.name}
                                </Text>
                                <Text style={styles.compactSub} numberOfLines={1}>
                                  Upgrades {r.improvedCategories.join(", ")}
                                </Text>
                              </View>
                              <View style={styles.optimizerGapRight}>
                                <Text
                                  style={[
                                    styles.optimizerGain,
                                    { color: colors.greenInk },
                                    NUM_STYLE,
                                  ]}
                                >
                                  +{formatCents(r.extraAnnualRewardsCents)}/yr
                                </Text>
                                <Text style={[styles.cheatRate, NUM_STYLE]}>
                                  {formatSignedCents(r.netAnnualGainCents)} net
                                </Text>
                              </View>
                            </View>
                          </React.Fragment>
                        );
                      })}
                    </View>
                  ) : null}
                </SectionCard>
              </View>
            </>
          ) : (
            <>
              <View style={styles.resultHeaderRow}>
                <Text style={styles.resultContext} numberOfLines={1}>
                  {rec.isCategory ? rec.categoryLabel : `“${rec.query}” · ${rec.categoryLabel}`}
                  {rec.target.chain ? ` (${rec.target.chain})` : ""}
                </Text>
                <Pressable
                  hitSlop={8}
                  onPress={() => {
                    tapHaptic();
                    setQuery("");
                  }}
                >
                  <Text style={styles.resetLink}>Cheat sheet</Text>
                </Pressable>
              </View>

              {/* Unused credits to burn first */}
              {rec.matchedCredits.length > 0 ? (
                <View style={styles.sectionGroup}>
                  <SectionHeader title="Unused credit · 100% back" />
                  <GroupedCard>
                    {rec.matchedCredits.map((c, idx) => {
                      const due = shortDue(c.daysLeft);
                      return (
                        <React.Fragment key={`${c.cardId}:${c.benefitId}`}>
                          {idx > 0 ? <HairlineDivider inset={56} /> : null}
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                              tapHaptic();
                              onOpenCard(c.cardId);
                            }}
                            style={({ pressed }) => [
                              styles.offerBannerRow,
                              pressed && styles.rowPressed,
                            ]}
                          >
                            <View
                              style={[styles.creditIconBox, { backgroundColor: colors.amberFill }]}
                            >
                              <AppIcon name="gift.fill" size={14} color="#FFFFFF" />
                            </View>
                            <View style={styles.flexShrink}>
                              <Text style={styles.offerBannerTitle} numberOfLines={1}>
                                {c.benefitName}
                              </Text>
                              <Text style={[styles.compactSub, NUM_STYLE]} numberOfLines={1}>
                                {c.cardName}
                                {due ? ` · ${due}` : ""}
                              </Text>
                            </View>
                            <Badge label={`${formatCents(c.remainingCents)} left`} tone="amber" />
                            <DisclosureChevron />
                          </Pressable>
                        </React.Fragment>
                      );
                    })}
                  </GroupedCard>
                </View>
              ) : null}

              {/* Unlinked saved offers (offers without a specific cardId) */}
              {rec.matchedOffers.some((o) => !o.cardId) ? (
                <View style={styles.sectionGroup}>
                  <SectionHeader title={`Saved offers · ${trimmed}`} />
                  <GroupedCard>
                    {rec.matchedOffers
                      .filter((o) => !o.cardId)
                      .map((o, idx) => (
                        <React.Fragment key={o.id}>
                          {idx > 0 ? <HairlineDivider inset={16} /> : null}
                          <Pressable
                            onPress={() => {
                              tapHaptic();
                              onNavigateTab("offers");
                            }}
                            style={({ pressed }) => [
                              styles.offerBannerRow,
                              pressed && styles.rowPressed,
                            ]}
                          >
                            <AppIcon name="tag.fill" size={14} color={colors.greenFill} />
                            <View style={styles.flexShrink}>
                              <Text style={styles.offerBannerTitle} numberOfLines={1}>
                                {o.merchant}
                              </Text>
                              <Text style={styles.compactSub} numberOfLines={1}>
                                {o.details}
                              </Text>
                            </View>
                            <DisclosureChevron />
                          </Pressable>
                        </React.Fragment>
                      ))}
                  </GroupedCard>
                </View>
              ) : null}

              {/* #1 Winner Hero Card */}
              {!winner ? (
                <SectionCard>
                  <Text style={styles.compactSub}>
                    Link a card to a built-in template in card details to rank earn rates.
                  </Text>
                </SectionCard>
              ) : (
                (() => {
                  const from = winnerCard?.style.from ?? "#18181B";
                  const to = winnerCard?.style.to ?? "#27272A";
                  const lightFace = isLightHex(from);
                  const ink = lightFace ? "#111827" : "#FFFFFF";
                  const subInk = lightFace ? "rgba(17, 24, 39, 0.72)" : "rgba(255, 255, 255, 0.78)";
                  const pillBg = lightFace ? "rgba(255, 255, 255, 0.65)" : "rgba(0, 0, 0, 0.28)";
                  return (
                    <ScalePressable
                      haptic
                      scaleTo={0.985}
                      onPress={() => onOpenCard(winner.cardId)}
                      style={styles.winnerHeroShell}
                    >
                      <LinearGradient
                        colors={[from, to]}
                        start={{ x: 0.05, y: 0 }}
                        end={{ x: 0.95, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                      <LinearGradient
                        colors={[
                          lightFace ? "rgba(255,255,255,0.38)" : "rgba(255,255,255,0.2)",
                          "rgba(255,255,255,0.02)",
                          "rgba(0,0,0,0.22)",
                        ]}
                        locations={[0, 0.45, 1]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                      <View style={styles.winnerHeroInner}>
                        <View style={styles.winnerTopRow}>
                          <View style={[styles.winnerReasonPill, { backgroundColor: pillBg }]}>
                            <Text style={[styles.winnerReasonText, { color: ink }]}>
                              {winner.reasonLabel}
                            </Text>
                          </View>
                          <View style={styles.winnerMetricCol}>
                            <Text style={[styles.winnerPct, { color: ink }, NUM_STYLE]}>
                              {winner.reason === "credit"
                                ? "100%"
                                : `~${winner.effectiveReturnPct}%`}
                            </Text>
                            <Text style={[styles.winnerPctSub, { color: subInk }, NUM_STYLE]}>
                              {winner.reason === "credit"
                                ? "credit back"
                                : winner.offerBoostPct > 0
                                  ? `${winner.returnPct}% + ${winner.offerBoostPct}%`
                                  : "est. return"}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.winnerCardBlock}>
                          <Text style={[styles.winnerCardName, { color: ink }]} numberOfLines={1}>
                            {winner.cardName}
                          </Text>
                          <Text
                            style={[styles.winnerEarnLine, { color: subInk }, NUM_STYLE]}
                            numberOfLines={2}
                          >
                            {Number(winner.x.toFixed(2))}x {shortCurrency(winner.currency)}
                            {winner.currency !== "Cash back"
                              ? ` · ${formatCpp(winner.centsPerPoint)}`
                              : ""}
                            {winner.note ? ` · ${winner.note}` : ""}
                          </Text>
                        </View>

                        {winner.matchedOffers.length > 0 ? (
                          <View style={[styles.winnerCallout, { backgroundColor: pillBg }]}>
                            <AppIcon name="tag.fill" size={13} color={ink} />
                            <Text
                              style={[styles.winnerCalloutText, { color: ink }]}
                              numberOfLines={2}
                            >
                              {winner.matchedOffers[0]!.details || "Active offer"}
                              {winner.matchedOffers[0]!.status === "available"
                                ? " · Activate first"
                                : ""}
                            </Text>
                          </View>
                        ) : winner.matchedCredits.length > 0 ? (
                          <View style={[styles.winnerCallout, { backgroundColor: pillBg }]}>
                            <AppIcon name="gift.fill" size={13} color={ink} />
                            <Text
                              style={[styles.winnerCalloutText, { color: ink }, NUM_STYLE]}
                              numberOfLines={1}
                            >
                              {formatCents(winner.matchedCredits[0]!.remainingCents)}{" "}
                              {winner.matchedCredits[0]!.benefitName} left
                            </Text>
                          </View>
                        ) : winner.activeBonus ? (
                          <View style={[styles.winnerCallout, { backgroundColor: pillBg }]}>
                            <AppIcon name="sparkles" size={13} color={ink} />
                            <Text
                              style={[styles.winnerCalloutText, { color: ink }, NUM_STYLE]}
                              numberOfLines={1}
                            >
                              {formatCents(winner.activeBonus.leftCents)} left on sign-up bonus
                              {winner.activeBonus.daysLeft !== null
                                ? ` · ${winner.activeBonus.daysLeft}d`
                                : ""}
                            </Text>
                          </View>
                        ) : null}

                        {winner.portal &&
                        ["flights", "hotels", "travel"].includes(rec.target.category) ? (
                          <Text style={[styles.winnerTip, { color: subInk }]} numberOfLines={2}>
                            Tip: {winner.portal}
                          </Text>
                        ) : null}
                      </View>
                    </ScalePressable>
                  );
                })()
              )}

              {/* Runner-ups */}
              {runnerUps.length > 0 ? (
                <View style={styles.sectionGroup}>
                  <SectionHeader title="Runner-ups" trailing={`${runnerUps.length} cards`} />
                  <GroupedCard>
                    {runnerUps.map((p, idx) => {
                      const card = cardById.get(p.cardId);
                      return (
                        <React.Fragment key={p.cardId}>
                          {idx > 0 ? <HairlineDivider inset={74} /> : null}
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                              tapHaptic();
                              onOpenCard(p.cardId);
                            }}
                            style={({ pressed }) => [styles.pickRow, pressed && styles.rowPressed]}
                          >
                            {card ? <CardSwatch style={card.style} size="md" /> : null}
                            <View style={styles.flexShrink}>
                              <Text style={styles.compactName} numberOfLines={1}>
                                {p.cardName}
                              </Text>
                              <Text style={[styles.compactSub, NUM_STYLE]} numberOfLines={1}>
                                {Number(p.x.toFixed(2))}x {shortCurrency(p.currency)}
                                {p.currency !== "Cash back"
                                  ? ` · ${formatCpp(p.centsPerPoint)}`
                                  : ""}
                              </Text>
                              {p.matchedOffers.length > 0 ? (
                                <Text
                                  style={[styles.pickBoost, { color: colors.greenInk }]}
                                  numberOfLines={1}
                                >
                                  Offer: {p.matchedOffers[0]!.details}
                                </Text>
                              ) : p.matchedCredits.length > 0 ? (
                                <Text
                                  style={[styles.pickBoost, { color: colors.amberInk }, NUM_STYLE]}
                                  numberOfLines={1}
                                >
                                  {formatCents(p.matchedCredits[0]!.remainingCents)}{" "}
                                  {p.matchedCredits[0]!.benefitName}
                                </Text>
                              ) : p.note ? (
                                <Text style={styles.pickNote} numberOfLines={1}>
                                  {p.note}
                                </Text>
                              ) : null}
                            </View>
                            <View style={styles.pickRight}>
                              <Badge
                                label={p.reason === "credit" ? "100%" : `~${p.effectiveReturnPct}%`}
                                tone={p.matchedOffers.length > 0 ? "green" : "neutral"}
                              />
                              <DisclosureChevron />
                            </View>
                          </Pressable>
                        </React.Fragment>
                      );
                    })}
                  </GroupedCard>
                </View>
              ) : null}
            </>
          )}
        </>
      )}

      <Text style={styles.footNote}>Earn rates reviewed {formatDate(EARN_REVIEWED)}</Text>

      {/* Native iOS Monthly Spend Profile editor sheet */}
      <Modal
        visible={spendSheetOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSpendSheetOpen(false)}
      >
        <KeyboardAvoidingView
          style={[styles.sheetRoot, { paddingTop: Platform.OS === "android" ? insets.top : 0 }]}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ModalSheetHeader
            title="Monthly Spend Profile"
            subtitle={`~${formatCents(spendAnalysis.annualRewardsCents)}/yr (${spendAnalysis.blendedReturnPct}% blended)`}
            closeLabel="Done"
            onClose={() => setSpendSheetOpen(false)}
          />
          <ScrollView
            contentContainerStyle={[
              styles.sheetContent,
              { paddingBottom: Math.max(insets.bottom + 24, 32) },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <GroupedCard>
              {SPEND_CATEGORIES.map((cat, idx) => {
                const amt = spendDraft[cat.id];
                return (
                  <React.Fragment key={cat.id}>
                    {idx > 0 ? <HairlineDivider inset={16} /> : null}
                    <View style={styles.stepperRow}>
                      <View style={styles.flexShrink}>
                        <Text style={styles.offerBannerTitle}>{cat.label}</Text>
                        <Text style={[styles.compactSub, NUM_STYLE]}>
                          ${amt.toLocaleString("en-US")}/mo · ${(amt * 12).toLocaleString("en-US")}
                          /yr
                        </Text>
                      </View>
                      <View style={styles.stepperControls}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Decrease ${cat.label}`}
                          onPress={() => {
                            tapHaptic();
                            setSpendDraft((prev) => ({
                              ...prev,
                              [cat.id]: Math.max(0, prev[cat.id] - cat.step),
                            }));
                          }}
                          style={styles.stepBtn}
                        >
                          <Text style={styles.stepBtnText}>−</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Increase ${cat.label}`}
                          onPress={() => {
                            tapHaptic();
                            setSpendDraft((prev) => ({
                              ...prev,
                              [cat.id]: Math.min(cat.maxMonthlyDollars, prev[cat.id] + cat.step),
                            }));
                          }}
                          style={styles.stepBtn}
                        >
                          <Text style={styles.stepBtnText}>+</Text>
                        </Pressable>
                      </View>
                    </View>
                  </React.Fragment>
                );
              })}
            </GroupedCard>

            <Button
              label="Save spend profile"
              loading={busyKey === "settings.spendProfile"}
              onPress={() =>
                void onAction(
                  { type: "settings.saveSpendProfile", spendProfile: spendDraft },
                  "settings.spendProfile",
                ).then(() => setSpendSheetOpen(false))
              }
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </ScrollView>
  );
});

export const CardsScreen = React.memo(function CardsScreen({
  data,
  refreshing,
  busyKey,
  subTab,
  onSubTabChange,
  shareTemplateKey,
  onRefresh,
  onAction,
  onVoidAction,
  onOpenCard,
  onOpenCatchUp,
  onNavigateTab,
}: {
  data: MobileBootstrap;
  refreshing: boolean;
  busyKey: string | null;
  subTab: CardsSubTabKey;
  onSubTabChange: (tab: CardsSubTabKey) => void;
  shareTemplateKey?: string | null;
  onRefresh: () => void;
  onAction: (payload: MobileActionPayload, key: string) => Promise<string | undefined>;
  onVoidAction: (payload: MobileActionPayload, key: string) => Promise<void>;
  onOpenCard: (cardId: string) => void;
  onOpenCatchUp: () => void;
  onNavigateTab: (tab: TabKey) => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tabBarClearance = useTabBarClearance();

  const [viewMode, setViewMode] = useState<"wallet" | "list">("wallet");
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [addSheetTab, setAddSheetTab] = useState<AddSheetTab>("catalog");
  const [catalogFilter, setCatalogFilter] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState<string>(data.catalog[0]?.key ?? "");
  const [customName, setCustomName] = useState("");
  const [customIssuer, setCustomIssuer] = useState("");
  const [annualFee, setAnnualFee] = useState("");
  const [openedOn, setOpenedOn] = useState("");
  const [business, setBusiness] = useState(false);
  const [sheetText, setSheetText] = useState("");

  const [mountedSubTabs, setMountedSubTabs] = useState<Record<CardsSubTabKey, boolean>>({
    cards: true,
    pick: subTab === "pick",
    bonuses: subTab === "bonuses",
  });

  useEffect(() => {
    setMountedSubTabs((prev) => (prev[subTab] ? prev : { ...prev, [subTab]: true }));
  }, [subTab]);

  const handleAddFirstCard = useCallback(() => {
    onSubTabChange("cards");
    setAddSheetTab("catalog");
    setAddSheetOpen(true);
  }, [onSubTabChange]);

  const openCards = useMemo(() => data.cards.filter((c) => !c.closed), [data.cards]);
  const closedCards = useMemo(() => data.cards.filter((c) => c.closed), [data.cards]);

  const filteredCatalog = useMemo(() => {
    const q = catalogFilter.trim().toLowerCase();
    if (!q) return data.catalog;
    return data.catalog.filter(
      (c) => c.name.toLowerCase().includes(q) || c.issuer.toLowerCase().includes(q),
    );
  }, [catalogFilter, data.catalog]);

  async function submitAddCard() {
    const payload: MobileActionPayload =
      addSheetTab === "catalog"
        ? {
            type: "card.add",
            template: selectedTemplate,
            annualFee: annualFee.trim() || undefined,
            openedOn: openedOn.trim() || undefined,
          }
        : {
            type: "card.add",
            name: customName,
            issuer: customIssuer,
            annualFee: annualFee.trim() || "0",
            openedOn: openedOn.trim() || undefined,
            business,
          };

    const newCardId = await onAction(payload, "card.add");
    setAddSheetOpen(false);
    setCustomName("");
    setCustomIssuer("");
    setAnnualFee("");
    setOpenedOn("");
    if (newCardId) {
      onOpenCard(newCardId);
    }
  }

  return (
    <View style={styles.screenRoot}>
      <View style={styles.subTabHeader}>
        <SegmentedBar<CardsSubTabKey> options={SUB_TABS} value={subTab} onChange={onSubTabChange} />
      </View>

      <View style={styles.subTabHost}>
        <View
          style={subTab === "cards" ? styles.subPaneActive : styles.subPaneHidden}
          pointerEvents={subTab === "cards" ? "auto" : "none"}
          accessibilityElementsHidden={subTab !== "cards"}
          importantForAccessibility={subTab === "cards" ? "auto" : "no-hide-descendants"}
        >
          <ScrollView
            removeClippedSubviews={Platform.OS === "android"}
            contentContainerStyle={[styles.content, { paddingBottom: tabBarClearance + 22 }]}
            refreshControl={
              <RefreshControl
                refreshing={subTab === "cards" && refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
              />
            }
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <LargeTitleHeader
              title="Wallet"
              eyebrow={`${openCards.length} open${closedCards.length > 0 ? ` · ${closedCards.length} closed` : ""}`}
              right={
                <>
                  <IconButton
                    icon={viewMode === "wallet" ? "list.bullet" : "rectangle.stack"}
                    label={viewMode === "wallet" ? "Switch to list view" : "Switch to wallet stack"}
                    onPress={() => setViewMode((v) => (v === "wallet" ? "list" : "wallet"))}
                  />
                  <IconButton
                    icon="tray.and.arrow.down"
                    label="Import statement"
                    onPress={onOpenCatchUp}
                  />
                  <IconButton
                    icon="plus"
                    label="Add card"
                    tone="primary"
                    onPress={() => {
                      setAddSheetTab("catalog");
                      setAddSheetOpen(true);
                    }}
                  />
                </>
              }
            />

            {openCards.length === 0 ? (
              <SectionCard style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>Your wallet is empty</Text>
                <Text style={styles.compactSub}>
                  Pick from {data.catalog.length} built-in card templates or paste a sheet.
                </Text>
                <Button
                  label="Add your first card"
                  icon="plus"
                  onPress={() => {
                    setAddSheetTab("catalog");
                    setAddSheetOpen(true);
                  }}
                />
              </SectionCard>
            ) : viewMode === "wallet" ? (
              <WalletCardStack cards={openCards} onOpenCard={onOpenCard} />
            ) : (
              <GroupedCard>
                {openCards.map((card, idx) => (
                  <React.Fragment key={card.id}>
                    {idx > 0 ? <HairlineDivider inset={74} /> : null}
                    <CompactCardRow card={card} today={data.today} onOpenCard={onOpenCard} />
                  </React.Fragment>
                ))}
              </GroupedCard>
            )}

            {closedCards.length > 0 ? (
              <CollapsibleSection title="Closed cards" countLabel={`${closedCards.length}`}>
                {() => (
                  <View style={styles.closedList}>
                    {closedCards.map((card, idx) => (
                      <React.Fragment key={card.id}>
                        {idx > 0 ? <HairlineDivider inset={58} /> : null}
                        <CompactCardRow card={card} today={data.today} onOpenCard={onOpenCard} />
                      </React.Fragment>
                    ))}
                  </View>
                )}
              </CollapsibleSection>
            ) : null}

            <Text style={styles.footNote}>
              Card catalog reviewed {formatDate(data.catalogReviewed)}
            </Text>
          </ScrollView>
        </View>

        {mountedSubTabs.pick ? (
          <View
            style={subTab === "pick" ? styles.subPaneActive : styles.subPaneHidden}
            pointerEvents={subTab === "pick" ? "auto" : "none"}
            accessibilityElementsHidden={subTab !== "pick"}
            importantForAccessibility={subTab === "pick" ? "auto" : "no-hide-descendants"}
          >
            <WhichCardPane
              data={data}
              refreshing={subTab === "pick" && refreshing}
              busyKey={subTab === "pick" ? busyKey : null}
              onRefresh={onRefresh}
              onAction={onVoidAction}
              onOpenCard={onOpenCard}
              onNavigateTab={onNavigateTab}
              onAddFirstCard={handleAddFirstCard}
            />
          </View>
        ) : null}

        {mountedSubTabs.bonuses ? (
          <View
            style={subTab === "bonuses" ? styles.subPaneActive : styles.subPaneHidden}
            pointerEvents={subTab === "bonuses" ? "auto" : "none"}
            accessibilityElementsHidden={subTab !== "bonuses"}
            importantForAccessibility={subTab === "bonuses" ? "auto" : "no-hide-descendants"}
          >
            <BonusesScreen
              data={data}
              refreshing={subTab === "bonuses" && refreshing}
              busyKey={subTab === "bonuses" ? busyKey : null}
              onRefresh={onRefresh}
              onAction={onVoidAction}
              initialShareTemplateKey={shareTemplateKey}
            />
          </View>
        ) : null}
      </View>

      {/* Native iOS sheet for adding a card or importing a spreadsheet */}
      <Modal
        visible={addSheetOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setAddSheetOpen(false)}
      >
        <KeyboardAvoidingView
          style={[styles.sheetRoot, { paddingTop: Platform.OS === "android" ? insets.top : 0 }]}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ModalSheetHeader
            title="Add Card"
            onClose={() => setAddSheetOpen(false)}
            closeLabel="Cancel"
          />

          <ScrollView
            contentContainerStyle={[
              styles.sheetContent,
              { paddingBottom: Math.max(insets.bottom + 24, 32) },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <SegmentedBar<AddSheetTab>
              options={ADD_SHEET_TABS}
              value={addSheetTab}
              onChange={setAddSheetTab}
            />

            {addSheetTab === "import" ? (
              <SectionCard style={styles.panelGap}>
                <FieldInput
                  label="Paste spreadsheet rows"
                  value={sheetText}
                  onChangeText={setSheetText}
                  multiline
                  placeholder={
                    "Amex Platinum\t2024-03-12\t$695\nChase Sapphire Preferred\t2023-08-01\t$95"
                  }
                  hint="Tab- or comma-separated lines with card name, open date, and annual fee."
                />
                <Button
                  label="Import cards"
                  loading={busyKey === "card.importSheet"}
                  onPress={() =>
                    void onAction(
                      { type: "card.importSheet", sheet: sheetText },
                      "card.importSheet",
                    ).then(() => {
                      setSheetText("");
                      setAddSheetOpen(false);
                    })
                  }
                />
              </SectionCard>
            ) : (
              <>
                {addSheetTab === "catalog" ? (
                  <>
                    <SearchInput
                      value={catalogFilter}
                      onChangeText={setCatalogFilter}
                      placeholder="Search Platinum, Sapphire, Venture X…"
                    />
                    <GroupedCard>
                      {filteredCatalog.slice(0, 14).map((t, idx) => {
                        const active = t.key === selectedTemplate;
                        return (
                          <React.Fragment key={t.key}>
                            {idx > 0 ? <HairlineDivider inset={62} /> : null}
                            <ScalePressable
                              haptic
                              scaleTo={0.99}
                              onPress={() => {
                                setSelectedTemplate(t.key);
                                setAnnualFee(centsToInputDollars(t.annualFeeCents));
                              }}
                              style={[styles.templateRow, active && styles.templateRowActive]}
                            >
                              <CardSwatch style={t.style} />
                              <View style={styles.flexShrink}>
                                <Text style={styles.templateName} numberOfLines={1}>
                                  {t.name}
                                </Text>
                                <Text style={[styles.compactSub, NUM_STYLE]} numberOfLines={1}>
                                  {t.issuer} · {formatCents(t.annualFeeCents)}/yr
                                </Text>
                              </View>
                              {active ? (
                                <AppIcon
                                  name="checkmark.circle.fill"
                                  size={20}
                                  color={colors.primary}
                                />
                              ) : null}
                            </ScalePressable>
                          </React.Fragment>
                        );
                      })}
                    </GroupedCard>
                  </>
                ) : (
                  <SectionCard style={styles.panelGap}>
                    <FieldInput
                      label="Card name"
                      value={customName}
                      onChangeText={setCustomName}
                      placeholder="Bilt Palladium"
                    />
                    <FieldInput
                      label="Issuer"
                      value={customIssuer}
                      onChangeText={setCustomIssuer}
                      placeholder="Chase, Amex, Citi…"
                    />
                    <View style={styles.switchRow}>
                      <Text style={styles.switchLabel}>Business card</Text>
                      <Switch value={business} onValueChange={setBusiness} />
                    </View>
                  </SectionCard>
                )}

                <SectionCard style={styles.panelGap}>
                  <View style={styles.twoCol}>
                    <View style={styles.flexShrink}>
                      <FieldInput
                        label="Opened (optional)"
                        value={openedOn}
                        onChangeText={setOpenedOn}
                        placeholder="YYYY-MM-DD"
                        autoCapitalize="none"
                      />
                    </View>
                    <View style={styles.flexShrink}>
                      <FieldInput
                        label="Annual fee ($)"
                        value={annualFee}
                        onChangeText={setAnnualFee}
                        placeholder="95"
                        keyboardType="decimal-pad"
                      />
                    </View>
                  </View>
                  <Button
                    label="Add card"
                    loading={busyKey === "card.add"}
                    onPress={() => void submitAddCard()}
                  />
                </SectionCard>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
});

const makeStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    screenRoot: {
      flex: 1,
      backgroundColor: COLORS.bg,
    },
    subTabHeader: {
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 6,
      backgroundColor: COLORS.bg,
    },
    subTabHost: {
      flex: 1,
      position: "relative",
      overflow: "hidden",
    },
    subPaneActive:
      Platform.OS === "android"
        ? { flex: 1 }
        : {
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            opacity: 1,
            zIndex: 1,
          },
    subPaneHidden:
      Platform.OS === "android"
        ? { display: "none" }
        : {
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            opacity: 0,
            zIndex: 0,
          },
    content: {
      paddingHorizontal: 16,
      paddingTop: 6,
      gap: 16,
    },
    flexShrink: {
      flex: 1,
      minWidth: 0,
    },
    sectionGroup: {
      gap: 0,
    },
    rowPressed: {
      opacity: 0.65,
    },
    compactRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 12,
    },
    compactBody: {
      flex: 1,
      gap: 3,
    },
    compactTopLine: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      gap: 8,
    },
    compactName: {
      fontSize: 16,
      fontWeight: "600",
      color: COLORS.ink,
      letterSpacing: -0.25,
    },
    compactAmount: {
      fontSize: 16,
      fontWeight: "700",
      color: COLORS.ink,
      letterSpacing: -0.2,
    },
    compactSubLine: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    compactSub: {
      fontSize: 13,
      color: COLORS.muted,
    },
    compactStatus: {
      fontSize: 12.5,
      fontWeight: "600",
    },
    compactMeterWrap: {
      marginTop: 4,
    },
    closedList: {
      marginHorizontal: -16,
      marginVertical: -16,
    },
    emptyCard: {
      alignItems: "flex-start",
      gap: 10,
    },
    emptyTitle: {
      fontSize: 17,
      fontWeight: "600",
      color: COLORS.ink,
    },
    catScrollView: {
      marginHorizontal: -16,
    },
    catScroll: {
      flexDirection: "row",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 2,
    },
    catChip: {
      minHeight: 34,
      paddingHorizontal: 13,
      borderRadius: 999,
      backgroundColor: COLORS.card,
      alignItems: "center",
      justifyContent: "center",
    },
    catChipActive: {
      backgroundColor: COLORS.primary,
    },
    catChipText: {
      fontSize: 14,
      fontWeight: "500",
      color: COLORS.ink,
    },
    catChipTextActive: {
      color: COLORS.primaryInk,
      fontWeight: "600",
    },
    offerBannerRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 10,
    },
    offerBannerTitle: {
      fontSize: 15,
      fontWeight: "600",
      color: COLORS.ink,
    },
    creditIconBox: {
      width: 30,
      height: 30,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    bonusBanner: {
      padding: 13,
    },
    bonusBannerTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    bonusIconBox: {
      width: 30,
      height: 30,
      borderRadius: 9,
      backgroundColor: COLORS.subtle,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    bonusTitle: {
      fontSize: 14.5,
      fontWeight: "600",
      color: COLORS.ink,
      letterSpacing: -0.2,
    },
    cheatGrid: {
      gap: 10,
    },
    cheatRow: {
      flexDirection: "row",
      gap: 10,
    },
    cheatCol: {
      flex: 1,
      minWidth: 0,
    },
    cheatTile: {
      flex: 1,
      width: "100%",
      minWidth: 0,
      backgroundColor: COLORS.card,
      borderRadius: 16,
      padding: 14,
      gap: 8,
    },
    cheatTileSpacer: {
      flex: 1,
    },
    cheatTileTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 6,
    },
    microLabel: {
      fontSize: 11,
      fontWeight: "700",
      letterSpacing: 0.5,
      color: COLORS.muted,
    },
    cheatCat: {
      fontSize: 11,
      fontWeight: "700",
      letterSpacing: 0.5,
      color: COLORS.muted,
      flex: 1,
      minWidth: 0,
    },
    cheatPctPill: {
      backgroundColor: COLORS.greenBg,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
      flexShrink: 0,
    },
    cheatPct: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.greenInk,
    },
    cheatCardRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    cheatCardName: {
      fontSize: 14.5,
      fontWeight: "600",
      color: COLORS.ink,
      letterSpacing: -0.25,
    },
    cheatRate: {
      fontSize: 12,
      color: COLORS.muted,
    },
    optimizerCard: {
      gap: 12,
    },
    optimizerTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    optimizerTotal: {
      fontSize: 22,
      fontWeight: "700",
      color: COLORS.ink,
      letterSpacing: -0.4,
      marginTop: 2,
    },
    optimizerGapList: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: COLORS.border,
      paddingTop: 10,
      gap: 8,
    },
    optimizerGapRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 4,
    },
    optimizerGapRight: {
      alignItems: "flex-end",
      gap: 1,
    },
    optimizerGain: {
      fontSize: 14,
      fontWeight: "700",
    },
    stepperRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 11,
      gap: 12,
    },
    stepperControls: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    stepBtn: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: COLORS.subtle,
      alignItems: "center",
      justifyContent: "center",
    },
    stepBtnText: {
      fontSize: 20,
      fontWeight: "600",
      color: COLORS.ink,
    },
    resultHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingHorizontal: 4,
    },
    resultContext: {
      fontSize: 13.5,
      fontWeight: "500",
      color: COLORS.muted,
      flex: 1,
    },
    resetLink: {
      fontSize: 13.5,
      fontWeight: "600",
      color: COLORS.primary,
    },
    winnerHeroShell: {
      borderRadius: 20,
      overflow: "hidden",
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.16,
      shadowRadius: 18,
      elevation: 4,
    },
    winnerHeroInner: {
      padding: 18,
      gap: 12,
    },
    winnerTopRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 12,
    },
    winnerReasonPill: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      alignSelf: "flex-start",
    },
    winnerReasonText: {
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 0.1,
    },
    winnerMetricCol: {
      alignItems: "flex-end",
    },
    winnerPct: {
      fontSize: 28,
      fontWeight: "800",
      letterSpacing: -0.7,
    },
    winnerPctSub: {
      fontSize: 11.5,
      fontWeight: "600",
    },
    winnerCardBlock: {
      gap: 3,
    },
    winnerCardName: {
      fontSize: 21,
      fontWeight: "700",
      letterSpacing: -0.45,
    },
    winnerEarnLine: {
      fontSize: 13.5,
      fontWeight: "500",
    },
    winnerCallout: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 11,
      paddingVertical: 8,
      borderRadius: 12,
    },
    winnerCalloutText: {
      fontSize: 13,
      fontWeight: "600",
      flex: 1,
    },
    winnerTip: {
      fontSize: 12,
    },
    pickRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 12,
    },
    pickBoost: {
      fontSize: 12.5,
      fontWeight: "600",
      marginTop: 2,
    },
    pickNote: {
      fontSize: 12,
      color: COLORS.muted,
      marginTop: 2,
    },
    pickRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    footNote: {
      fontSize: 12,
      color: COLORS.faint,
      textAlign: "center",
      paddingTop: 4,
    },
    sheetRoot: {
      flex: 1,
      backgroundColor: COLORS.bg,
    },
    sheetContent: {
      paddingHorizontal: 16,
      paddingTop: 14,
      gap: 16,
    },
    panelGap: {
      gap: 12,
    },
    templateRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 11,
      gap: 12,
    },
    templateRowActive: {
      backgroundColor: COLORS.primarySoft,
    },
    templateName: {
      fontSize: 15.5,
      fontWeight: "600",
      color: COLORS.ink,
      letterSpacing: -0.2,
    },
    twoCol: {
      flexDirection: "row",
      gap: 10,
    },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 40,
    },
    switchLabel: {
      fontSize: 16,
      color: COLORS.ink,
    },
  });
