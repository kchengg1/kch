import React, { useMemo, useState } from "react";
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  AppIcon,
  Badge,
  Button,
  CardSwatch,
  CollapsibleSection,
  DisclosureChevron,
  GroupedCard,
  HairlineDivider,
  IconButton,
  LargeTitleHeader,
  Meter,
  NUM_STYLE,
  ScalePressable,
  SectionCard,
  SectionHeader,
  useTabBarClearance,
  useTheme,
  useThemedStyles,
  type SFSymbol,
  type ThemeColors,
} from "../components/ui";
import {
  CircularProgressRing,
  CumulativeAreaChart,
  MiniSparkline,
} from "../components/PerksCharts";
import { SwipeableCreditRow } from "../components/SwipeableCreditRow";
import { buildMonthlyCaptureSeries } from "../lib/insights";
import {
  CloseoutRitualCard,
  MonthlyStreakPill,
  MonthlyWrappedCard,
  PushOptInBanner,
  WinBackBanner,
} from "../components/EngagementCards";
import { SeasonalParticles, useSeasonalTheme } from "../components/SeasonalEffects";
import {
  centsToInputDollars,
  dueLabel,
  formatCents,
  formatDate,
  formatSignedCents,
} from "../lib/format";
import { successHaptic, tapHaptic } from "../lib/haptics";
import type { MobileActionPayload, MobileBootstrap, TabKey } from "../types";

function AlertBannerRow({
  icon,
  iconBg,
  title,
  subtitle,
  trailing,
  onPress,
}: {
  icon: SFSymbol;
  iconBg: string;
  title: string;
  subtitle: string;
  trailing?: React.ReactNode;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tapHaptic();
        onPress();
      }}
      style={({ pressed }) => [styles.alertRow, pressed && styles.rowPressed]}
    >
      <View style={[styles.alertIconBox, { backgroundColor: iconBg }]}>
        <AppIcon name={icon} size={14} color="#FFFFFF" weight="semibold" />
      </View>
      <View style={styles.flexShrink}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {trailing ?? <DisclosureChevron />}
    </Pressable>
  );
}

