import React, { useMemo, useState } from "react";
import {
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
  SearchInput,
  SectionCard,
  SectionHeader,
  useTabBarClearance,
  useTheme,
  useThemedStyles,
  type SFSymbol,
  type ThemeColors,
} from "../components/ui";
import { SwipeableCreditRow } from "../components/SwipeableCreditRow";
import { CATEGORIES, classify, rankCards } from "../lib/earn";
import {
  centsToInputDollars,
  dueLabel,
  formatCents,
  formatCpp,
  formatDate,
  formatSignedCents,
} from "../lib/format";
import { tapHaptic } from "../lib/haptics";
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
        <AppIcon name={icon} size={15} color="#FFFFFF" weight="semibold" />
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
  onOpenSettings,
  onOpenYearEnd,
  onOpenNews,
  onOpenReferrals,
  onNavigateTab,
}: {
  data: MobileBootstrap;
  refreshing: boolean;
  busyKey: string | null;
  onRefresh: () => void;
  onAction: (payload: MobileActionPayload, key: string) => Promise<void>;
  onOpenCard: (cardId: string) => void;
  onOpenCatchUp: () => void;
  onOpenSettings: () => void;
  onOpenYearEnd: () => void;
  onOpenNews: () => void;
  onOpenReferrals: (templateKey?: string) => void;
  onNavigateTab: (tab: TabKey) => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tabBarClearance = useTabBarClearance();

  const [creditSwiping, setCreditSwiping] = useState(false);
  const [spentDrafts, setSpentDrafts] = useState<Record<string, string>>({});
  const [editingBonusCardId, setEditingBonusCardId] = useState<string | null>(null);
  const [targetDrafts, setTargetDrafts] = useState<Record<string, string>>({});
  const [editingTargetId, setEditingTargetId] = useState<string | null>(null);
  const [pickQuery, setPickQuery] = useState("");
  const [showQuickCats, setShowQuickCats] = useState(false);
  const [showAllFees, setShowAllFees] = useState(false);

  const year = data.today.slice(0, 4);
  const openCards = useMemo(() => data.cards.filter((c) => !c.closed), [data.cards]);
  const fees = data.overview.annualFeesCents;
  const captured = data.overview.capturedCents;
  const breakEven = data.overview.breakEven;

  const trimmedPick = pickQuery.trim();
  const valueByProgram = useMemo(
    () => new Map(data.points.programs.map((p) => [p.program, p.centsPerPoint])),
    [data.points.programs],
  );
  const pickTarget = useMemo(() => (trimmedPick ? classify(trimmedPick) : null), [trimmedPick]);
  const pickResults = useMemo(
    () =>
      pickTarget
        ? rankCards(openCards, pickTarget, (program) => valueByProgram.get(program) ?? 1)
        : [],
    [openCards, pickTarget, valueByProgram],
  );
  const cardById = useMemo(() => new Map(openCards.map((c) => [c.id, c])), [openCards]);
  const matchingOffers = useMemo(
    () =>
      trimmedPick.length >= 3
        ? [...data.offers.strong, ...data.offers.weak].filter((g) =>
            g.merchant.toLowerCase().includes(trimmedPick.toLowerCase()),
          )
        : [],
    [data.offers.strong, data.offers.weak, trimmedPick],
  );

  const latestNews = data.news?.releases[0] ?? null;
  const hasReferralsPrompt =
    data.referrals.mine.length === 0 && data.referrals.shareableCards.length > 0;

  // Compact unified iOS notice stack (Year-end, Catalog Updates, Card News, Referrals)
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
        onPress={onOpenYearEnd}
      />,
    );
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
    <ScrollView
      scrollEnabled={!creditSwiping}
      contentContainerStyle={[styles.content, { paddingBottom: tabBarClearance + 22 }]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
      }
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <LargeTitleHeader
        title="Overview"
        eyebrow={formatDate(data.today)}
        right={
          <>
            <IconButton
              icon="tray.and.arrow.down"
              label="Import statement"
              onPress={onOpenCatchUp}
            />
            <IconButton icon="gearshape" label="Settings" onPress={onOpenSettings} />
          </>
        }
      />

      {/* Apple Wallet / Copilot-style KPI summary widgets */}
      <View style={styles.widgetStack}>
        <SectionCard style={styles.capturedTile}>
          <View style={styles.widgetTopRow}>
            <Text style={styles.widgetEyebrow}>{year} CREDITS CAPTURED</Text>
            {breakEven ? (
              <Badge
                label={
                  breakEven.state === "covered"
                    ? "Fees covered"
                    : breakEven.state === "on-pace"
                      ? `${breakEven.pct}% · On pace`
                      : `${breakEven.pct}% · Behind`
                }
                tone={
                  breakEven.state === "covered"
                    ? "green"
                    : breakEven.state === "behind"
                      ? "amber"
                      : "neutral"
                }
              />
            ) : null}
          </View>

          <View style={styles.heroAmountRow}>
            <Text style={[styles.heroAmount, NUM_STYLE]}>{formatCents(captured)}</Text>
            {data.overview.availableCents > 0 ? (
              <Text style={[styles.heroOf, NUM_STYLE]}>
                of {formatCents(data.overview.availableCents)}
              </Text>
            ) : null}
          </View>

          {data.overview.availableCents > 0 ? (
            <Meter
              value={captured}
              max={data.overview.availableCents}
              marker={fees > 0 ? fees : undefined}
              tone={breakEven?.state === "covered" ? "green" : "dark"}
            />
          ) : null}

          <Text style={[styles.widgetFoot, NUM_STYLE]}>
            {fees > 0
              ? captured >= fees
                ? `+${formatCents(captured - fees)} ahead of ${formatCents(fees)} annual fees`
                : `${formatCents(fees - captured)} left to cover ${formatCents(fees)} annual fees`
              : `${openCards.length} open cards`}
          </Text>
        </SectionCard>

        <View style={styles.twoUpRow}>
          <SectionCard style={styles.halfTile}>
            <View style={styles.tileIconHeader}>
              <AppIcon
                name="clock.badge.exclamationmark"
                size={16}
                color={
                  data.overview.expiringThisMonthCount > 0 ? colors.amberFill : colors.greenFill
                }
              />
              <Text style={styles.halfLabel}>Expiring soon</Text>
            </View>
            <Text
              style={[
                styles.halfValue,
                NUM_STYLE,
                data.overview.expiringThisMonthCount > 0 && { color: colors.amberInk },
              ]}
              numberOfLines={1}
            >
              {formatCents(data.overview.expiringThisMonthCents)}
            </Text>
            <Text style={styles.halfSub} numberOfLines={1}>
              {data.overview.expiringThisMonthCount === 0
                ? "All clear"
                : `${data.overview.expiringThisMonthCount} due this month`}
            </Text>
          </SectionCard>

          <ScalePressable
            haptic
            scaleTo={0.975}
            onPress={() => onNavigateTab(data.points.totalValueCents > 0 ? "points" : "cards")}
            style={styles.halfTileWrap}
          >
            <SectionCard style={styles.halfTile}>
              <View style={styles.tileIconHeader}>
                <AppIcon
                  name={data.points.totalValueCents > 0 ? "sparkles" : "creditcard.fill"}
                  size={16}
                  color={colors.primary}
                />
                <Text style={styles.halfLabel}>
                  {data.points.totalValueCents > 0 ? "Points stash" : "Open cards"}
                </Text>
                <DisclosureChevron />
              </View>
              <Text style={[styles.halfValue, NUM_STYLE]} numberOfLines={1}>
                {data.points.totalValueCents > 0
                  ? formatCents(data.points.totalValueCents)
                  : String(openCards.length)}
              </Text>
              <Text style={styles.halfSub} numberOfLines={1}>
                {data.points.totalValueCents > 0
                  ? `${data.points.balances.length} programs`
                  : `${formatCents(fees)}/yr fees`}
              </Text>
            </SectionCard>
          </ScalePressable>
        </View>
      </View>

      {/* Compact Spotlight-style "Which card?" bar */}
      {openCards.length > 0 ? (
        <View style={styles.spotlightBlock}>
          <Pressable onPress={() => setShowQuickCats((v) => !v)} style={styles.spotlightSearchWrap}>
            <SearchInput
              value={pickQuery}
              onChangeText={(next) => {
                setPickQuery(next);
                if (next.length > 0) setShowQuickCats(true);
              }}
              placeholder="Which card for a purchase?"
            />
          </Pressable>

          {showQuickCats || trimmedPick.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.catScroll}
            >
              {CATEGORIES.slice(0, 7).map((c) => {
                const active = trimmedPick.toLowerCase() === c.label.toLowerCase();
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => {
                      tapHaptic();
                      setPickQuery(active ? "" : c.label);
                    }}
                    style={[styles.catChip, active && styles.catChipActive]}
                  >
                    <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                      {c.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {trimmedPick && pickResults.length > 0 ? (
            <GroupedCard>
              {matchingOffers.map((o) => (
                <React.Fragment key={o.key}>
                  <Pressable
                    onPress={() => {
                      tapHaptic();
                      onNavigateTab("offers");
                    }}
                    style={({ pressed }) => [styles.simpleRow, pressed && styles.rowPressed]}
                  >
                    <AppIcon name="tag.fill" size={14} color={colors.greenFill} />
                    <View style={styles.flexShrink}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        Offer: {o.merchant}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {o.details}
                      </Text>
                    </View>
                    <DisclosureChevron />
                  </Pressable>
                  <HairlineDivider inset={16} />
                </React.Fragment>
              ))}
              {pickResults.slice(0, 3).map((p, idx) => {
                const c = cardById.get(p.cardId);
                return (
                  <React.Fragment key={p.cardId}>
                    {idx > 0 ? <HairlineDivider inset={62} /> : null}
                    <Pressable
                      onPress={() => {
                        tapHaptic();
                        onOpenCard(p.cardId);
                      }}
                      style={({ pressed }) => [styles.simpleRow, pressed && styles.rowPressed]}
                    >
                      {c ? <CardSwatch style={c.style} /> : null}
                      <View style={styles.flexShrink}>
                        <Text style={styles.rowTitle} numberOfLines={1}>
                          {p.cardName}
                        </Text>
                        <Text style={[styles.rowSub, NUM_STYLE]} numberOfLines={1}>
                          {Number(p.x.toFixed(1))}x {p.currency}
                          {p.currency !== "Cash back" ? ` · ${formatCpp(p.centsPerPoint)}` : ""}
                        </Text>
                      </View>
                      <Badge label={`~${p.returnPct}%`} tone={idx === 0 ? "green" : "neutral"} />
                    </Pressable>
                  </React.Fragment>
                );
              })}
            </GroupedCard>
          ) : null}
        </View>
      ) : (
        <SectionCard style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Add your first card</Text>
          <Button
            label="Open Wallet"
            icon="creditcard.fill"
            onPress={() => onNavigateTab("cards")}
          />
        </SectionCard>
      )}

      {/* Slim iOS notices group */}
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

      {/* Reminders-style swipeable "Up next" credits */}
      <View style={styles.sectionBlock}>
        <SectionHeader
          title="Up next"
          trailing={
            data.overview.soon.length > 0 ? `${data.overview.soon.length} credits` : undefined
          }
        />
        {data.overview.soon.length === 0 ? (
          <SectionCard>
            <Text style={styles.rowSub}>All caught up for the next 45 days.</Text>
          </SectionCard>
        ) : (
          <GroupedCard>
            {data.overview.soon.map((item, idx) => (
              <React.Fragment key={`${item.benefit.id}:${item.period?.key ?? idx}`}>
                {idx > 0 ? <HairlineDivider inset={52} /> : null}
                <SwipeableCreditRow
                  item={item}
                  busyKey={busyKey}
                  onAction={onAction}
                  onOpenCard={onOpenCard}
                  onSwipeActiveChange={setCreditSwiping}
                />
              </React.Fragment>
            ))}
          </GroupedCard>
        )}

        {data.overview.later.length > 0 ? (
          <View style={styles.laterWrap}>
            <CollapsibleSection
              title="Later this year"
              countLabel={`${data.overview.later.length}`}
            >
              {() => (
                <View style={styles.laterInner}>
                  {data.overview.later.map((item, idx) => (
                    <React.Fragment key={`${item.benefit.id}:${item.period?.key ?? idx}`}>
                      {idx > 0 ? <HairlineDivider inset={52} /> : null}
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
          </View>
        ) : null}
      </View>

      {/* Active Sign-up Bonuses */}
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
                            <Text style={styles.linkText}>{editing ? "Cancel" : "Log spend"}</Text>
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
            onTrailingPress={() => onNavigateTab("offers")}
          />
          <GroupedCard>
            {data.overview.expiringOffers.map((offer, idx) => (
              <React.Fragment key={offer.key}>
                {idx > 0 ? <HairlineDivider inset={16} /> : null}
                <Pressable
                  onPress={() => {
                    tapHaptic();
                    onNavigateTab("offers");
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

      {/* Annual Fees */}
      {data.overview.feesDue.length > 0
        ? (() => {
            const soonFeeCount = data.overview.feesDue.filter(
              (f) => f.daysUntilFee !== null && f.daysUntilFee <= 60,
            ).length;
            const initialFeeCount =
              soonFeeCount === 1 ? 1 : Math.min(2, data.overview.feesDue.length);
            const visibleFees = showAllFees
              ? data.overview.feesDue
              : data.overview.feesDue.slice(0, initialFeeCount);
            const hiddenFeeCount = Math.max(0, data.overview.feesDue.length - initialFeeCount);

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
                  onTrailingPress={hiddenFeeCount > 0 ? () => setShowAllFees((v) => !v) : undefined}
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
                        <Text
                          style={[
                            styles.rightAmount,
                            NUM_STYLE,
                            { color: fee.netCents >= 0 ? colors.greenInk : colors.redInk },
                          ]}
                        >
                          {formatSignedCents(fee.netCents)}
                        </Text>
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
  );
});

const makeStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    content: {
      paddingHorizontal: 16,
      paddingTop: 6,
      gap: 18,
    },
    flexShrink: {
      flex: 1,
    },
    rowPressed: {
      opacity: 0.65,
    },
    widgetStack: {
      gap: 10,
    },
    capturedTile: {
      gap: 10,
    },
    widgetTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    widgetEyebrow: {
      fontSize: 12,
      fontWeight: "600",
      letterSpacing: 0.5,
      color: COLORS.muted,
    },
    heroAmountRow: {
      flexDirection: "row",
      alignItems: "baseline",
      gap: 8,
    },
    heroAmount: {
      fontSize: 34,
      fontWeight: "700",
      color: COLORS.ink,
      letterSpacing: -0.9,
    },
    heroOf: {
      fontSize: 15,
      fontWeight: "500",
      color: COLORS.muted,
    },
    widgetFoot: {
      fontSize: 13,
      color: COLORS.muted,
    },
    twoUpRow: {
      flexDirection: "row",
      gap: 10,
    },
    halfTileWrap: {
      flex: 1,
    },
    halfTile: {
      flex: 1,
      gap: 4,
      padding: 14,
    },
    tileIconHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginBottom: 4,
    },
    halfLabel: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.muted,
      flex: 1,
    },
    halfValue: {
      fontSize: 22,
      fontWeight: "700",
      color: COLORS.ink,
      letterSpacing: -0.4,
    },
    halfSub: {
      fontSize: 12.5,
      color: COLORS.muted,
    },
    spotlightBlock: {
      gap: 10,
    },
    spotlightSearchWrap: {
      width: "100%",
    },
    catScroll: {
      flexDirection: "row",
      gap: 7,
      paddingVertical: 1,
    },
    catChip: {
      minHeight: 33,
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
      fontSize: 13.5,
      fontWeight: "500",
      color: COLORS.ink,
    },
    catChipTextActive: {
      color: COLORS.primaryInk,
      fontWeight: "600",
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
      borderRadius: 8,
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
      paddingVertical: 12,
      gap: 12,
      minHeight: 54,
    },
    rowTitle: {
      fontSize: 16,
      fontWeight: "600",
      color: COLORS.ink,
      letterSpacing: -0.25,
    },
    rowSub: {
      fontSize: 13,
      color: COLORS.muted,
      marginTop: 1,
    },
    rightAmount: {
      fontSize: 15,
      fontWeight: "600",
      color: COLORS.ink,
    },
    dueSmall: {
      fontSize: 13,
      fontWeight: "600",
    },
    progressRow: {
      paddingHorizontal: 14,
      paddingVertical: 13,
      gap: 9,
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
      fontSize: 14,
      fontWeight: "600",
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
      fontWeight: "600",
      color: COLORS.ink,
    },
  });
