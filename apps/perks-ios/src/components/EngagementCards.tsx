import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  AppIcon,
  Badge,
  Button,
  CardSwatch,
  HairlineDivider,
  NUM_STYLE,
  SectionCard,
  useTheme,
  useThemedStyles,
  type ThemeColors,
} from "./ui";
import { formatCents, ordinal } from "../lib/format";
import { successHaptic, tapHaptic } from "../lib/haptics";
import type { MobileActionPayload, MobileMonthlyRecap, MobileStreakSummary } from "../types";

/**
 * Compact Monthly Closeout Streak pill displayed in the Overview hero card.
 */
export const MonthlyStreakPill = React.memo(function MonthlyStreakPill({
  streak,
}: {
  streak: MobileStreakSummary;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  if (streak.currentMonthlyStreak <= 0 && streak.thisMonthTotalCount <= 0) {
    return null;
  }

  if (streak.currentMonthlyStreak > 0) {
    return (
      <View style={styles.streakPillHot}>
        <AppIcon name="flame.fill" size={13} color={colors.amberInk} />
        <Text style={[styles.streakPillHotText, NUM_STYLE]}>
          {streak.currentMonthlyStreak}-mo 100% streak
        </Text>
      </View>
    );
  }

  if (streak.thisMonthComplete) {
    return (
      <View style={styles.streakPillGreen}>
        <AppIcon name="checkmark.circle.fill" size={13} color={colors.greenInk} />
        <Text style={[styles.streakPillGreenText, NUM_STYLE]}>100% monthly credits used</Text>
      </View>
    );
  }

  return (
    <View style={styles.streakPillNeutral}>
      <Text style={[styles.streakPillNeutralText, NUM_STYLE]}>
        {streak.thisMonthCapturedCount}/{streak.thisMonthTotalCount} monthly credits
      </Text>
    </View>
  );
});

/**
 * Friendly contextual opt-in banner shown on Overview only after the user has >= 1 card
 * and has not yet registered a push device or recently dismissed the prompt.
 */
export const PushOptInBanner = React.memo(function PushOptInBanner({
  busy,
  onEnable,
  onDismiss,
}: {
  busy: boolean;
  onEnable: () => void;
  onDismiss: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  return (
    <SectionCard style={styles.optInCard}>
      <View style={styles.optInHeader}>
        <View style={[styles.circleBadge, { backgroundColor: colors.primarySoft }]}>
          <AppIcon name="bell.badge.fill" size={18} color={colors.primary} />
        </View>
        <View style={styles.flexShrink}>
          <Text style={styles.cardTitle}>Get a heads-up before your credits reset</Text>
          <Text style={styles.cardSub}>
            Last-call reminders, 1st-of-month resets, and friend nudges. Never more than 1 alert a
            day.
          </Text>
        </View>
      </View>
      <View style={styles.optInActions}>
        <Button
          label="Turn on notifications"
          size="sm"
          icon="bell.fill"
          loading={busy}
          onPress={onEnable}
        />
        <Button label="Not now" size="sm" variant="ghost" disabled={busy} onPress={onDismiss} />
      </View>
    </SectionCard>
  );
});

/**
 * "Close Out the Month" 30-second habit ritual shown during the last 5 days of the month.
 */
export const CloseoutRitualCard = React.memo(function CloseoutRitualCard({
  streak,
  busyKey,
  onAction,
  onOpenCard,
}: {
  streak: MobileStreakSummary;
  busyKey: string | null;
  onAction: (payload: MobileActionPayload, key: string) => Promise<void>;
  onOpenCard: (cardId: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  if (!streak.inCloseoutWindow) return null;

  if (streak.closeoutCredits.length === 0) {
    if (!streak.thisMonthComplete || streak.thisMonthTotalCount === 0) return null;
    return (
      <SectionCard style={styles.closedOutCard}>
        <View style={styles.closedOutRow}>
          <View style={[styles.circleBadge, { backgroundColor: colors.greenBg }]}>
            <AppIcon name="checkmark.circle.fill" size={20} color={colors.greenInk} />
          </View>
          <View style={styles.flexShrink}>
            <Text style={styles.cardTitle}>Month closed out!</Text>
            <Text style={[styles.cardSub, NUM_STYLE]}>
              {streak.currentMonthlyStreak > 0
                ? `All ${streak.thisMonthTotalCount} monthly credits handled · 🔥 ${streak.currentMonthlyStreak}-mo streak alive.`
                : `All ${streak.thisMonthTotalCount} monthly credits handled before reset.`}
            </Text>
          </View>
        </View>
      </SectionCard>
    );
  }

  return (
    <SectionCard style={styles.closeoutCard}>
      <View style={styles.closeoutHeader}>
        <View style={styles.flexShrink}>
          <View style={styles.closeoutTitleRow}>
            <Text style={styles.cardTitle}>Close out the month</Text>
            <Badge
              label={
                streak.closeoutDaysLeft === 0 ? "Ends today" : `${streak.closeoutDaysLeft}d left`
              }
              tone="amber"
            />
          </View>
          <Text style={[styles.cardSub, NUM_STYLE]}>
            {formatCents(streak.closeoutRemainingCents)} across {streak.closeoutCredits.length}{" "}
            monthly credit{streak.closeoutCredits.length === 1 ? "" : "s"} — mark used or skip in 30
            seconds.
          </Text>
        </View>
      </View>

      <View style={styles.closeoutList}>
        {streak.closeoutCredits.map((credit, idx) => {
          const markKey = `closeout.mark:${credit.benefitId}:${credit.periodKey}`;
          const skipKey = `closeout.skip:${credit.benefitId}:${credit.periodKey}`;
          return (
            <React.Fragment key={`${credit.benefitId}:${credit.periodKey}`}>
              {idx > 0 ? <HairlineDivider /> : null}
              <View style={styles.closeoutItem}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    tapHaptic();
                    onOpenCard(credit.cardId);
                  }}
                  style={styles.closeoutItemTop}
                >
                  <CardSwatch style={credit.cardStyle} />
                  <View style={styles.flexShrink}>
                    <Text style={styles.creditName} numberOfLines={1}>
                      {credit.benefitName}
                    </Text>
                    <Text style={styles.creditCardName} numberOfLines={1}>
                      {credit.cardName}
                    </Text>
                  </View>
                  <Text style={[styles.creditAmount, NUM_STYLE]}>
                    {formatCents(credit.remainingCents)}
                  </Text>
                </Pressable>

                <View style={styles.closeoutBtnRow}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busyKey !== null}
                    onPress={() => {
                      successHaptic();
                      void onAction(
                        {
                          type: "usage.markUsed",
                          benefitId: credit.benefitId,
                          periodKey: credit.periodKey,
                        },
                        markKey,
                      );
                    }}
                    style={({ pressed }) => [
                      styles.closeoutPrimaryBtn,
                      (pressed || busyKey === markKey) && styles.pressed,
                    ]}
                  >
                    <AppIcon name="checkmark" size={14} color={colors.primaryInk} weight="bold" />
                    <Text style={styles.closeoutPrimaryText}>
                      {busyKey === markKey ? "Saving…" : "Mark used"}
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    disabled={busyKey !== null}
                    onPress={() => {
                      tapHaptic();
                      void onAction(
                        {
                          type: "usage.skipPeriod",
                          benefitId: credit.benefitId,
                          periodKey: credit.periodKey,
                        },
                        skipKey,
                      );
                    }}
                    style={({ pressed }) => [
                      styles.closeoutSkipBtn,
                      (pressed || busyKey === skipKey) && styles.pressed,
                    ]}
                  >
                    <Text style={styles.closeoutSkipText}>
                      {busyKey === skipKey ? "Skipping…" : "Skip"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </React.Fragment>
          );
        })}
      </View>
    </SectionCard>
  );
});

/**
 * Monthly Wrapped Recap Card shown in the first 7 days of the month (collapsible & re-openable).
 */
export const MonthlyWrappedCard = React.memo(function MonthlyWrappedCard({
  recap,
  collapsed,
  onToggleCollapse,
}: {
  recap: MobileMonthlyRecap;
  collapsed: boolean;
  onToggleCollapse: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  if (collapsed) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          tapHaptic();
          onToggleCollapse();
        }}
        style={({ pressed }) => [styles.wrappedPillRow, pressed && styles.pressed]}
      >
        <View style={[styles.smallIconBox, { backgroundColor: "#5856D6" }]}>
          <AppIcon name="sparkles" size={13} color="#FFFFFF" />
        </View>
        <Text style={[styles.wrappedPillText, NUM_STYLE]} numberOfLines={1}>
          {recap.monthLabel} Wrapped · {formatCents(recap.capturedCents)} ({recap.capturePct}%)
        </Text>
        <Text style={styles.linkText}>Open</Text>
      </Pressable>
    );
  }

  return (
    <SectionCard style={styles.wrappedCard}>
      <View style={styles.wrappedHeader}>
        <View style={styles.wrappedTitleCluster}>
          <View style={[styles.smallIconBox, { backgroundColor: "#5856D6" }]}>
            <AppIcon name="sparkles" size={13} color="#FFFFFF" />
          </View>
          <Text style={styles.wrappedEyebrow}>{recap.monthLabel.toUpperCase()} WRAPPED</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hide monthly recap"
          onPress={() => {
            tapHaptic();
            onToggleCollapse();
          }}
          style={styles.hideTouch}
        >
          <Text style={styles.hideText}>Hide</Text>
        </Pressable>
      </View>

      <View style={styles.wrappedHeroRow}>
        <Text style={[styles.wrappedHeroAmount, NUM_STYLE]}>
          {formatCents(recap.capturedCents)}
        </Text>
        <Badge
          label={`${recap.capturePct}% captured`}
          tone={recap.capturePct >= 80 ? "green" : recap.capturePct >= 50 ? "amber" : "neutral"}
        />
      </View>

      <Text style={[styles.cardSub, NUM_STYLE]}>
        {recap.availableCents > 0
          ? `Captured of ${formatCents(recap.availableCents)} available last month`
          : "Last month’s captured card credits"}
      </Text>

      <View style={styles.wrappedStatsRow}>
        <View style={styles.wrappedStatTile}>
          <Text style={styles.wrappedStatLabel}>Credits used</Text>
          <Text style={[styles.wrappedStatVal, NUM_STYLE]}>{recap.creditsUsedCount}</Text>
        </View>

        {recap.topCardName ? (
          <View style={styles.wrappedStatTile}>
            <Text style={styles.wrappedStatLabel}>Top card</Text>
            <Text style={styles.wrappedStatVal} numberOfLines={1}>
              {recap.topCardName}
            </Text>
            <Text style={[styles.wrappedStatSub, NUM_STYLE]}>
              {formatCents(recap.topCardCents)}
            </Text>
          </View>
        ) : null}

        {recap.groupRank !== null && recap.groupSize > 1 ? (
          <View style={styles.wrappedStatTile}>
            <Text style={styles.wrappedStatLabel}>Group rank</Text>
            <Text
              style={[
                styles.wrappedStatVal,
                NUM_STYLE,
                recap.groupRank === 1 && { color: colors.greenInk },
              ]}
            >
              {ordinal(recap.groupRank)} of {recap.groupSize}
            </Text>
          </View>
        ) : null}
      </View>
    </SectionCard>
  );
});