export const OverviewScreen = React.memo(function OverviewScreen({
  data,
  refreshing,
  busyKey,
  onRefresh,
  onAction,
  onOpenCard,
  onOpenCatchUp,
  onOpenNotifications,
  onOpenSettings,
  onOpenYearEnd,
  onOpenNews,
  onOpenReferrals,
  onOpenWhichCard,
  onOpenOffers,
  onOpenCertificates,
  onNavigateTab,
  showPushOptIn,
  pushOptInBusy,
  onEnablePush,
  onDismissPush,
  wrappedCollapsed,
  onToggleWrapped,
}: {
  data: MobileBootstrap;
  refreshing: boolean;
  busyKey: string | null;
  onRefresh: () => void;
  onAction: (payload: MobileActionPayload, key: string) => Promise<void>;
  onOpenCard: (cardId: string) => void;
  onOpenCatchUp: () => void;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onOpenYearEnd: (initialTab?: "expiring" | "jan1") => void;
  onOpenNews: () => void;
  onOpenReferrals: (templateKey?: string) => void;
  onOpenWhichCard: () => void;
  onOpenOffers: () => void;
  onOpenCertificates: () => void;
  onNavigateTab: (tab: TabKey) => void;
  showPushOptIn: boolean;
  pushOptInBusy: boolean;
  onEnablePush: () => void;
  onDismissPush: () => void;
  wrappedCollapsed: boolean;
  onToggleWrapped: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tabBarClearance = useTabBarClearance();
  const season = useSeasonalTheme(data.today);

  const [heroExpanded, setHeroExpanded] = useState(false);
  const [dueFilter, setDueFilter] = useState<"open" | "used">("open");
  const [creditSwiping, setCreditSwiping] = useState(false);
  const [spentDrafts, setSpentDrafts] = useState<Record<string, string>>({});
  const [editingBonusCardId, setEditingBonusCardId] = useState<string | null>(null);
  const [targetDrafts, setTargetDrafts] = useState<Record<string, string>>({});
  const [editingTargetId, setEditingTargetId] = useState<string | null>(null);
  const [showAllFees, setShowAllFees] = useState(false);

  const year = data.today.slice(0, 4);
  const openCards = useMemo(() => data.cards.filter((c) => !c.closed), [data.cards]);
  const pnl = data.overview.pnl;
  const fees = pnl.annualFeesCents || data.overview.annualFeesCents;
  const captured = Math.max(pnl.totalValueCents, data.overview.capturedCents);
  const netCents = fees > 0 ? captured - fees : captured;
  const returnPct = fees > 0 ? Math.round((netCents / fees) * 100) : null;

  const monthlySeries = useMemo(() => buildMonthlyCaptureSeries(data), [data]);
  const sparkValues = useMemo(() => {
    const end = monthlySeries.currentMonthIndex + 1;
    const start = Math.max(0, end - 6);
    const slice = monthlySeries.points.slice(start, end).map((p) => p.valueCents);
    return slice.length >= 2 ? slice : [0, captured];
  }, [monthlySeries, captured]);

  const soonRemainingCents = useMemo(
    () => data.overview.soon.reduce((sum, s) => sum + Math.max(0, s.remainingCents), 0),
    [data.overview.soon],
  );
  const goalDenom = Math.max(
    data.overview.availableCents,
    data.overview.capturedCents + soonRemainingCents,
  );
  const goalPct =
    goalDenom > 0
      ? Math.min(100, Math.round((data.overview.capturedCents / goalDenom) * 100))
      : data.overview.soon.length === 0
        ? 100
        : 0;
  const allDueDone = data.overview.soon.length === 0;

  // Current-period used credits for the inline "Used" tab
  const usedCurrentCredits = useMemo(() => {
    const list: {
      benefitId: string;
      periodKey: string;
      benefitName: string;
      cardId: string;
      cardName: string;
      cardStyle: (typeof data.cards)[number]["style"];
      usedCents: number;
    }[] = [];
    for (const card of openCards) {
      for (const benefit of card.benefits) {
        for (const p of benefit.periods) {
          if (p.current && p.usedCents > 0) {
            list.push({
              benefitId: benefit.id,
              periodKey: p.key,
              benefitName: benefit.name,
              cardId: card.id,
              cardName: card.name,
              cardStyle: card.style,
              usedCents: p.usedCents,
            });
          }
        }
      }
    }
    return list;
  }, [openCards]);

  const topBonus = data.overview.activeBonuses[0] ?? null;
  const nextFee = data.overview.feesDue[0] ?? null;
  const nextCert = data.overview.expiringCertificates[0] ?? null;
  const latestNews = data.news?.releases[0] ?? null;
  const hasReferralsPrompt =
    data.referrals.mine.length === 0 && data.referrals.shareableCards.length > 0;

  const alertRows: React.ReactNode[] = [];
  if (data.yearEnd.inWindow) {
    alertRows.push(
      <AlertBannerRow
        key="year-end"
        icon="calendar.badge.clock"
        iconBg={colors.amberFill}
        title="Year-end checklist"
        subtitle={
          data.yearEnd.expiringCount > 0
            ? `${formatCents(data.yearEnd.expiringCents)} resets Jan 1 · ${data.yearEnd.daysLeft}d left`
            : `${data.yearEnd.daysLeft}d until Dec 31`
        }
        onPress={() => onOpenYearEnd("expiring")}
      />,
    );
    if (data.yearEnd.jan1Preview.credits.length > 0) {
      const jan1 = data.yearEnd.jan1Preview;
      alertRows.push(
        <AlertBannerRow
          key="jan1-preview"
          icon="sparkles"
          iconBg={colors.greenFill}
          title={`Preview Jan 1, ${jan1.nextYear} reset`}
          subtitle={`${formatCents(jan1.totalUnlockingCents)} unlocking · ${jan1.credits.length} credits in ${jan1.daysUntilReset}d`}
          onPress={() => onOpenYearEnd("jan1")}
        />,
      );
    }
  }
  for (const u of data.overview.catalogUpdateCards) {
    alertRows.push(
      <AlertBannerRow
        key={`catalog:${u.cardId}`}
        icon="arrow.triangle.2.circlepath"
        iconBg={colors.primary}
        title={`${u.cardName} updated`}
        subtitle={u.summary.join(" · ")}
        trailing={
          <Button
            label="Apply"
            size="sm"
            loading={busyKey === `catalog.apply:${u.cardId}`}
            onPress={() =>
              void onAction(
                { type: "card.applyCatalogUpdates", cardId: u.cardId },
                `catalog.apply:${u.cardId}`,
              )
            }
          />
        }
        onPress={() => onOpenCard(u.cardId)}
      />,
    );
  }
  if (latestNews) {
    alertRows.push(
      <AlertBannerRow
        key="news"
        icon="newspaper.fill"
        iconBg="#5856D6"
        title="Card news & changes"
        subtitle={
          latestNews.myCardsCount > 0
            ? `${latestNews.myCardsCount} ${latestNews.myCardsCount === 1 ? "card" : "cards"} you hold · ${formatDate(latestNews.date, data.today)}`
            : `${latestNews.items.length} updates · ${formatDate(latestNews.date, data.today)}`
        }
        onPress={onOpenNews}
      />,
    );
  }
  if (hasReferralsPrompt) {
    alertRows.push(
      <AlertBannerRow
        key="referrals"
        icon="link"
        iconBg={colors.greenFill}
        title="Share referral links"
        subtitle={`${data.referrals.shareableCards.length} shareable cards in your wallet`}
        onPress={() => onOpenReferrals(data.referrals.shareableCards[0]?.templateKey)}
      />,
    );
  }

  return (
    <View style={styles.screenRoot}>
      <ScrollView
        scrollEnabled={!creditSwiping}
        removeClippedSubviews={Platform.OS === "android"}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarClearance + 22 }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <LargeTitleHeader
          title="Today"
          eyebrow={formatDate(data.today)}
          right={
            <>
              {openCards.length > 0 ? (
                <IconButton
                  icon="magnifyingglass"
                  label="Which card should I use?"
                  onPress={onOpenWhichCard}
                  size={40}
                />
              ) : null}
              <View style={styles.bellWrap}>
                <IconButton
                  icon={data.notifications.unreadCount > 0 ? "bell.badge.fill" : "bell"}
                  label={
                    data.notifications.unreadCount > 0
                      ? `Notifications (${data.notifications.unreadCount} unread)`
                      : "Notifications"
                  }
                  onPress={onOpenNotifications}
                  size={40}
                />
                {data.notifications.unreadCount > 0 ? (
                  <View style={styles.bellBadge} pointerEvents="none">
                    <Text style={[styles.bellBadgeText, NUM_STYLE]}>
                      {data.notifications.unreadCount > 99
                        ? "99+"
                        : String(data.notifications.unreadCount)}
                    </Text>
                  </View>
                ) : null}
              </View>
              <IconButton
                icon="tray.and.arrow.down"
                label="Import statement"
                onPress={onOpenCatchUp}
                size={40}
              />
              <IconButton icon="gearshape" label="Settings" onPress={onOpenSettings} size={40} />
            </>
          }
        />

        {/* Concept B Asymmetric Bento Hero (Crisp White Expandable Net Value + Goal Ring) */}
        {heroExpanded ? (
          <SectionCard style={styles.expandedHeroCard}>
            <View style={styles.heroHeaderRow}>
              <View style={styles.flexShrink}>
                <Text style={styles.bentoEyebrow}>{year} net value</Text>
                <Text style={[styles.heroAmountLg, NUM_STYLE]}>{formatSignedCents(netCents)}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Collapse chart"
                onPress={() => {
                  tapHaptic();
                  setHeroExpanded(false);
                }}
                style={({ pressed }) => [styles.collapsePill, pressed && styles.rowPressed]}
              >
                <AppIcon
                  name="arrow.down.right.and.arrow.up.left"
                  size={12}
                  color={colors.ink}
                  weight="semibold"
                />
                <Text style={styles.collapsePillText}>Compact</Text>
              </Pressable>
            </View>

            <View style={styles.heroMetaRow}>
              {returnPct !== null ? (
                <View
                  style={[
                    styles.statusPill,
                    { backgroundColor: netCents >= 0 ? colors.greenBg : colors.amberBg },
                  ]}
                >
                  <AppIcon
                    name="arrow.up.right"
                    size={12}
                    color={netCents >= 0 ? colors.greenInk : colors.amberInk}
                    weight="bold"
                  />
                  <Text
                    style={[
                      styles.statusPillText,
                      NUM_STYLE,
                      { color: netCents >= 0 ? colors.greenInk : colors.amberInk },
                    ]}
                  >
                    {returnPct >= 0 ? `${returnPct}% return` : `${returnPct}% vs fees`}
                  </Text>
                </View>
              ) : null}
              <Text style={[styles.heroSubText, NUM_STYLE]} numberOfLines={1}>
                {formatCents(captured)} captured{fees > 0 ? ` · ${formatCents(fees)} fees` : ""}
              </Text>
            </View>

            <CumulativeAreaChart points={monthlySeries.points} feesCents={fees} height={148} />

            <View style={styles.expandedFooter}>
              <CircularProgressRing pct={goalPct} size={38} stroke={4} done={allDueDone} />
              <View style={styles.flexShrink}>
                <Text style={[styles.expandedFootTitle, NUM_STYLE]} numberOfLines={1}>
                  {allDueDone
                    ? "All upcoming credits captured"
                    : `${formatCents(soonRemainingCents)} left in ${data.overview.soon.length} upcoming credits`}
                </Text>
                <Text style={styles.expandedFootSub} numberOfLines={1}>
                  {monthlySeries.breakEvenMonth
                    ? `Crossed annual fees in ${monthlySeries.breakEvenMonth} · Tap chart to inspect`
                    : "Tap any month on the chart to inspect"}
                </Text>
              </View>
            </View>
          </SectionCard>
        ) : (
          <View style={styles.bentoRow}>
            {/* Left 1.24fr: Crisp White Net Value Tile (tap to expand 12-month chart) */}
            <ScalePressable
              haptic
              scaleTo={0.985}
              onPress={() => setHeroExpanded(true)}
              accessibilityLabel="2026 net value. Tap to expand 12-month chart."
              style={[styles.bentoTile, styles.bentoLeft]}
            >
              <View style={styles.bentoTop}>
                <View style={styles.bentoLabelRow}>
                  <Text style={styles.bentoEyebrow} numberOfLines={1}>
                    {year} net value
                  </Text>
                  <View style={styles.expandChip}>
                    <AppIcon
                      name="arrow.up.left.and.arrow.down.right"
                      size={11}
                      color={colors.muted}
                      weight="semibold"
                    />
                  </View>
                </View>
                <Text style={[styles.heroAmount, NUM_STYLE]} numberOfLines={1} adjustsFontSizeToFit>
                  {formatSignedCents(netCents)}
                </Text>
                {returnPct !== null ? (
                  <View
                    style={[
                      styles.statusPill,
                      {
                        marginTop: 6,
                        backgroundColor: netCents >= 0 ? colors.greenBg : colors.amberBg,
                      },
                    ]}
                  >
                    <AppIcon
                      name="arrow.up.right"
                      size={11}
                      color={netCents >= 0 ? colors.greenInk : colors.amberInk}
                      weight="bold"
                    />
                    <Text
                      style={[
                        styles.statusPillText,
                        NUM_STYLE,
                        { color: netCents >= 0 ? colors.greenInk : colors.amberInk },
                      ]}
                    >
                      {returnPct}% return
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.sparkWrap}>
                <MiniSparkline values={sparkValues} height={34} />
                <View style={styles.sparkFootRow}>
                  <Text style={[styles.bentoFootMuted, NUM_STYLE]} numberOfLines={1}>
                    {formatCents(captured)} captured
                  </Text>
                  <Text style={styles.bentoChartLink}>Chart</Text>
                </View>
              </View>
            </ScalePressable>

            {/* Right 0.76fr: Year-End Goal Ring Tile */}
            <ScalePressable
              haptic
              scaleTo={0.985}
              onPress={() => onNavigateTab("insights")}
              accessibilityLabel={`Goal progress ${goalPct} percent. Open Insights.`}
              style={[styles.bentoTile, styles.bentoRight]}
            >
              <Text style={styles.bentoEyebrow} numberOfLines={1}>
                {data.yearEnd.inWindow ? "Year-end goal" : `${year} capture`}
              </Text>
              <View style={styles.ringCenter}>
                <CircularProgressRing pct={goalPct} size={66} stroke={6} done={allDueDone} />
              </View>
              <View>
                <Text
                  style={[styles.ringValue, NUM_STYLE, allDueDone && { color: colors.greenInk }]}
                  numberOfLines={1}
                >
                  {allDueDone ? "All clear" : `${formatCents(soonRemainingCents)} left`}
                </Text>
                <Text style={[styles.bentoFootMuted, NUM_STYLE]} numberOfLines={1}>
                  {allDueDone
                    ? `${usedCurrentCredits.length} used`
                    : `${data.overview.soon.length} due soon`}
                </Text>
              </View>
            </ScalePressable>
          </View>
        )}

        {openCards.length === 0 ? (
          <SectionCard style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Add your first card</Text>
            <Button
              label="Open Wallet"
              icon="creditcard.fill"
              onPress={() => onNavigateTab("wallet")}
            />
          </SectionCard>
        ) : null}

        {/* Slim, High-Signal Due Soon Checklist Card with inline Open / Used pills */}
        {openCards.length > 0 ? (
          <SectionCard style={styles.checklistCard}>
            <View style={styles.checklistHeader}>
              <View style={styles.checklistTitleCluster}>
                <Text style={styles.cardHeading} numberOfLines={1}>
                  {data.yearEnd.inWindow ? "Due Dec 31" : "Up next"}
                </Text>
                <View
                  style={[
                    styles.statusPill,
                    {
                      height: 24,
                      paddingHorizontal: 8,
                      backgroundColor: allDueDone ? colors.greenBg : colors.amberBg,
                    },
                  ]}
                >
                  <AppIcon
                    name={allDueDone ? "checkmark" : "clock"}
                    size={11}
                    color={allDueDone ? colors.greenInk : colors.amberInk}
                    weight="bold"
                  />
                  <Text
                    style={[
                      styles.statusPillText,
                      NUM_STYLE,
                      { color: allDueDone ? colors.greenInk : colors.amberInk },
                    ]}
                  >
                    {allDueDone ? "Done" : formatCents(soonRemainingCents)}
                  </Text>
                </View>
              </View>

              <View style={styles.inlineFilterTrack}>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: dueFilter === "open" }}
                  onPress={() => {
                    tapHaptic();
                    setDueFilter("open");
                  }}
                  style={[
                    styles.inlineFilterBtn,
                    dueFilter === "open" && styles.inlineFilterBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.inlineFilterText,
                      NUM_STYLE,
                      dueFilter === "open" && styles.inlineFilterTextActive,
                    ]}
                  >
                    Open {data.overview.soon.length}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: dueFilter === "used" }}
                  onPress={() => {
                    tapHaptic();
                    setDueFilter("used");
                  }}
                  style={[
                    styles.inlineFilterBtn,
                    dueFilter === "used" && styles.inlineFilterBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.inlineFilterText,
                      NUM_STYLE,
                      dueFilter === "used" && styles.inlineFilterTextActive,
                    ]}
                  >
                    Used {usedCurrentCredits.length}
                  </Text>
                </Pressable>
              </View>
            </View>

            {dueFilter === "open" ? (
              allDueDone ? (
                <View style={styles.celebrationBox}>
                  <View style={[styles.celebrationIcon, { backgroundColor: colors.greenFill }]}>
                    <AppIcon
                      name="checkmark.shield.fill"
                      size={18}
                      color="#FFFFFF"
                      weight="semibold"
                    />
                  </View>
                  <Text style={[styles.celebrationTitle, { color: colors.greenInk }]}>
                    All upcoming credits captured
                  </Text>
                  <Text style={[styles.celebrationSub, NUM_STYLE, { color: colors.greenInk }]}>
                    {formatCents(captured)} captured in {year}
                    {returnPct !== null ? ` (${returnPct}% return)` : ""}
                  </Text>
                </View>
              ) : (
                <View style={styles.checklistRows}>
                  {data.overview.soon.map((item, idx) => {
                    const isCritical = item.daysLeft !== null && item.daysLeft <= 3;
                    const prevCritical =
                      idx > 0 &&
                      data.overview.soon[idx - 1]?.daysLeft !== null &&
                      (data.overview.soon[idx - 1]?.daysLeft ?? 99) <= 3;
                    return (
                      <React.Fragment key={`${item.benefit.id}:${item.period?.key ?? idx}`}>
                        {idx > 0 && !isCritical && !prevCritical ? (
                          <HairlineDivider inset={48} />
                        ) : null}
                        <SwipeableCreditRow
                          item={item}
                          busyKey={busyKey}
                          onAction={onAction}
                          onOpenCard={onOpenCard}
                          onSwipeActiveChange={setCreditSwiping}
                        />
                      </React.Fragment>
                    );
                  })}
                </View>
              )
            ) : usedCurrentCredits.length === 0 ? (
              <View style={styles.emptyUsedBox}>
                <Text style={styles.emptyUsedTitle}>Nothing marked used yet</Text>
                <Text style={styles.emptyUsedSub}>Tap any circle in Open to log a credit</Text>
              </View>
            ) : (
              <View style={styles.checklistRows}>
                {usedCurrentCredits.map((u, idx) => {
                  const key = `clear:${u.benefitId}:${u.periodKey}`;
                  return (
                    <React.Fragment key={`${u.benefitId}:${u.periodKey}`}>
                      {idx > 0 ? <HairlineDivider inset={48} /> : null}
                      <View style={styles.usedRow}>
                        <CardSwatch style={u.cardStyle} />
                        <Pressable
                          style={styles.flexShrink}
                          onPress={() => {
                            tapHaptic();
                            onOpenCard(u.cardId);
                          }}
                        >
                          <Text style={styles.usedTitle} numberOfLines={1}>
                            {u.benefitName}
                          </Text>
                          <Text style={styles.usedSub} numberOfLines={1}>
                            {u.cardName} · Used
                          </Text>
                        </Pressable>
                        <Text style={[styles.usedAmt, NUM_STYLE]}>{formatCents(u.usedCents)}</Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Undo ${u.benefitName}`}
                          hitSlop={8}
                          onPress={() => {
                            successHaptic();
                            void onAction(
                              {
                                type: "usage.clearUsed",
                                benefitId: u.benefitId,
                                periodKey: u.periodKey,
                              },
                              key,
                            );
                          }}
                          style={styles.usedCheckDone}
                        >
                          <AppIcon name="checkmark" size={13} color="#FFFFFF" weight="bold" />
                        </Pressable>
                      </View>
                    </React.Fragment>
                  );
                })}
              </View>
            )}
          </SectionCard>
        ) : null}

        {/* Bottom 2-Col Coming Up Bento Row (Bonus / Offers + Renewal / Certs) */}
        {topBonus || nextFee || nextCert || data.overview.expiringOffers.length > 0 ? (
          <View style={styles.bentoRow}>
            {topBonus ? (
              <ScalePressable
                haptic
                scaleTo={0.98}
                onPress={() => onOpenCard(topBonus.cardId)}
                style={[styles.bentoTile, styles.comingUpTile]}
              >
                <View style={styles.comingUpTop}>
                  <CardSwatch style={topBonus.cardStyle} />
                  <Text style={[styles.comingUpPct, NUM_STYLE]}>
                    {topBonus.msr.requiredCents > 0
                      ? `${Math.min(100, Math.round((topBonus.msr.spentCents / topBonus.msr.requiredCents) * 100))}%`
                      : "Active"}
                  </Text>
                </View>
                <Text style={styles.comingUpTitle} numberOfLines={1}>
                  {topBonus.cardName}
                </Text>
                <Text style={[styles.bentoFootMuted, NUM_STYLE]} numberOfLines={1}>
                  {topBonus.msr.state === "met"
                    ? "Bonus met"
                    : `${formatCents(topBonus.msr.leftCents)} left${topBonus.msr.daysLeft !== null ? ` · ${dueLabel(topBonus.msr.daysLeft)}` : ""}`}
                </Text>
                <View style={styles.comingUpMeter}>
                  <Meter
                    value={topBonus.msr.spentCents}
                    max={topBonus.msr.requiredCents}
                    tone={topBonus.msr.state === "met" ? "green" : "dark"}
                  />
                </View>
              </ScalePressable>
            ) : data.overview.expiringOffers.length > 0 ? (
              <ScalePressable
                haptic
                scaleTo={0.98}
                onPress={onOpenOffers}
                style={[styles.bentoTile, styles.comingUpTile]}
              >
                <View style={styles.comingUpTop}>
                  <View style={[styles.miniIconBadge, { backgroundColor: colors.amberBg }]}>
                    <AppIcon name="tag.fill" size={13} color={colors.amberInk} />
                  </View>
                  <Text style={[styles.comingUpPct, { color: colors.amberInk }, NUM_STYLE]}>
                    {data.overview.expiringOffers.length}
                  </Text>
                </View>
                <Text style={styles.comingUpTitle} numberOfLines={1}>
                  Expiring offers
                </Text>
                <Text style={styles.bentoFootMuted} numberOfLines={1}>
                  {data.overview.expiringOffers[0]?.merchant} ·{" "}
                  {dueLabel(data.overview.expiringOffers[0]?.daysLeft ?? null)}
                </Text>
              </ScalePressable>
            ) : null}

            {nextFee ? (
              <ScalePressable
                haptic
                scaleTo={0.98}
                onPress={() => onOpenCard(nextFee.cardId)}
                style={[styles.bentoTile, styles.comingUpTile]}
              >
                <View style={styles.comingUpTop}>
                  <CardSwatch style={nextFee.cardStyle} />
                  <Badge
                    label={
                      nextFee.verdict === "keep"
                        ? "Keep"
                        : nextFee.verdict === "retention"
                          ? "Check"
                          : "Review"
                    }
                    tone={
                      nextFee.verdict === "keep"
                        ? "green"
                        : nextFee.verdict === "retention"
                          ? "amber"
                          : "red"
                    }
                  />
                </View>
                <Text style={styles.comingUpTitle} numberOfLines={1}>
                  {nextFee.cardName}
                </Text>
                <Text style={[styles.bentoFootMuted, NUM_STYLE]} numberOfLines={1}>
                  {nextFee.nextFeeOn ? formatDate(nextFee.nextFeeOn, data.today) : "Renewal"} ·{" "}
                  {formatSignedCents(nextFee.netCents)}
                </Text>
                {nextCert ? (
                  <Text style={styles.comingUpExtra} numberOfLines={1}>
                    Cert: {nextCert.title} ({dueLabel(nextCert.daysLeft)})
                  </Text>
                ) : null}
              </ScalePressable>
            ) : nextCert ? (
              <ScalePressable
                haptic
                scaleTo={0.98}
                onPress={onOpenCertificates}
                style={[styles.bentoTile, styles.comingUpTile]}
              >
                <View style={styles.comingUpTop}>
                  {nextCert.cardStyle ? (
                    <CardSwatch style={nextCert.cardStyle} />
                  ) : (
                    <View style={[styles.miniIconBadge, { backgroundColor: colors.amberBg }]}>
                      <AppIcon name="ticket.fill" size={13} color={colors.amberInk} />
                    </View>
                  )}
                  <Badge label={dueLabel(nextCert.daysLeft) || "Soon"} tone="amber" />
                </View>
                <Text style={styles.comingUpTitle} numberOfLines={1}>
                  {nextCert.title}
                </Text>
                <Text style={[styles.bentoFootMuted, NUM_STYLE]} numberOfLines={1}>
                  {nextCert.cardName || "Certificate"}
                  {nextCert.valueCents > 0 ? ` · ~${formatCents(nextCert.valueCents)}` : ""}
                </Text>
              </ScalePressable>
            ) : null}
          </View>
        ) : null}

        {/* Contextual engagement habit loops */}
        <MonthlyStreakPill streak={data.engagement.streak} />

        {data.engagement.winbackSuggested ? (
          <WinBackBanner
            daysSinceActive={data.engagement.daysSinceActive}
            onOpenCatchUp={onOpenCatchUp}
          />
        ) : null}

        {showPushOptIn ? (
          <PushOptInBanner busy={pushOptInBusy} onEnable={onEnablePush} onDismiss={onDismissPush} />
        ) : null}

        <CloseoutRitualCard
          streak={data.engagement.streak}
          busyKey={busyKey}
          onAction={onAction}
          onOpenCard={onOpenCard}
        />

        {data.engagement.monthlyRecap ? (
          <MonthlyWrappedCard
            recap={data.engagement.monthlyRecap}
            collapsed={wrappedCollapsed}
            onToggleCollapse={onToggleWrapped}
          />
        ) : null}

        {/* Compact Actionable Notices (Year-end, Catalog Updates, Card News, Referrals) */}
        {alertRows.length > 0 ? (
          <GroupedCard>
            {alertRows.map((row, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 ? <HairlineDivider inset={56} /> : null}
                {row}
              </React.Fragment>
            ))}
          </GroupedCard>
        ) : null}

        {/* Later This Year Credits (Collapsible) */}
        {data.overview.later.length > 0 ? (
          <CollapsibleSection title="Later this year" countLabel={`${data.overview.later.length}`}>
            {() => (
              <View style={styles.laterInner}>
                {data.overview.later.map((item, idx) => (
                  <React.Fragment key={`${item.benefit.id}:${item.period?.key ?? idx}`}>
                    {idx > 0 ? <HairlineDivider inset={48} /> : null}
                    <SwipeableCreditRow
                      item={item}
                      busyKey={busyKey}
                      onAction={onAction}
                      onOpenCard={onOpenCard}
                      onSwipeActiveChange={setCreditSwiping}
                    />
                  </React.Fragment>
                ))}
              </View>
            )}
          </CollapsibleSection>
        ) : null}

        {/* Active Sign-up Bonuses (Inline Spend Logging) */}
        {data.overview.activeBonuses.length > 0 ? (
          <View style={styles.sectionBlock}>
            <SectionHeader title="Sign-up bonuses" />
            <GroupedCard>
              {data.overview.activeBonuses.map((b, idx) => {
                const editing = editingBonusCardId === b.cardId;
                const draft = spentDrafts[b.cardId] ?? centsToInputDollars(b.msr.spentCents);
                return (
                  <React.Fragment key={b.cardId}>
                    {idx > 0 ? <HairlineDivider inset={16} /> : null}
                    <View style={styles.progressRow}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          tapHaptic();
                          onOpenCard(b.cardId);
                        }}
                        style={styles.progressTop}
                      >
                        <CardSwatch style={b.cardStyle} />
                        <View style={styles.flexShrink}>
                          <Text style={styles.rowTitle} numberOfLines={1}>
                            {b.cardName}
                          </Text>
                          {b.bonusText ? (
                            <Text style={styles.rowSub} numberOfLines={1}>
                              {b.bonusText}
                            </Text>
                          ) : null}
                        </View>
                        <Text style={[styles.rightAmount, NUM_STYLE]}>
                          {b.msr.state === "met" ? "Met" : `${formatCents(b.msr.leftCents)} left`}
                        </Text>
                      </Pressable>

                      <Meter
                        value={b.msr.spentCents}
                        max={b.msr.requiredCents}
                        tone={b.msr.state === "met" ? "green" : "dark"}
                      />

                      <View style={styles.progressFoot}>
                        <Text style={[styles.rowSub, NUM_STYLE]}>
                          {formatCents(b.msr.spentCents)} of {formatCents(b.msr.requiredCents)}
                          {b.msr.daysLeft !== null && b.msr.state !== "met"
                            ? ` · ${dueLabel(b.msr.daysLeft)}`
                            : ""}
                        </Text>
                        <View style={styles.inlineLinkRow}>
                          <Pressable
                            onPress={() => {
                              tapHaptic();
                              setEditingBonusCardId(editing ? null : b.cardId);
                            }}
                          >
                            <Text style={styles.linkText}>{editing ? "Cancel" : "Log spend"}</Text>
                          </Pressable>
                          {b.msr.state === "met" ? (
                            <Pressable
                              onPress={() =>
                                void onAction(
                                  { type: "bonus.markReceived", cardId: b.cardId },
                                  `bonus.received:${b.cardId}`,
                                )
                              }
                            >
                              <Text style={[styles.linkText, { color: colors.greenInk }]}>
                                Mark posted
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      </View>

                      {editing ? (
                        <View style={styles.inlineEditor}>
                          <TextInput
                            value={draft}
                            onChangeText={(v) =>
                              setSpentDrafts((prev) => ({ ...prev, [b.cardId]: v }))
                            }
                            placeholder="Spent so far ($)"
                            placeholderTextColor={colors.faint}
                            keyboardType="decimal-pad"
                            style={styles.inlineInput}
                          />
                          <Button
                            label="Save"
                            size="sm"
                            loading={busyKey === `bonus.spent:${b.cardId}`}
                            onPress={() =>
                              void onAction(
                                { type: "bonus.setSpent", cardId: b.cardId, spent: draft || "0" },
                                `bonus.spent:${b.cardId}`,
                              ).then(() => setEditingBonusCardId(null))
                            }
                          />
                        </View>
                      ) : null}
                    </View>
                  </React.Fragment>
                );
              })}
            </GroupedCard>
          </View>
        ) : null}

        {/* Annual Spend Goals */}
        {data.overview.spendTargets.length > 0 || data.overview.untrackedSpendTargets.length > 0 ? (
          <View style={styles.sectionBlock}>
            <SectionHeader title={`${year} spend goals`} />
            {data.overview.spendTargets.length > 0 ? (
              <GroupedCard>
                {data.overview.spendTargets.map((t, idx) => {
                  const editing = editingTargetId === t.id;
                  const draft = targetDrafts[t.id] ?? centsToInputDollars(t.spentCents);
                  const leftCents = Math.max(0, t.targetCents - t.spentCents);
                  const met = t.spentCents >= t.targetCents;
                  return (
                    <React.Fragment key={t.id}>
                      {idx > 0 ? <HairlineDivider inset={16} /> : null}
                      <View style={styles.progressRow}>
                        <Pressable
                          onPress={() => {
                            tapHaptic();
                            onOpenCard(t.cardId);
                          }}
                          style={styles.progressTop}
                        >
                          <CardSwatch style={t.cardStyle} />
                          <View style={styles.flexShrink}>
                            <Text style={styles.rowTitle} numberOfLines={1}>
                              {t.name}
                            </Text>
                            <Text style={styles.rowSub} numberOfLines={1}>
                              {t.cardName} · {t.reward}
                            </Text>
                          </View>
                          <Text style={[styles.rightAmount, NUM_STYLE]}>
                            {met ? "Met" : `${formatCents(leftCents)} left`}
                          </Text>
                        </Pressable>

                        <Meter
                          value={t.spentCents}
                          max={t.targetCents}
                          tone={met ? "green" : "dark"}
                        />

                        <View style={styles.progressFoot}>
                          <Text style={[styles.rowSub, NUM_STYLE]}>
                            {formatCents(t.spentCents)} of {formatCents(t.targetCents)}
                          </Text>
                          <View style={styles.inlineLinkRow}>
                            <Pressable
                              onPress={() => {
                                tapHaptic();
                                setEditingTargetId(editing ? null : t.id);
                              }}
                            >
                              <Text style={styles.linkText}>
                                {editing ? "Cancel" : "Log spend"}
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() =>
                                void onAction(
                                  { type: "spendTarget.setTracked", id: t.id, tracked: false },
                                  `target.track:${t.id}`,
                                )
                              }
                            >
                              <Text style={[styles.linkText, { color: colors.muted }]}>Pause</Text>
                            </Pressable>
                          </View>
                        </View>

                        {editing ? (
                          <View style={styles.inlineEditor}>
                            <TextInput
                              value={draft}
                              onChangeText={(v) =>
                                setTargetDrafts((prev) => ({ ...prev, [t.id]: v }))
                              }
                              placeholder="Calendar-year spend ($)"
                              placeholderTextColor={colors.faint}
                              keyboardType="decimal-pad"
                              style={styles.inlineInput}
                            />
                            <Button
                              label="Save"
                              size="sm"
                              loading={busyKey === `target.spent:${t.id}`}
                              onPress={() =>
                                void onAction(
                                  { type: "spendTarget.setSpent", id: t.id, spent: draft || "0" },
                                  `target.spent:${t.id}`,
                                ).then(() => setEditingTargetId(null))
                              }
                            />
                          </View>
                        ) : null}
                      </View>
                    </React.Fragment>
                  );
                })}
              </GroupedCard>
            ) : null}

            {data.overview.untrackedSpendTargets.length > 0 ? (
              <View style={styles.laterWrap}>
                <CollapsibleSection
                  title="Paused spend goals"
                  countLabel={`${data.overview.untrackedSpendTargets.length}`}
                >
                  {() => (
                    <View style={styles.laterInner}>
                      {data.overview.untrackedSpendTargets.map((t, idx) => (
                        <React.Fragment key={t.id}>
                          {idx > 0 ? <HairlineDivider inset={16} /> : null}
                          <View style={styles.simpleRow}>
                            <CardSwatch style={t.cardStyle} />
                            <View style={styles.flexShrink}>
                              <Text style={styles.rowTitle} numberOfLines={1}>
                                {t.name}
                              </Text>
                              <Text style={[styles.rowSub, NUM_STYLE]} numberOfLines={1}>
                                {t.cardName} · {formatCents(t.targetCents)}/yr
                              </Text>
                            </View>
                            <Button
                              label="Track"
                              size="sm"
                              variant="secondary"
                              loading={busyKey === `target.track:${t.id}`}
                              onPress={() =>
                                void onAction(
                                  { type: "spendTarget.setTracked", id: t.id, tracked: true },
                                  `target.track:${t.id}`,
                                )
                              }
                            />
                          </View>
                        </React.Fragment>
                      ))}
                    </View>
                  )}
                </CollapsibleSection>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Expiring Offers */}
        {data.overview.expiringOffers.length > 0 ? (
          <View style={styles.sectionBlock}>
            <SectionHeader
              title="Offers expiring soon"
              trailing="See all"
              onTrailingPress={onOpenOffers}
            />
            <GroupedCard>
              {data.overview.expiringOffers.map((offer, idx) => (
                <React.Fragment key={offer.key}>
                  {idx > 0 ? <HairlineDivider inset={16} /> : null}
                  <Pressable
                    onPress={() => {
                      tapHaptic();
                      onOpenOffers();
                    }}
                    style={({ pressed }) => [styles.simpleRow, pressed && styles.rowPressed]}
                  >
                    <View style={styles.flexShrink}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {offer.merchant}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {offer.details}
                      </Text>
                    </View>
                    <Text style={[styles.dueSmall, { color: colors.amberInk }, NUM_STYLE]}>
                      {dueLabel(offer.daysLeft)}
                    </Text>
                    <DisclosureChevron />
                  </Pressable>
                </React.Fragment>
              ))}
            </GroupedCard>
          </View>
        ) : null}

        {/* Upcoming Annual Fees */}
        {data.overview.feesDue.length > 1
          ? (() => {
              const visibleFees = showAllFees
                ? data.overview.feesDue
                : data.overview.feesDue.slice(0, 2);
              const hiddenFeeCount = Math.max(0, data.overview.feesDue.length - 2);

              return (
                <View style={styles.sectionBlock}>
                  <SectionHeader
                    title="Upcoming annual fees"
                    trailing={
                      hiddenFeeCount > 0
                        ? showAllFees
                          ? "Less"
                          : `All ${data.overview.feesDue.length}`
                        : undefined
                    }
                    onTrailingPress={
                      hiddenFeeCount > 0 ? () => setShowAllFees((v) => !v) : undefined
                    }
                  />
                  <GroupedCard>
                    {visibleFees.map((fee, idx) => (
                      <React.Fragment key={fee.cardId}>
                        {idx > 0 ? <HairlineDivider inset={62} /> : null}
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            tapHaptic();
                            onOpenCard(fee.cardId);
                          }}
                          style={({ pressed }) => [styles.simpleRow, pressed && styles.rowPressed]}
                        >
                          <CardSwatch style={fee.cardStyle} />
                          <View style={styles.flexShrink}>
                            <Text style={styles.rowTitle} numberOfLines={1}>
                              {fee.cardName}
                            </Text>
                            <Text style={[styles.rowSub, NUM_STYLE]} numberOfLines={1}>
                              {fee.nextFeeOn
                                ? `${formatCents(fee.annualFeeCents)} · ${formatDate(fee.nextFeeOn, data.today)}`
                                : `${formatCents(fee.annualFeeCents)}/yr`}
                            </Text>
                          </View>
                          <View style={styles.feeRightCol}>
                            <Badge
                              label={
                                fee.verdict === "retention"
                                  ? "Retention"
                                  : fee.verdict === "downgrade"
                                    ? "Downgrade"
                                    : "Keep"
                              }
                              tone={
                                fee.verdict === "keep"
                                  ? "green"
                                  : fee.verdict === "retention"
                                    ? "amber"
                                    : "red"
                              }
                            />
                            <Text
                              style={[
                                styles.feeNetSmall,
                                NUM_STYLE,
                                { color: fee.netCents >= 0 ? colors.greenInk : colors.redInk },
                              ]}
                            >
                              {formatSignedCents(fee.netCents)}
                            </Text>
                          </View>
                          <DisclosureChevron />
                        </Pressable>
                      </React.Fragment>
                    ))}
                  </GroupedCard>
                </View>
              );
            })()
          : null}
      </ScrollView>
      {season ? (
        <SeasonalParticles theme={season} count={18} borderRadius={0} durationMs={5500} />
      ) : null}
    </View>
  );
});

const makeStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    screenRoot: {
      flex: 1,
      position: "relative",
    },
    content: {
      paddingHorizontal: 16,
      paddingTop: 6,
      gap: 14,
    },
    flexShrink: {
      flex: 1,
      minWidth: 0,
    },
    rowPressed: {
      opacity: 0.65,
    },
    bentoRow: {
      flexDirection: "row",
      gap: 12,
    },
    bentoTile: {
      backgroundColor: COLORS.card,
      borderRadius: 20,
      padding: 15,
      shadowColor: COLORS.shadow,
      shadowOpacity: COLORS.isDark ? 0.28 : 0.055,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 5 },
      elevation: 2,
    },
    bentoLeft: {
      flex: 1.24,
      justifyContent: "space-between",
      minHeight: 170,
    },
    bentoRight: {
      flex: 0.76,
      justifyContent: "space-between",
      minHeight: 170,
    },
    bentoTop: {
      gap: 2,
    },
    bentoLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 6,
    },
    bentoEyebrow: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.muted,
    },
    expandChip: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: COLORS.subtle,
      alignItems: "center",
      justifyContent: "center",
    },
    heroAmount: {
      fontSize: 33,
      fontWeight: "800",
      color: COLORS.ink,
      letterSpacing: -1,
      lineHeight: 37,
      marginTop: 2,
    },
    heroAmountLg: {
      fontSize: 38,
      fontWeight: "800",
      color: COLORS.ink,
      letterSpacing: -1.1,
      lineHeight: 42,
      marginTop: 3,
    },
    statusPill: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 4,
      height: 26,
      paddingHorizontal: 9,
      borderRadius: 999,
    },
    statusPillText: {
      fontSize: 12,
      fontWeight: "700",
    },
    sparkWrap: {
      marginTop: 10,
      gap: 4,
    },
    sparkFootRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 6,
    },
    bentoFootMuted: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.muted,
    },
    bentoChartLink: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.primary,
    },
    ringCenter: {
      alignItems: "center",
      justifyContent: "center",
      marginVertical: 6,
    },
    ringValue: {
      fontSize: 15,
      fontWeight: "800",
      color: COLORS.ink,
      letterSpacing: -0.2,
    },
    expandedHeroCard: {
      gap: 10,
    },
    heroHeaderRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 10,
    },
    collapsePill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      height: 34,
      paddingHorizontal: 11,
      borderRadius: 999,
      backgroundColor: COLORS.subtle,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: COLORS.border,
    },
    collapsePillText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.ink,
    },
    heroMetaRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
    },
    heroSubText: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.muted,
    },
    expandedFooter: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: COLORS.hairline,
    },
    expandedFootTitle: {
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.ink,
    },
    expandedFootSub: {
      fontSize: 12,
      fontWeight: "500",
      color: COLORS.muted,
      marginTop: 1,
    },
    checklistCard: {
      paddingHorizontal: 14,
      paddingVertical: 14,
      gap: 8,
    },
    checklistHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    checklistTitleCluster: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      flexShrink: 1,
    },
    cardHeading: {
      fontSize: 17,
      fontWeight: "800",
      color: COLORS.ink,
      letterSpacing: -0.25,
    },
    inlineFilterTrack: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.subtle,
      padding: 2,
      borderRadius: 999,
      gap: 2,
    },
    inlineFilterBtn: {
      height: 27,
      paddingHorizontal: 10,
      borderRadius: 999,
      alignItems: "center",
      justifyContent: "center",
    },
    inlineFilterBtnActive: {
      backgroundColor: COLORS.ink,
    },
    inlineFilterText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.muted,
    },
    inlineFilterTextActive: {
      color: COLORS.card,
    },
    checklistRows: {
      marginHorizontal: -4,
    },
    celebrationBox: {
      backgroundColor: COLORS.greenBg,
      borderRadius: 16,
      padding: 16,
      alignItems: "center",
      gap: 5,
      marginTop: 4,
    },
    celebrationIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 2,
    },
    celebrationTitle: {
      fontSize: 15,
      fontWeight: "800",
    },
    celebrationSub: {
      fontSize: 12.5,
      fontWeight: "600",
    },
    emptyUsedBox: {
      paddingVertical: 18,
      alignItems: "center",
      gap: 3,
    },
    emptyUsedTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.ink,
    },
    emptyUsedSub: {
      fontSize: 12.5,
      color: COLORS.muted,
    },
    usedRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 10,
      paddingVertical: 7,
      minHeight: 48,
      opacity: 0.72,
    },
    usedTitle: {
      fontSize: 14.5,
      fontWeight: "700",
      color: COLORS.ink,
      textDecorationLine: "line-through",
    },
    usedSub: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.greenInk,
    },
    usedAmt: {
      fontSize: 14.5,
      fontWeight: "800",
      color: COLORS.ink,
    },
    usedCheckDone: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: COLORS.greenFill,
      alignItems: "center",
      justifyContent: "center",
    },
    comingUpTile: {
      flex: 1,
      gap: 4,
    },
    comingUpTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 4,
    },
    comingUpPct: {
      fontSize: 13,
      fontWeight: "800",
      color: COLORS.primary,
    },
    comingUpTitle: {
      fontSize: 14,
      fontWeight: "800",
      color: COLORS.ink,
      letterSpacing: -0.2,
    },
    comingUpMeter: {
      marginTop: 6,
    },
    comingUpExtra: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.muted,
      marginTop: 6,
      paddingTop: 6,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: COLORS.hairline,
    },
    miniIconBadge: {
      width: 28,
      height: 28,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
    },
    alertRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 11,
      gap: 12,
    },
    alertIconBox: {
      width: 30,
      height: 30,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    sectionBlock: {
      gap: 0,
    },
    laterWrap: {
      marginTop: 10,
    },
    laterInner: {
      marginHorizontal: -16,
      marginVertical: -16,
    },
    simpleRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 11,
      gap: 12,
      minHeight: 52,
    },
    rowTitle: {
      fontSize: 15,
      fontWeight: "700",
      color: COLORS.ink,
      letterSpacing: -0.2,
    },
    rowSub: {
      fontSize: 12.5,
      color: COLORS.muted,
      marginTop: 1,
    },
    rightAmount: {
      fontSize: 14.5,
      fontWeight: "700",
      color: COLORS.ink,
    },
    dueSmall: {
      fontSize: 13,
      fontWeight: "700",
    },
    feeRightCol: {
      alignItems: "flex-end",
      gap: 3,
    },
    feeNetSmall: {
      fontSize: 12,
      fontWeight: "700",
    },
    progressRow: {
      paddingHorizontal: 14,
      paddingVertical: 13,
      gap: 8,
    },
    progressTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    progressFoot: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    inlineLinkRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
    },
    linkText: {
      fontSize: 13.5,
      fontWeight: "700",
      color: COLORS.primary,
    },
    inlineEditor: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    inlineInput: {
      flex: 1,
      minHeight: 38,
      borderRadius: 10,
      backgroundColor: COLORS.subtle,
      paddingHorizontal: 12,
      fontSize: 15,
      color: COLORS.ink,
    },
    emptyCard: {
      alignItems: "flex-start",
      gap: 10,
    },
    emptyTitle: {
      fontSize: 17,
      fontWeight: "700",
      color: COLORS.ink,
    },
    bellWrap: {
      position: "relative",
    },
    bellBadge: {
      position: "absolute",
      top: -3,
      right: -3,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      paddingHorizontal: 4,
      backgroundColor: COLORS.redFill,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1.5,
      borderColor: COLORS.bg,
    },
    bellBadgeText: {
      fontSize: 10,
      fontWeight: "800",
      color: "#FFFFFF",
      lineHeight: 12,
    },
  });
