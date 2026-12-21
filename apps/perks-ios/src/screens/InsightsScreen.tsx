import React, { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppIcon,
  CardSwatch,
  DisclosureChevron,
  IconButton,
  LargeTitleHeader,
  ModalSheetHeader,
  NUM_STYLE,
  ScalePressable,
  SectionCard,
  SegmentedBar,
  useTabBarClearance,
  useTheme,
  useThemedStyles,
  type ThemeColors,
} from "../components/ui";
import { CategoryStackedBar, CumulativeAreaChart } from "../components/PerksCharts";
import {
  buildCategoryBreakdown,
  buildMonthlyCaptureSeries,
  getCardVerdict,
  type ValueCategoryKey,
} from "../lib/insights";
import { dueLabel, formatCents, formatDate, formatInteger, formatSignedCents } from "../lib/format";
import { tapHaptic } from "../lib/haptics";
import type {
  InsightsSubTabKey,
  MobileActionPayload,
  MobileActionResponse,
  MobileBootstrap,
} from "../types";
import { PeopleScreen } from "./PeopleScreen";
import { PointsScreen } from "./PointsScreen";

const SUB_TABS: { key: InsightsSubTabKey; label: string }[] = [
  { key: "summary", label: "Summary" },
  { key: "points", label: "Points" },
  { key: "people", label: "People" },
];