/**
 * Win-back banner shown when the user returns after an extended break.
 */
export const WinBackBanner = React.memo(function WinBackBanner({
  daysSinceActive,
  onOpenCatchUp,
}: {
  daysSinceActive: number | null;
  onOpenCatchUp: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  return (
    <SectionCard style={styles.winbackCard}>
      <View style={styles.optInHeader}>
        <View style={[styles.circleBadge, { backgroundColor: colors.primarySoft }]}>
          <AppIcon name="tray.and.arrow.down" size={18} color={colors.primary} />
        </View>
        <View style={styles.flexShrink}>
          <Text style={styles.cardTitle}>Welcome back — catch up fast</Text>
          <Text style={styles.cardSub}>
            {daysSinceActive && daysSinceActive >= 14
              ? `It’s been ${daysSinceActive} days. Import a statement or log missed credits in seconds.`
              : "Import a quick CSV statement or mark any credits you used while away."}
          </Text>
        </View>
      </View>
      <View style={styles.optInActions}>
        <Button
          label="Open Catch-Up"
          size="sm"
          icon="tray.and.arrow.down"
          onPress={onOpenCatchUp}
        />
      </View>
    </SectionCard>
  );
});

const makeStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    flexShrink: {
      flex: 1,
      minWidth: 0,
    },
    pressed: {
      opacity: 0.72,
    },
    streakPillHot: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: COLORS.amberBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: COLORS.amberBorder,
    },
    streakPillHotText: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.amberInk,
    },
    streakPillGreen: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: COLORS.greenBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: COLORS.greenBorder,
    },
    streakPillGreenText: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.greenInk,
    },
    streakPillNeutral: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: COLORS.subtle,
    },
    streakPillNeutralText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.muted,
    },
    optInCard: {
      gap: 12,
      borderWidth: 1,
      borderColor: COLORS.primarySoft,
    },
    winbackCard: {
      gap: 12,
      borderWidth: 1,
      borderColor: COLORS.primarySoft,
    },
    optInHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
    },
    circleBadge: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    cardTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: COLORS.ink,
      letterSpacing: -0.25,
    },
    cardSub: {
      fontSize: 13,
      lineHeight: 18,
      color: COLORS.muted,
      marginTop: 2,
    },
    optInActions: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
    },
    closedOutCard: {
      borderWidth: 1,
      borderColor: COLORS.greenBorder,
      backgroundColor: COLORS.greenBg,
    },
    closedOutRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    closeoutCard: {
      gap: 12,
      borderWidth: 1,
      borderColor: COLORS.amberBorder,
    },
    closeoutHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 10,
    },
    closeoutTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
    },
    closeoutList: {
      gap: 10,
    },
    closeoutItem: {
      gap: 10,
      paddingTop: 4,
    },
    closeoutItemTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    creditName: {
      fontSize: 15,
      fontWeight: "600",
      color: COLORS.ink,
    },
    creditCardName: {
      fontSize: 12.5,
      color: COLORS.muted,
      marginTop: 1,
    },
    creditAmount: {
      fontSize: 16,
      fontWeight: "700",
      color: COLORS.ink,
    },
    closeoutBtnRow: {
      flexDirection: "row",
      gap: 8,
    },
    closeoutPrimaryBtn: {
      flex: 1,
      minHeight: 42,
      borderRadius: 11,
      backgroundColor: COLORS.primary,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingHorizontal: 14,
    },
    closeoutPrimaryText: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.primaryInk,
    },
    closeoutSkipBtn: {
      minWidth: 84,
      minHeight: 42,
      borderRadius: 11,
      backgroundColor: COLORS.subtle,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 14,
    },
    closeoutSkipText: {
      fontSize: 14,
      fontWeight: "600",
      color: COLORS.muted,
    },
    wrappedPillRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.card,
      borderRadius: 14,
      paddingHorizontal: 12,
      minHeight: 46,
      gap: 10,
    },
    wrappedPillText: {
      flex: 1,
      fontSize: 13.5,
      fontWeight: "600",
      color: COLORS.ink,
    },
    linkText: {
      fontSize: 13.5,
      fontWeight: "600",
      color: COLORS.primary,
    },
    smallIconBox: {
      width: 24,
      height: 24,
      borderRadius: 7,
      alignItems: "center",
      justifyContent: "center",
    },
    wrappedCard: {
      gap: 10,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
    },
    wrappedHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    wrappedTitleCluster: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    wrappedEyebrow: {
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 0.6,
      color: COLORS.muted,
    },
    hideTouch: {
      minHeight: 34,
      minWidth: 44,
      alignItems: "flex-end",
      justifyContent: "center",
    },
    hideText: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.muted,
    },
    wrappedHeroRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      flexWrap: "wrap",
    },
    wrappedHeroAmount: {
      fontSize: 30,
      fontWeight: "700",
      letterSpacing: -0.7,
      color: COLORS.ink,
    },
    wrappedStatsRow: {
      flexDirection: "row",
      gap: 8,
      marginTop: 2,
    },
    wrappedStatTile: {
      flex: 1,
      minWidth: 0,
      backgroundColor: COLORS.subtle,
      borderRadius: 12,
      padding: 10,
      gap: 2,
    },
    wrappedStatLabel: {
      fontSize: 11,
      fontWeight: "600",
      color: COLORS.muted,
    },
    wrappedStatVal: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.ink,
    },
    wrappedStatSub: {
      fontSize: 11.5,
      fontWeight: "600",
      color: COLORS.muted,
    },
  });