export const InsightsScreen = React.memo(function InsightsScreen({
  data,
  refreshing,
  busyKey,
  subTab,
  onSubTabChange,
  pointsSubTab,
  onPointsSubTabChange,
  onRefresh,
  onAction,
  onRunRawAction,
  onOpenCard,
  onOpenWhichCard,
  onOpenSettings,
}: {
  data: MobileBootstrap;
  refreshing: boolean;
  busyKey: string | null;
  subTab: InsightsSubTabKey;
  onSubTabChange: (tab: InsightsSubTabKey) => void;
  pointsSubTab: "balances" | "certificates";
  onPointsSubTabChange: (tab: "balances" | "certificates") => void;
  onRefresh: () => void;
  onAction: (payload: MobileActionPayload, key: string) => Promise<void>;
  onRunRawAction: (payload: MobileActionPayload, key: string) => Promise<MobileActionResponse>;
  onOpenCard: (cardId: string) => void;
  onOpenWhichCard: () => void;
  onOpenSettings: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tabBarClearance = useTabBarClearance();

  const [mountedSubTabs, setMountedSubTabs] = useState<Record<InsightsSubTabKey, boolean>>({
    summary: true,
    points: subTab === "points",
    people: subTab === "people",
  });
  const [profitMode, setProfitMode] = useState<"ytd" | "projected">("ytd");
  const [cardMetric, setCardMetric] = useState<"net" | "roi">("net");
  const [selectedCategory, setSelectedCategory] = useState<ValueCategoryKey | null>(null);
  const [recapOpen, setRecapOpen] = useState(false);

  useEffect(() => {
    setMountedSubTabs((prev) => (prev[subTab] ? prev : { ...prev, [subTab]: true }));
  }, [subTab]);

  const year = data.today.slice(0, 4);
  const openCards = useMemo(() => data.cards.filter((c) => !c.closed), [data.cards]);
  const pnl = data.overview.pnl;
  const fees = pnl.annualFeesCents || data.overview.annualFeesCents;
  const captured = Math.max(pnl.totalValueCents, data.overview.capturedCents);
  const soonOpenCents = useMemo(
    () => data.overview.soon.reduce((sum, s) => sum + Math.max(0, s.remainingCents), 0),
    [data.overview.soon],
  );
  const projectedCaptured =
    captured + Math.max(data.overview.expiringThisMonthCents, soonOpenCents);

  const isProj = profitMode === "projected";
  const heroCaptured = isProj ? projectedCaptured : captured;
  const heroNet = fees > 0 ? heroCaptured - fees : heroCaptured;
  const heroReturnPct = fees > 0 ? Math.round((heroNet / fees) * 100) : null;

  const monthlySeries = useMemo(() => buildMonthlyCaptureSeries(data), [data]);
  const categorySlices = useMemo(() => buildCategoryBreakdown(data), [data]);
  const categoryTotal = useMemo(
    () => categorySlices.reduce((sum, s) => sum + s.amountCents, 0),
    [categorySlices],
  );
  const activeCatSlice = selectedCategory
    ? (categorySlices.find((s) => s.key === selectedCategory) ?? null)
    : null;

  const cardsByPerf = useMemo(() => {
    return [...openCards]
      .map((card) => ({ card, verdict: getCardVerdict(card) }))
      .sort((a, b) => {
        if (cardMetric === "roi") {
          return (b.verdict.roiPct ?? -999) - (a.verdict.roiPct ?? -999);
        }
        return b.verdict.netCents - a.verdict.netCents;
      });
  }, [openCards, cardMetric]);

  const maxNet = Math.max(1, ...cardsByPerf.map((x) => Math.max(0, x.verdict.netCents)));
  const maxRoi = Math.max(1, ...cardsByPerf.map((x) => Math.max(0, x.verdict.roiPct ?? 0)));

  const topCard = cardsByPerf[0] ?? null;
  const topCategory = useMemo(
    () => [...categorySlices].sort((a, b) => b.amountCents - a.amountCents)[0] ?? null,
    [categorySlices],
  );
  const topPoints = data.points.balances.slice(0, 4);
  const activeCert = data.points.certificates.active[0] ?? null;
  const healthyCardCount = cardsByPerf.filter((x) => x.verdict.netCents >= 0).length;

  return (
    <View style={styles.screenRoot}>
      <View style={styles.subTabHeader}>
        <SegmentedBar<InsightsSubTabKey>
          options={SUB_TABS}
          value={subTab}
          onChange={onSubTabChange}
        />
      </View>

      <View style={styles.subTabHost}>
        <View
          style={subTab === "summary" ? styles.subPaneActive : styles.subPaneHidden}
          pointerEvents={subTab === "summary" ? "auto" : "none"}
          accessibilityElementsHidden={subTab !== "summary"}
          importantForAccessibility={subTab === "summary" ? "auto" : "no-hide-descendants"}
        >
          <ScrollView
            removeClippedSubviews={Platform.OS === "android"}
            contentContainerStyle={[styles.content, { paddingBottom: tabBarClearance + 22 }]}
            refreshControl={
              <RefreshControl
                refreshing={subTab === "summary" && refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
              />
            }
            showsVerticalScrollIndicator={false}
          >
            <LargeTitleHeader
              title="Insights"
              eyebrow={`${year} performance`}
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
                  <IconButton
                    icon="gearshape"
                    label="Settings"
                    onPress={onOpenSettings}
                    size={40}
                  />
                </>
              }
            />

            {/* 1. Crisp White Net Profit & 12-Month Area Chart Hero */}
            <SectionCard style={styles.cardGap}>
              <View style={styles.profitHeader}>
                <View style={styles.flexShrink}>
                  <Text style={styles.eyebrow}>
                    {isProj ? `Projected ${year} net` : `${year} net profit`}
                  </Text>
                  <Text
                    style={[styles.heroAmount, NUM_STYLE]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {formatCents(heroNet)}
                  </Text>
                </View>

                <View style={styles.inlinePillTrack}>
                  <Pressable
                    accessibilityRole="tab"
                    accessibilityState={{ selected: !isProj }}
                    onPress={() => {
                      tapHaptic();
                      setProfitMode("ytd");
                    }}
                    style={[styles.inlinePillBtn, !isProj && styles.inlinePillBtnActive]}
                  >
                    <Text style={[styles.inlinePillText, !isProj && styles.inlinePillTextActive]}>
                      YTD
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isProj }}
                    onPress={() => {
                      tapHaptic();
                      setProfitMode("projected");
                    }}
                    style={[styles.inlinePillBtn, isProj && styles.inlinePillBtnActive]}
                  >
                    <Text style={[styles.inlinePillText, isProj && styles.inlinePillTextActive]}>
                      If 100%
                    </Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.profitMetaRow}>
                {heroReturnPct !== null ? (
                  <View
                    style={[
                      styles.statusPill,
                      { backgroundColor: heroNet >= 0 ? colors.greenBg : colors.amberBg },
                    ]}
                  >
                    <AppIcon
                      name="arrow.up.right"
                      size={12}
                      color={heroNet >= 0 ? colors.greenInk : colors.amberInk}
                      weight="bold"
                    />
                    <Text
                      style={[
                        styles.statusPillText,
                        NUM_STYLE,
                        { color: heroNet >= 0 ? colors.greenInk : colors.amberInk },
                      ]}
                    >
                      {heroReturnPct}% return
                    </Text>
                  </View>
                ) : null}
                <Text style={[styles.subText, NUM_STYLE]} numberOfLines={1}>
                  {formatCents(heroCaptured)} captured
                  {fees > 0 ? ` · ${formatCents(fees)} fees` : ""}
                </Text>
              </View>

              <CumulativeAreaChart
                points={isProj ? monthlySeries.projectedPoints : monthlySeries.points}
                feesCents={fees}
                height={144}
              />

              <View style={styles.chartFootRow}>
                <Text style={styles.chartFootText}>
                  {monthlySeries.breakEvenMonth
                    ? `Broke even in ${monthlySeries.breakEvenMonth}`
                    : fees > 0
                      ? `${formatCents(Math.max(0, fees - captured))} to cover fees`
                      : `${openCards.length} open cards`}
                </Text>
                <Text style={[styles.chartFootText, NUM_STYLE]}>
                  {isProj
                    ? "Includes open credits"
                    : soonOpenCents > 0
                      ? `+${formatCents(soonOpenCents)} open`
                      : "All caught up"}
                </Text>
              </View>
            </SectionCard>

            {/* 2. Return per Card */}
            {cardsByPerf.length > 0 ? (
              <SectionCard style={styles.cardGap}>
                <View style={styles.cardHeadRow}>
                  <Text style={styles.cardTitle}>Return per card</Text>
                  <View style={styles.inlinePillTrack}>
                    <Pressable
                      accessibilityRole="tab"
                      accessibilityState={{ selected: cardMetric === "net" }}
                      onPress={() => {
                        tapHaptic();
                        setCardMetric("net");
                      }}
                      style={[
                        styles.inlinePillBtn,
                        cardMetric === "net" && styles.inlinePillBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.inlinePillText,
                          cardMetric === "net" && styles.inlinePillTextActive,
                        ]}
                      >
                        Net $
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="tab"
                      accessibilityState={{ selected: cardMetric === "roi" }}
                      onPress={() => {
                        tapHaptic();
                        setCardMetric("roi");
                      }}
                      style={[
                        styles.inlinePillBtn,
                        cardMetric === "roi" && styles.inlinePillBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.inlinePillText,
                          cardMetric === "roi" && styles.inlinePillTextActive,
                        ]}
                      >
                        ROI %
                      </Text>
                    </Pressable>
                  </View>
                </View>

                <View>
                  {cardsByPerf.map(({ card, verdict }, idx) => {
                    const isRoi = cardMetric === "roi";
                    const pctWidth = isRoi
                      ? verdict.roiPct === null || verdict.roiPct <= 0
                        ? 6
                        : Math.max(10, Math.round((verdict.roiPct / maxRoi) * 100))
                      : verdict.netCents <= 0
                        ? 6
                        : Math.max(10, Math.round((verdict.netCents / maxNet) * 100));
                    const metricLabel = isRoi
                      ? verdict.roiPct === null
                        ? "No fee"
                        : `${verdict.roiPct >= 0 ? "+" : ""}${verdict.roiPct}%`
                      : verdict.netCents === 0
                        ? "Even"
                        : formatSignedCents(verdict.netCents);

                    return (
                      <Pressable
                        key={card.id}
                        accessibilityRole="button"
                        onPress={() => {
                          tapHaptic();
                          onOpenCard(card.id);
                        }}
                        style={({ pressed }) => [
                          styles.perfRow,
                          idx > 0 && styles.perfRowBorder,
                          pressed && styles.rowPressed,
                        ]}
                      >
                        <CardSwatch style={card.style} />
                        <View style={styles.flexShrink}>
                          <View style={styles.perfTopLine}>
                            <Text style={styles.perfName} numberOfLines={1}>
                              {card.name}
                            </Text>
                            <Text
                              style={[
                                styles.perfVal,
                                NUM_STYLE,
                                {
                                  color:
                                    verdict.netCents > 0
                                      ? colors.greenInk
                                      : verdict.netCents < 0
                                        ? colors.amberInk
                                        : colors.muted,
                                },
                              ]}
                            >
                              {metricLabel}
                            </Text>
                          </View>
                          <View style={styles.perfBarLine}>
                            <View style={styles.perfBarTrack}>
                              <View
                                style={[
                                  styles.perfBarFill,
                                  {
                                    width: `${pctWidth}%`,
                                    backgroundColor:
                                      verdict.netCents > 0 ? colors.primary : colors.borderStrong,
                                  },
                                ]}
                              />
                            </View>
                            <Text style={[styles.perfSub, NUM_STYLE]}>
                              {formatCents(card.capturedCents)} / {formatCents(card.annualFeeCents)}
                            </Text>
                          </View>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </SectionCard>
            ) : null}

            {/* 3. Points & Miles Vault (Signature #101828 Dark Feature Surface) */}
            <View style={styles.pointsVaultCard}>
              <View style={styles.vaultTop}>
                <View style={styles.flexShrink}>
                  <Text style={styles.vaultEyebrow}>Points &amp; miles est. value</Text>
                  <Text style={[styles.vaultHero, NUM_STYLE]}>
                    ≈ {formatCents(data.points.totalValueCents)}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    tapHaptic();
                    onPointsSubTabChange("balances");
                    onSubTabChange("points");
                  }}
                  style={({ pressed }) => [styles.vaultPill, pressed && styles.rowPressed]}
                >
                  <Text style={[styles.vaultPillText, NUM_STYLE]}>
                    {data.points.balances.length}{" "}
                    {data.points.balances.length === 1 ? "program" : "programs"}
                  </Text>
                  <AppIcon name="chevron.right" size={11} color="#E2E8F0" weight="bold" />
                </Pressable>
              </View>

              {topPoints.length > 0 ? (
                <View style={styles.vaultRows}>
                  {topPoints.map((b, idx) => (
                    <Pressable
                      key={b.id}
                      accessibilityRole="button"
                      onPress={() => {
                        tapHaptic();
                        onPointsSubTabChange("balances");
                        onSubTabChange("points");
                      }}
                      style={({ pressed }) => [
                        styles.vaultRow,
                        idx > 0 && styles.vaultRowBorder,
                        pressed && styles.rowPressed,
                      ]}
                    >
                      <View style={styles.flexShrink}>
                        <Text style={styles.vaultProgram} numberOfLines={1}>
                          {b.program}
                        </Text>
                        <Text style={[styles.vaultBalance, NUM_STYLE]} numberOfLines={1}>
                          {formatInteger(b.balance)} pts · {(b.centsPerPointX100 / 100).toFixed(1)}¢
                        </Text>
                      </View>
                      <Text style={[styles.vaultVal, NUM_STYLE]}>
                        ≈ {formatCents(b.valueCents)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    tapHaptic();
                    onSubTabChange("points");
                  }}
                  style={styles.vaultEmptyBtn}
                >
                  <Text style={styles.vaultEmptyText}>Add your points &amp; miles balances ›</Text>
                </Pressable>
              )}

              {activeCert ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    tapHaptic();
                    onPointsSubTabChange("certificates");
                    onSubTabChange("points");
                  }}
                  style={({ pressed }) => [styles.vaultCertRow, pressed && styles.rowPressed]}
                >
                  <View style={styles.vaultCertLeft}>
                    <AppIcon name="rosette" size={15} color="#6EE7A8" weight="semibold" />
                    <Text style={styles.vaultCertTitle} numberOfLines={1}>
                      {activeCert.title}
                    </Text>
                  </View>
                  <View style={styles.vaultCertPill}>
                    <Text style={[styles.vaultPillText, NUM_STYLE]}>
                      {activeCert.expiresOn
                        ? `Exp ${formatDate(activeCert.expiresOn, data.today)}`
                        : dueLabel(activeCert.daysLeft) || "Active"}
                    </Text>
                  </View>
                </Pressable>
              ) : null}
            </View>

            {/* 4. Interactive Category Breakdown */}
            {categoryTotal > 0 ? (
              <SectionCard style={styles.cardGap}>
                <View style={styles.cardHeadRow}>
                  <Text style={styles.cardTitle}>Where value came from</Text>
                  <Text style={[styles.subTextBold, NUM_STYLE]}>{formatCents(categoryTotal)}</Text>
                </View>

                <CategoryStackedBar
                  slices={categorySlices}
                  selectedKey={selectedCategory}
                  onSelect={(k) => setSelectedCategory((prev) => (prev === k ? null : k))}
                />

                <View style={styles.catGrid}>
                  {categorySlices.map((slice) => {
                    const isSel = selectedCategory === slice.key;
                    return (
                      <Pressable
                        key={slice.key}
                        accessibilityRole="button"
                        onPress={() => {
                          tapHaptic();
                          setSelectedCategory((prev) => (prev === slice.key ? null : slice.key));
                        }}
                        style={[styles.catCell, isSel && { borderColor: slice.color }]}
                      >
                        <View style={styles.catCellLeft}>
                          <View style={[styles.catDot, { backgroundColor: slice.color }]} />
                          <View style={styles.flexShrink}>
                            <Text style={styles.catName} numberOfLines={1}>
                              {slice.key}
                            </Text>
                            <Text style={[styles.catPct, NUM_STYLE]}>{slice.pct}%</Text>
                          </View>
                        </View>
                        <Text style={[styles.catAmt, NUM_STYLE]}>
                          {formatCents(slice.amountCents)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {activeCatSlice ? (
                  <View style={styles.catDetailStrip}>
                    <Text style={styles.catDetailText} numberOfLines={2}>
                      <Text style={{ fontWeight: "800", color: colors.ink }}>
                        {activeCatSlice.key}:{" "}
                      </Text>
                      {activeCatSlice.topCardName
                        ? `Led by ${activeCatSlice.topCardName}`
                        : `${activeCatSlice.pct}% of captured value`}
                    </Text>
                    <Pressable
                      onPress={() => {
                        tapHaptic();
                        setSelectedCategory(null);
                      }}
                    >
                      <Text style={styles.catClearText}>Clear</Text>
                    </Pressable>
                  </View>
                ) : null}
              </SectionCard>
            ) : null}

            {/* 5. Year Recap Entry Card */}
            <ScalePressable
              haptic
              scaleTo={0.985}
              onPress={() => setRecapOpen(true)}
              style={styles.recapEntryCard}
            >
              <View style={[styles.recapIconBox, { backgroundColor: colors.primarySoft }]}>
                <AppIcon name="sparkles" size={18} color={colors.primary} weight="semibold" />
              </View>
              <View style={styles.flexShrink}>
                <Text style={styles.recapEntryTitle}>{year} Year Recap</Text>
                <Text style={[styles.subText, NUM_STYLE]} numberOfLines={1}>
                  {topCard
                    ? `Top card: ${topCard.card.name} (${formatSignedCents(topCard.verdict.netCents)})`
                    : "View your full year-in-review summary"}
                </Text>
              </View>
              <DisclosureChevron />
            </ScalePressable>
          </ScrollView>
        </View>

        {mountedSubTabs.points ? (
          <View
            style={subTab === "points" ? styles.subPaneActive : styles.subPaneHidden}
            pointerEvents={subTab === "points" ? "auto" : "none"}
            accessibilityElementsHidden={subTab !== "points"}
            importantForAccessibility={subTab === "points" ? "auto" : "no-hide-descendants"}
          >
            <PointsScreen
              data={data}
              refreshing={subTab === "points" && refreshing}
              busyKey={subTab === "points" ? busyKey : null}
              subTab={pointsSubTab}
              onSubTabChange={onPointsSubTabChange}
              onRefresh={onRefresh}
              onAction={onAction}
            />
          </View>
        ) : null}

        {mountedSubTabs.people ? (
          <View
            style={subTab === "people" ? styles.subPaneActive : styles.subPaneHidden}
            pointerEvents={subTab === "people" ? "auto" : "none"}
            accessibilityElementsHidden={subTab !== "people"}
            importantForAccessibility={subTab === "people" ? "auto" : "no-hide-descendants"}
          >
            <PeopleScreen
              data={data}
              refreshing={subTab === "people" && refreshing}
              busyKey={subTab === "people" ? busyKey : null}
              onRefresh={onRefresh}
              onRunRawAction={onRunRawAction}
            />
          </View>
        ) : null}
      </View>

      {/* In-App Year Recap Modal Sheet */}
      <Modal
        visible={recapOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setRecapOpen(false)}
      >
        <View
          style={[styles.sheetRoot, { paddingTop: Platform.OS === "android" ? insets.top : 0 }]}
        >
          <ModalSheetHeader
            title={`${year} Year Recap`}
            subtitle={`Through ${formatDate(data.today)}`}
            onClose={() => setRecapOpen(false)}
          />
          <ScrollView
            contentContainerStyle={[
              styles.sheetContent,
              { paddingBottom: Math.max(insets.bottom + 24, 32) },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.pointsVaultCard}>
              {heroReturnPct !== null ? (
                <View style={styles.vaultPosPill}>
                  <AppIcon name="arrow.up.right" size={12} color="#6EE7A8" weight="bold" />
                  <Text style={[styles.vaultPosPillText, NUM_STYLE]}>
                    {Math.round(((captured - fees) / Math.max(1, fees)) * 100)}% annual return
                  </Text>
                </View>
              ) : null}
              <Text style={[styles.recapHeroVal, NUM_STYLE]} numberOfLines={1} adjustsFontSizeToFit>
                {formatCents(captured - fees)}
              </Text>
              <Text style={[styles.recapHeroSub, NUM_STYLE]}>
                You captured {formatCents(captured)} in value against {formatCents(fees)} in annual
                fees.
              </Text>
            </View>

            <View style={styles.recapGrid}>
              <View style={styles.recapTile}>
                <Text style={styles.eyebrow}>Top earner</Text>
                <Text style={styles.recapTileMain} numberOfLines={1}>
                  {topCard ? topCard.card.name : "—"}
                </Text>
                <Text style={[styles.recapTilePos, NUM_STYLE]}>
                  {topCard ? `${formatSignedCents(topCard.verdict.netCents)} net` : "No cards"}
                </Text>
              </View>

              <View style={styles.recapTile}>
                <Text style={styles.eyebrow}>Top category</Text>
                <Text style={styles.recapTileMain} numberOfLines={1}>
                  {topCategory && topCategory.amountCents > 0 ? topCategory.key : "—"}
                </Text>
                <Text style={[styles.recapTileBlue, NUM_STYLE]}>
                  {topCategory && topCategory.amountCents > 0
                    ? `${formatCents(topCategory.amountCents)} captured`
                    : "None logged"}
                </Text>
              </View>

              <View style={styles.recapTile}>
                <Text style={styles.eyebrow}>Fee break-even</Text>
                <Text style={styles.recapTileMain}>
                  {monthlySeries.breakEvenMonth
                    ? `${monthlySeries.breakEvenMonth} ${year}`
                    : "In progress"}
                </Text>
                <Text style={styles.subText}>
                  {monthlySeries.breakEvenMonth ? "Ahead of annual fees" : "Keep logging credits"}
                </Text>
              </View>

              <View style={styles.recapTile}>
                <Text style={styles.eyebrow}>Points vault</Text>
                <Text style={[styles.recapTileMain, NUM_STYLE]}>
                  ≈ {formatCents(data.points.totalValueCents)}
                </Text>
                <Text style={styles.subText}>
                  {data.points.balances.length}{" "}
                  {data.points.balances.length === 1 ? "program" : "programs"}
                </Text>
              </View>
            </View>

            <View style={[styles.healthBanner, { backgroundColor: colors.greenBg }]}>
              <Text style={[styles.healthBannerText, { color: colors.greenInk }]}>
                {healthyCardCount} of {openCards.length} cards at or ahead of annual fee
              </Text>
              <View style={[styles.healthPill, { backgroundColor: colors.greenFill }]}>
                <AppIcon name="checkmark" size={11} color="#FFFFFF" weight="bold" />
                <Text style={styles.healthPillText}>Healthy</Text>
              </View>
            </View>
          </ScrollView>
        </View>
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
      paddingTop: 6,
      paddingBottom: 6,
      backgroundColor: COLORS.bg,
    },
    subTabHost: {
      flex: 1,
      position: "relative",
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
      gap: 14,
    },
    flexShrink: {
      flex: 1,
      minWidth: 0,
    },
    rowPressed: {
      opacity: 0.68,
    },
    cardGap: {
      gap: 12,
    },
    eyebrow: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.muted,
    },
    heroAmount: {
      fontSize: 38,
      fontWeight: "800",
      letterSpacing: -1.1,
      lineHeight: 42,
      color: COLORS.ink,
      marginTop: 3,
    },
    profitHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 10,
    },
    inlinePillTrack: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.subtle,
      padding: 2,
      borderRadius: 999,
      gap: 2,
    },
    inlinePillBtn: {
      height: 28,
      paddingHorizontal: 10,
      borderRadius: 999,
      alignItems: "center",
      justifyContent: "center",
    },
    inlinePillBtnActive: {
      backgroundColor: COLORS.ink,
    },
    inlinePillText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.muted,
    },
    inlinePillTextActive: {
      color: COLORS.card,
    },
    profitMetaRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
    },
    statusPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      height: 26,
      paddingHorizontal: 10,
      borderRadius: 999,
    },
    statusPillText: {
      fontSize: 12,
      fontWeight: "700",
    },
    subText: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.muted,
    },
    subTextBold: {
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.muted,
    },
    chartFootRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: COLORS.hairline,
    },
    chartFootText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.muted,
    },
    cardHeadRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    cardTitle: {
      fontSize: 17,
      fontWeight: "800",
      color: COLORS.ink,
      letterSpacing: -0.25,
    },
    perfRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 11,
      paddingVertical: 9,
      minHeight: 54,
    },
    perfRowBorder: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: COLORS.hairline,
    },
    perfTopLine: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      marginBottom: 5,
    },
    perfName: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.ink,
      flex: 1,
    },
    perfVal: {
      fontSize: 14,
      fontWeight: "800",
    },
    perfBarLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    perfBarTrack: {
      flex: 1,
      height: 6,
      borderRadius: 999,
      backgroundColor: COLORS.border,
      overflow: "hidden",
    },
    perfBarFill: {
      height: "100%",
      borderRadius: 999,
    },
    perfSub: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.muted,
    },
    pointsVaultCard: {
      backgroundColor: COLORS.heroBg,
      borderRadius: 24,
      padding: 20,
      gap: 12,
      shadowColor: COLORS.shadow,
      shadowOpacity: COLORS.isDark ? 0.4 : 0.14,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
      elevation: 4,
    },
    vaultTop: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 10,
    },
    vaultEyebrow: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.heroMuted,
    },
    vaultHero: {
      fontSize: 32,
      fontWeight: "800",
      letterSpacing: -0.9,
      color: "#FFFFFF",
      marginTop: 2,
    },
    vaultPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      height: 28,
      paddingHorizontal: 10,
      borderRadius: 999,
      backgroundColor: COLORS.heroSurface,
    },
    vaultPillText: {
      fontSize: 12,
      fontWeight: "700",
      color: "#E2E8F0",
    },
    vaultRows: {
      gap: 2,
    },
    vaultRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingVertical: 9,
    },
    vaultRowBorder: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: "rgba(255, 255, 255, 0.10)",
    },
    vaultProgram: {
      fontSize: 14,
      fontWeight: "700",
      color: "#FFFFFF",
    },
    vaultBalance: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.heroMuted,
      marginTop: 1,
    },
    vaultVal: {
      fontSize: 15,
      fontWeight: "800",
      color: "#FFFFFF",
    },
    vaultEmptyBtn: {
      paddingVertical: 6,
    },
    vaultEmptyText: {
      fontSize: 13.5,
      fontWeight: "700",
      color: "#7CC0FF",
    },
    vaultCertRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: "rgba(255, 255, 255, 0.14)",
    },
    vaultCertLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flex: 1,
    },
    vaultCertTitle: {
      fontSize: 13,
      fontWeight: "700",
      color: "#FFFFFF",
      flex: 1,
    },
    vaultCertPill: {
      height: 24,
      paddingHorizontal: 9,
      borderRadius: 999,
      backgroundColor: COLORS.heroSurface,
      alignItems: "center",
      justifyContent: "center",
    },
    catGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    catCell: {
      width: "48.5%",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 9,
      borderRadius: 14,
      backgroundColor: COLORS.subtle,
      borderWidth: 1.5,
      borderColor: "transparent",
    },
    catCellLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      flex: 1,
      minWidth: 0,
    },
    catDot: {
      width: 9,
      height: 9,
      borderRadius: 4.5,
      flexShrink: 0,
    },
    catName: {
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.ink,
    },
    catPct: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.muted,
    },
    catAmt: {
      fontSize: 13.5,
      fontWeight: "800",
      color: COLORS.ink,
    },
    catDetailStrip: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 12,
      backgroundColor: COLORS.subtle,
    },
    catDetailText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: COLORS.muted,
      flex: 1,
    },
    catClearText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.primary,
    },
    recapEntryCard: {
      backgroundColor: COLORS.card,
      borderRadius: 24,
      padding: 16,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      shadowColor: COLORS.shadow,
      shadowOpacity: COLORS.isDark ? 0.3 : 0.055,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      elevation: 2,
    },
    recapIconBox: {
      width: 42,
      height: 42,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    recapEntryTitle: {
      fontSize: 15.5,
      fontWeight: "800",
      color: COLORS.ink,
      letterSpacing: -0.2,
    },
    sheetRoot: {
      flex: 1,
      backgroundColor: COLORS.bg,
    },
    sheetContent: {
      paddingHorizontal: 16,
      paddingTop: 14,
      gap: 14,
    },
    vaultPosPill: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 5,
      height: 26,
      paddingHorizontal: 10,
      borderRadius: 999,
      backgroundColor: "rgba(18, 161, 80, 0.24)",
    },
    vaultPosPillText: {
      fontSize: 12,
      fontWeight: "700",
      color: "#6EE7A8",
    },
    recapHeroVal: {
      fontSize: 40,
      fontWeight: "800",
      letterSpacing: -1.2,
      color: "#FFFFFF",
      lineHeight: 44,
    },
    recapHeroSub: {
      fontSize: 13.5,
      fontWeight: "500",
      color: COLORS.heroMuted,
      lineHeight: 19,
    },
    recapGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
    },
    recapTile: {
      width: "48.3%",
      backgroundColor: COLORS.card,
      borderRadius: 18,
      padding: 14,
      gap: 3,
    },
    recapTileMain: {
      fontSize: 15.5,
      fontWeight: "800",
      color: COLORS.ink,
      marginTop: 2,
    },
    recapTilePos: {
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.greenInk,
    },
    recapTileBlue: {
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.primary,
    },
    healthBanner: {
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 13,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    healthBannerText: {
      fontSize: 13,
      fontWeight: "700",
      flex: 1,
    },
    healthPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      height: 24,
      paddingHorizontal: 9,
      borderRadius: 999,
    },
    healthPillText: {
      fontSize: 12,
      fontWeight: "700",
      color: "#FFFFFF",
    },
  });
