import React, { useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import {
  AppIcon,
  Badge,
  Button,
  CardSwatch,
  CollapsibleSection,
  DisclosureChevron,
  FieldInput,
  GroupedCard,
  IconButton,
  LargeTitleHeader,
  Meter,
  ModalSheetHeader,
  NUM_STYLE,
  SectionCard,
  useTabBarClearance,
  useTheme,
  useThemedStyles,
  type ThemeColors,
} from "../components/ui";
import { dueLabel, formatCents, formatDate, ordinal } from "../lib/format";
import { successHaptic, tapHaptic } from "../lib/haptics";
import { formatLastActive } from "../lib/last-active";
import type {
  MobileActionPayload,
  MobileActionResponse,
  MobileBootstrap,
  MobileInvite,
  MobilePersonCard,
  MobilePersonOfferGroup,
} from "../types";

const PersonCardItem = React.memo(function PersonCardItem({
  card,
  year,
}: {
  card: MobilePersonCard;
  year: string;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [expanded, setExpanded] = useState(false);
  const hasBreakdown = card.credits.used.length > 0 || card.credits.unused.length > 0;

  return (
    <SectionCard style={styles.personCard}>
      <Pressable
        accessibilityRole="button"
        disabled={!hasBreakdown}
        onPress={() => {
          tapHaptic();
          setExpanded((v) => !v);
        }}
        style={styles.cardHeaderPress}
      >
        <View style={styles.cardTopRow}>
          <View style={styles.cardIdentity}>
            <CardSwatch style={card.style} size="md" />
            <View style={styles.flexShrink}>
              <Text style={styles.cardTitle}>{card.name}</Text>
              <Text style={[styles.metaText, NUM_STYLE]}>
                {card.availableCents > 0
                  ? `${formatCents(card.capturedCents)} of ${formatCents(card.availableCents)} used · ${Math.round(card.share * 100)}%`
                  : "No credits tracked"}
              </Text>
            </View>
          </View>
          <View style={styles.rightCluster}>
            {card.place ? (
              <Badge
                label={`${ordinal(card.place.rank)} of ${card.place.of}`}
                tone={card.place.rank === 1 ? "green" : "neutral"}
              />
            ) : null}
            {hasBreakdown ? (
              <AppIcon
                name={expanded ? "chevron.up" : "chevron.down"}
                size={13}
                color={colors.muted}
                weight="bold"
                fallback={expanded ? "⌃" : "⌄"}
              />
            ) : null}
          </View>
        </View>

        {card.availableCents > 0 ? (
          <Meter
            value={card.capturedCents}
            max={card.availableCents}
            tone={card.capturedCents >= card.availableCents ? "green" : "dark"}
          />
        ) : null}
      </Pressable>

      {expanded && hasBreakdown ? (
        <View style={styles.breakdownWrap}>
          {card.credits.used.length > 0 ? (
            <View style={styles.breakdownCol}>
              <Text style={styles.breakdownHeading}>Used most in {year}</Text>
              {card.credits.used.map((line) => (
                <View key={line.benefitId} style={styles.breakdownRow}>
                  <Text style={styles.breakdownName} numberOfLines={1}>
                    {line.name}
                  </Text>
                  <Text style={[styles.breakdownVal, NUM_STYLE]}>
                    {formatCents(line.usedCents)}
                    {line.availableCents > 0 ? ` / ${formatCents(line.availableCents)}` : ""}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {card.credits.unused.length > 0 ? (
            <View style={styles.breakdownCol}>
              <Text style={styles.breakdownHeading}>Still to use in {year}</Text>
              {card.credits.unused.map((line) => (
                <View key={line.benefitId} style={styles.breakdownRow}>
                  <Text style={styles.breakdownName} numberOfLines={1}>
                    {line.name}
                  </Text>
                  <Text style={[styles.breakdownValMuted, NUM_STYLE]}>
                    {formatCents(line.leftCents)} left
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </SectionCard>
  );
});

const SharedOfferItem = React.memo(function SharedOfferItem({
  firstName,
  group,
  today,
}: {
  firstName: string;
  group: MobilePersonOfferGroup;
  today: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const due = dueLabel(group.daysLeft);

  const handleAsk = () => {
    tapHaptic();
    const cardNames = group.cards.map((c) => c.cardName).filter(Boolean);
    const cardPart = cardNames.length > 0 ? ` on your ${cardNames.slice(0, 2).join(" / ")}` : "";
    const expPart = group.expiresOn ? `, exp ${formatDate(group.expiresOn, today)}` : "";
    const details = group.details
      ? ` (${group.details}${expPart})`
      : expPart
        ? ` (${expPart.slice(2)})`
        : "";
    void Share.share({
      message: `Hey ${firstName}! Saw on Perks you have the ${group.merchant} offer${details}${cardPart} — any chance I could use it?`,
    });
  };

  return (
    <View style={styles.offerRow}>
      <View style={styles.offerTop}>
        <Text style={styles.offerMerchant}>{group.merchant}</Text>
        <View style={styles.badgeWrap}>
          {group.rateLabel ? (
            <Badge
              label={group.rateLabel}
              tone={
                group.rate !== null && group.rate >= 0.5
                  ? "green"
                  : group.weak
                    ? "neutral"
                    : "amber"
              }
            />
          ) : null}
          {group.missingFromMine ? <Badge label="Not in your offers" tone="neutral" /> : null}
        </View>
      </View>

      <Text style={styles.offerDetails}>
        {group.details || "Added to card. Deal text wasn't saved."}
      </Text>

      <Text style={[styles.metaText, NUM_STYLE]}>
        {group.maxCents !== null ? `Up to ${formatCents(group.maxCents)} · ` : ""}
        {group.expiresOn ? `Expires ${formatDate(group.expiresOn, today)}` : "No expiry saved"}
        {due ? ` (${due})` : ""}
      </Text>

      {group.cards.length > 0 ? (
        <View style={styles.offerCardChips}>
          {group.cards.map((c) => (
            <View key={c.id} style={styles.offerCardChip}>
              <CardSwatch style={c.cardStyle} />
              <Text style={styles.offerCardName} numberOfLines={1}>
                {c.cardName}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.offerAskRow}>
        <Button
          label={`Ask ${firstName}`}
          size="sm"
          icon="square.and.arrow.up"
          variant="secondary"
          onPress={handleAsk}
        />
      </View>
    </View>
  );
});

function daysInactive(
  lastActiveAt: string | null | undefined,
  now: Date = new Date(),
): number | null {
  if (!lastActiveAt) return null;
  const at = new Date(lastActiveAt);
  if (Number.isNaN(at.getTime())) return null;
  return Math.floor((now.getTime() - at.getTime()) / (24 * 60 * 60 * 1000));
}

function pickNudgeContext(entry: { cards: MobilePersonCard[] | null } | undefined): {
  benefitName?: string;
  cardName?: string;
  remainingCents?: number;
} {
  if (!entry?.cards) return {};
  for (const card of entry.cards) {
    const topUnused = card.credits.unused[0];
    if (topUnused && topUnused.leftCents > 0) {
      return {
        benefitName: topUnused.name,
        cardName: card.name,
        remainingCents: topUnused.leftCents,
      };
    }
  }
  return {};
}

function buildShareMessage(invite: MobileInvite, testflightUrl: string | null): string {
  const first = invite.name.trim().split(/\s+/)[0] || "";
  const greeting = first ? `Hey ${first}, ` : "";
  const ios = testflightUrl ? `\n\niPhone app (TestFlight): ${testflightUrl}` : "";
  return `${greeting}join me on Perks to track credit card perks and offers: ${invite.inviteUrl}${ios}`;
}

export const PeopleScreen = React.memo(function PeopleScreen({
  data,
  refreshing,
  busyKey,
  onRefresh,
  onRunRawAction,
}: {
  data: MobileBootstrap;
  refreshing: boolean;
  busyKey: string | null;
  onRefresh: () => void;
  onRunRawAction: (payload: MobileActionPayload, key: string) => Promise<MobileActionResponse>;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tabBarClearance = useTabBarClearance();
  const { leaderboard, others, invites, emailConfigured, testflightUrl } = data.people;
  const pendingInvites = useMemo(() => invites.filter((i) => !i.acceptedAt), [invites]);
  const joinedInvites = useMemo(() => invites.filter((i) => Boolean(i.acceptedAt)), [invites]);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [localNudgedIds, setLocalNudgedIds] = useState<Record<string, boolean>>({});
  const year = data.today.slice(0, 4);

  const nudgedTodaySet = useMemo(() => {
    const set = new Set<string>(data.engagement.nudgedTodayUserIds);
    for (const [id, flag] of Object.entries(localNudgedIds)) {
      if (flag) set.add(id);
    }
    return set;
  }, [data.engagement.nudgedTodayUserIds, localNudgedIds]);

  const othersById = useMemo(() => new Map(others.map((o) => [o.id, o])), [others]);

  async function handleNudgeFriend(userId: string) {
    if (nudgedTodaySet.has(userId)) return;
    const entry = othersById.get(userId);
    const context = pickNudgeContext(entry);
    try {
      await onRunRawAction(
        {
          type: "people.nudge",
          targetUserId: userId,
          ...context,
        },
        `people.nudge:${userId}`,
      );
      setLocalNudgedIds((prev) => ({ ...prev, [userId]: true }));
      successHaptic();
    } catch {
      // Error surfaced via banner
    }
  }

  const person = useMemo(
    () => others.find((x) => x.id === selectedPersonId) ?? others[0] ?? null,
    [others, selectedPersonId],
  );

  async function handleCreateInvite() {
    setInviteError(null);
    const email = inviteEmail.trim();
    if (!email) {
      setInviteError("Enter your friend’s email address.");
      return;
    }
    try {
      await onRunRawAction(
        { type: "invite.create", email, name: inviteName.trim() || undefined },
        "invite.create",
      );
      setInviteName("");
      setInviteEmail("");
    } catch {
      // Error surfaced via banner
    }
  }

  async function handleCopyInvite(invite: MobileInvite) {
    await Clipboard.setStringAsync(invite.inviteUrl);
    successHaptic();
    setCopiedId(invite.id);
    setTimeout(() => setCopiedId((curr) => (curr === invite.id ? null : curr)), 2000);
  }

  async function handleShareInvite(invite: MobileInvite) {
    tapHaptic();
    await Share.share({
      message: buildShareMessage(invite, testflightUrl),
      url: invite.inviteUrl,
    });
  }

  function handleRevokeInvite(invite: MobileInvite) {
    Alert.alert(
      "Revoke invite?",
      `${invite.name || invite.email} won’t be able to create an account until you invite them again.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Revoke",
          style: "destructive",
          onPress: () => {
            void onRunRawAction(
              { type: "invite.revoke", id: invite.id },
              `invite.revoke:${invite.id}`,
            ).catch(() => undefined);
          },
        },
      ],
    );
  }

  return (
    <View style={styles.screenRoot}>
      <ScrollView
        removeClippedSubviews={Platform.OS === "android"}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarClearance + 22 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
      >
        <LargeTitleHeader
          title="People"
          eyebrow={
            others.length > 0
              ? `${others.length + 1} in group`
              : pendingInvites.length > 0
                ? `${pendingInvites.length} pending invite`
                : undefined
          }
          right={
            <IconButton
              icon="person.badge.plus"
              label="Invite a friend"
              tone="primary"
              onPress={() => setInviteOpen(true)}
            />
          }
        />

        {pendingInvites.length > 0 ? (
          <GroupedCard>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                tapHaptic();
                setInviteOpen(true);
              }}
              style={({ pressed }) => [styles.pendingBannerRow, pressed && { opacity: 0.65 }]}
            >
              <View style={[styles.pendingIconBox, { backgroundColor: colors.primary }]}>
                <AppIcon name="envelope.badge.fill" size={14} color="#FFFFFF" />
              </View>
              <View style={styles.flexShrink}>
                <Text style={styles.inviteName}>
                  {pendingInvites.length} pending invite{pendingInvites.length === 1 ? "" : "s"}
                </Text>
                <Text style={styles.metaText} numberOfLines={1}>
                  {pendingInvites.map((i) => i.name || i.email).join(", ")}
                </Text>
              </View>
              <DisclosureChevron />
            </Pressable>
          </GroupedCard>
        ) : null}

        {leaderboard.length >= 2 ? (
          <SectionCard style={styles.leaderboardCard}>
            <Text style={styles.sectionLabel}>Credits used in {year}</Text>
            <View style={styles.leaderList}>
              {leaderboard.map((row, idx) => {
                const otherEntry = othersById.get(row.userId);
                const canSelect = !row.isMe && Boolean(otherEntry);
                const inactiveDays = daysInactive(otherEntry?.lastActiveAt);
                const hasUnusedCredits = row.availableCents > row.capturedCents;
                const nudgeEligible =
                  !row.isMe && (hasUnusedCredits || (inactiveDays !== null && inactiveDays > 10));
                const nudged = nudgedTodaySet.has(row.userId);
                const nudging = busyKey === `people.nudge:${row.userId}`;
                return (
                  <View key={row.userId} style={styles.leaderRow}>
                    <Pressable
                      disabled={!canSelect}
                      onPress={() => {
                        tapHaptic();
                        setSelectedPersonId(row.userId);
                      }}
                      style={styles.leaderPressArea}
                    >
                      <View style={styles.leaderTop}>
                        <View style={styles.leaderNameRow}>
                          <Text style={[styles.rankLabel, NUM_STYLE]}>{ordinal(idx + 1)}</Text>
                          <Text style={[styles.leaderName, row.isMe && styles.leaderNameMe]}>
                            {row.isMe ? "You" : row.firstName}
                          </Text>
                          {row.monthlyStreak > 0 ? (
                            <View style={styles.leaderStreakBadge}>
                              <AppIcon name="flame.fill" size={11} color={colors.amberInk} />
                              <Text style={[styles.leaderStreakText, NUM_STYLE]}>
                                {row.monthlyStreak}mo
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={[styles.leaderStats, NUM_STYLE]}>
                          <Text style={styles.leaderAmount}>{formatCents(row.capturedCents)}</Text>
                          {row.availableCents > 0
                            ? ` of ${formatCents(row.availableCents)} · ${Math.round(row.share * 100)}%`
                            : ""}
                        </Text>
                      </View>
                      <Meter
                        value={row.capturedCents}
                        max={row.availableCents}
                        tone={idx === 0 ? "green" : "dark"}
                      />
                    </Pressable>

                    {nudgeEligible ? (
                      <View style={styles.leaderNudgeRow}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={
                            nudged
                              ? `Already nudged ${row.firstName} today`
                              : `Nudge ${row.firstName}`
                          }
                          disabled={nudged || nudging}
                          onPress={() => void handleNudgeFriend(row.userId)}
                          style={({ pressed }) => [
                            styles.nudgeBtn,
                            nudged && styles.nudgeBtnDone,
                            (pressed || nudging) && !nudged && { opacity: 0.7 },
                          ]}
                        >
                          <AppIcon
                            name={nudged ? "checkmark" : "hand.wave.fill"}
                            size={12}
                            color={nudged ? colors.greenInk : colors.primary}
                          />
                          <Text style={[styles.nudgeBtnText, nudged && styles.nudgeBtnTextDone]}>
                            {nudged ? "Nudged ✓" : nudging ? "Nudging…" : "Nudge"}
                          </Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
            <Text style={styles.footHint}>
              Only people sharing group rankings in Settings are listed.
            </Text>
          </SectionCard>
        ) : null}

        {!person ? (
          <SectionCard>
            <Text style={styles.subtitle}>
              Nobody else has added cards or pasted an offers page yet. Once they do, they show up
              here.
            </Text>
          </SectionCard>
        ) : (
          <>
            {others.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.personPills}
              >
                {others.map((p) => {
                  const active = p.id === person.id;
                  return (
                    <Pressable
                      key={p.id}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        tapHaptic();
                        setSelectedPersonId(p.id);
                      }}
                      style={[styles.personPill, active && styles.personPillActive]}
                    >
                      <Text style={[styles.personPillText, active && styles.personPillTextActive]}>
                        {p.firstName}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            <View style={styles.personMetaRow}>
              <Text style={styles.metaText}>
                Last active: {formatLastActive(person.lastActiveAt)}
              </Text>
              {(() => {
                const pInactive = daysInactive(person.lastActiveAt);
                const pHasUnused = Boolean(
                  person.cards?.some((c) => c.availableCents > c.capturedCents),
                );
                if (!pHasUnused && (pInactive === null || pInactive <= 10)) return null;
                const pNudged = nudgedTodaySet.has(person.id);
                const pNudging = busyKey === `people.nudge:${person.id}`;
                return (
                  <Pressable
                    accessibilityRole="button"
                    disabled={pNudged || pNudging}
                    onPress={() => void handleNudgeFriend(person.id)}
                    style={({ pressed }) => [
                      styles.nudgeBtn,
                      pNudged && styles.nudgeBtnDone,
                      (pressed || pNudging) && !pNudged && { opacity: 0.7 },
                    ]}
                  >
                    <AppIcon
                      name={pNudged ? "checkmark" : "hand.wave.fill"}
                      size={12}
                      color={pNudged ? colors.greenInk : colors.primary}
                    />
                    <Text style={[styles.nudgeBtnText, pNudged && styles.nudgeBtnTextDone]}>
                      {pNudged ? "Nudged ✓" : pNudging ? "Nudging…" : `Nudge ${person.firstName}`}
                    </Text>
                  </Pressable>
                );
              })()}
            </View>

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>{person.firstName}’s cards</Text>
              {person.cards && person.cards.length > 0 ? (
                <>
                  <Text style={styles.metaText}>Tap a card to see its credit breakdown.</Text>
                  <View style={styles.cardStack}>
                    {person.cards.map((c) => (
                      <PersonCardItem key={c.cardId} card={c} year={year} />
                    ))}
                  </View>
                </>
              ) : (
                <SectionCard>
                  <Text style={styles.subtitle}>
                    {person.sharing
                      ? "No open cards yet."
                      : `${person.firstName} keeps card totals private (Group rankings is off in their Settings).`}
                  </Text>
                </SectionCard>
              )}
            </View>

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>
                {person.firstName}’s offers{" "}
                <Text style={styles.countText}>
                  · {person.offers?.groups.length ?? 0} available
                </Text>
              </Text>

              {!person.offers || person.offers.groups.length === 0 ? (
                <SectionCard>
                  <Text style={styles.subtitle}>No offers pasted yet.</Text>
                </SectionCard>
              ) : (
                <>
                  <Text
                    style={[
                      styles.freshnessText,
                      person.offers.stale ? styles.freshnessStale : styles.freshnessFresh,
                    ]}
                  >
                    {person.offers.lastPastedOn
                      ? `Last pasted ${formatDate(person.offers.lastPastedOn, data.today)}${
                          person.offers.stale ? ", so this may be out of date" : ""
                        }. Offers are targeted, so these may not be on your cards.`
                      : "Pasted without picking a card, so freshness is unknown."}
                  </Text>

                  <SectionCard style={styles.divideCard}>
                    {person.offers.groups.map((g, idx) => (
                      <View key={g.key} style={idx > 0 ? styles.rowDivider : undefined}>
                        <SharedOfferItem
                          firstName={person.firstName}
                          group={g}
                          today={data.today}
                        />
                      </View>
                    ))}
                  </SectionCard>
                </>
              )}
            </View>
          </>
        )}
      </ScrollView>

      <Modal
        visible={inviteOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setInviteOpen(false)}
      >
        <KeyboardAvoidingView
          style={[styles.sheetRoot, { paddingTop: Platform.OS === "android" ? insets.top : 0 }]}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ModalSheetHeader
            title="Invite a Friend"
            closeLabel="Done"
            onClose={() => setInviteOpen(false)}
          />
          <ScrollView
            contentContainerStyle={[
              styles.sheetContent,
              { paddingBottom: Math.max(insets.bottom + 24, 32) },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <SectionCard style={styles.inviteCard}>
              <Text style={styles.subtitle}>
                {emailConfigured
                  ? "We’ll allow their email immediately and send a personal sign-up link."
                  : "We’ll allow their email immediately — share or copy their link below."}
              </Text>

              <FieldInput
                label="Name (optional)"
                value={inviteName}
                onChangeText={(val) => {
                  setInviteName(val);
                  setInviteError(null);
                }}
                placeholder="Nick Pan"
                autoCapitalize="words"
              />

              <FieldInput
                label="Email"
                value={inviteEmail}
                onChangeText={(val) => {
                  setInviteEmail(val);
                  setInviteError(null);
                }}
                placeholder="nick@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                textContentType="emailAddress"
                autoComplete="email"
              />

              {inviteError ? <Text style={styles.errorText}>{inviteError}</Text> : null}

              <Button
                label={emailConfigured ? "Send invite" : "Create invite"}
                loading={busyKey === "invite.create"}
                onPress={() => void handleCreateInvite()}
              />
            </SectionCard>

            {pendingInvites.length > 0 ? (
              <SectionCard style={styles.inviteCard}>
                <Text style={styles.sectionLabel}>Pending invites ({pendingInvites.length})</Text>
                {pendingInvites.map((inv, idx) => (
                  <View key={inv.id} style={[styles.inviteRow, idx > 0 && styles.rowDivider]}>
                    <View style={styles.inviteRowTop}>
                      <View style={styles.flexShrink}>
                        <Text style={styles.inviteName}>{inv.name || inv.email}</Text>
                        {inv.name ? <Text style={styles.metaText}>{inv.email}</Text> : null}
                        <Text style={styles.footHint}>Invited by {inv.invitedByFirstName}</Text>
                      </View>
                      <Badge label="Pending" tone="amber" />
                    </View>
                    <View style={styles.inviteActions}>
                      <Button
                        label="Share"
                        size="sm"
                        icon="square.and.arrow.up"
                        variant="secondary"
                        onPress={() => void handleShareInvite(inv)}
                      />
                      <Button
                        label={copiedId === inv.id ? "Copied" : "Copy link"}
                        size="sm"
                        variant="secondary"
                        onPress={() => void handleCopyInvite(inv)}
                      />
                      {emailConfigured ? (
                        <Button
                          label="Resend"
                          size="sm"
                          variant="ghost"
                          loading={busyKey === `invite.resend:${inv.id}`}
                          onPress={() => {
                            void onRunRawAction(
                              { type: "invite.resend", id: inv.id },
                              `invite.resend:${inv.id}`,
                            ).catch(() => undefined);
                          }}
                        />
                      ) : null}
                      <Button
                        label="Revoke"
                        size="sm"
                        variant="ghost"
                        loading={busyKey === `invite.revoke:${inv.id}`}
                        onPress={() => handleRevokeInvite(inv)}
                      />
                    </View>
                  </View>
                ))}
              </SectionCard>
            ) : null}

            {joinedInvites.length > 0 ? (
              <CollapsibleSection
                title="Joined via invite"
                countLabel={String(joinedInvites.length)}
              >
                {joinedInvites.map((inv) => (
                  <View key={inv.id} style={styles.joinedRow}>
                    <View style={styles.flexShrink}>
                      <Text style={styles.breakdownName}>{inv.name || inv.email}</Text>
                      {inv.name ? <Text style={styles.metaText}>{inv.email}</Text> : null}
                    </View>
                    <Badge label="Joined" tone="green" />
                  </View>
                ))}
              </CollapsibleSection>
            ) : null}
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
    sheetRoot: {
      flex: 1,
      backgroundColor: COLORS.bg,
    },
    sheetContent: {
      paddingHorizontal: 16,
      paddingTop: 14,
      gap: 14,
    },
    pendingBannerRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 12,
    },
    pendingIconBox: {
      width: 30,
      height: 30,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    content: {
      paddingHorizontal: 16,
      paddingTop: 6,
      paddingBottom: 28,
      gap: 16,
    },
    headerRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 12,
    },
    headerBlock: {
      flex: 1,
      gap: 3,
    },
    inviteCard: {
      gap: 12,
    },
    inviteHeader: {
      gap: 4,
    },
    errorText: {
      fontSize: 13,
      color: COLORS.redInk,
      fontWeight: "500",
    },
    inviteListWrap: {
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
      paddingTop: 12,
      gap: 8,
    },
    inviteRow: {
      paddingTop: 10,
      gap: 8,
    },
    inviteRowTop: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 10,
    },
    inviteName: {
      fontSize: 14,
      fontWeight: "600",
      color: COLORS.ink,
    },
    inviteActions: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    joinedRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingVertical: 4,
    },
    title: {
      fontSize: 24,
      fontWeight: "700",
      color: COLORS.ink,
      letterSpacing: -0.3,
    },
    subtitle: {
      fontSize: 13,
      lineHeight: 18,
      color: COLORS.muted,
    },
    leaderboardCard: {
      gap: 12,
    },
    sectionLabel: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.muted,
    },
    leaderList: {
      gap: 12,
    },
    leaderRow: {
      gap: 6,
    },
    leaderPressArea: {
      gap: 6,
    },
    leaderTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    leaderNameRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flexWrap: "wrap",
      flex: 1,
    },
    leaderStreakBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: COLORS.amberBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: COLORS.amberBorder,
    },
    leaderStreakText: {
      fontSize: 11,
      fontWeight: "700",
      color: COLORS.amberInk,
    },
    leaderNudgeRow: {
      flexDirection: "row",
      justifyContent: "flex-end",
      marginTop: 2,
    },
    personMetaRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      flexWrap: "wrap",
    },
    nudgeBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      minHeight: 38,
      paddingHorizontal: 12,
      borderRadius: 999,
      backgroundColor: COLORS.primarySoft,
    },
    nudgeBtnDone: {
      backgroundColor: COLORS.greenBg,
    },
    nudgeBtnText: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.primary,
    },
    nudgeBtnTextDone: {
      color: COLORS.greenInk,
    },
    rankLabel: {
      width: 28,
      fontSize: 13,
      color: COLORS.muted,
    },
    leaderName: {
      fontSize: 14,
      fontWeight: "500",
      color: COLORS.ink,
    },
    leaderNameMe: {
      fontWeight: "700",
    },
    leaderStats: {
      fontSize: 13,
      color: COLORS.muted,
    },
    leaderAmount: {
      fontWeight: "600",
      color: COLORS.ink,
    },
    footHint: {
      fontSize: 12,
      color: COLORS.faint,
    },
    personPills: {
      flexDirection: "row",
      gap: 8,
      paddingVertical: 2,
    },
    personPill: {
      minHeight: 36,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
      backgroundColor: COLORS.card,
      justifyContent: "center",
    },
    personPillActive: {
      backgroundColor: COLORS.primary,
      borderColor: COLORS.primary,
    },
    personPillText: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.ink,
    },
    personPillTextActive: {
      color: COLORS.primaryInk,
    },
    sectionBlock: {
      gap: 8,
    },
    sectionHeading: {
      fontSize: 17,
      fontWeight: "700",
      color: COLORS.ink,
    },
    countText: {
      fontWeight: "400",
      color: COLORS.muted,
    },
    cardStack: {
      gap: 10,
    },
    personCard: {
      gap: 10,
    },
    cardHeaderPress: {
      gap: 8,
    },
    cardTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    cardIdentity: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      flex: 1,
    },
    flexShrink: {
      flex: 1,
    },
    cardTitle: {
      fontSize: 15,
      fontWeight: "700",
      color: COLORS.ink,
    },
    metaText: {
      fontSize: 12,
      color: COLORS.muted,
      marginTop: 1,
    },
    rightCluster: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    chevronText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.muted,
    },
    breakdownWrap: {
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
      paddingTop: 10,
      gap: 10,
    },
    breakdownCol: {
      gap: 4,
    },
    breakdownHeading: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.muted,
    },
    breakdownRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    breakdownName: {
      fontSize: 13,
      color: COLORS.ink,
      flex: 1,
    },
    breakdownVal: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.ink,
    },
    breakdownValMuted: {
      fontSize: 13,
      color: COLORS.muted,
    },
    freshnessText: {
      fontSize: 12,
      lineHeight: 17,
    },
    freshnessFresh: {
      color: COLORS.muted,
    },
    freshnessStale: {
      color: COLORS.redInk,
    },
    divideCard: {
      paddingVertical: 4,
    },
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
    },
    offerRow: {
      paddingVertical: 11,
      gap: 4,
    },
    offerTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: 6,
    },
    offerMerchant: {
      fontSize: 15,
      fontWeight: "600",
      color: COLORS.ink,
    },
    badgeWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 5,
    },
    offerDetails: {
      fontSize: 13,
      lineHeight: 18,
      color: COLORS.muted,
    },
    offerCardChips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 4,
    },
    offerCardChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
    },
    offerCardName: {
      fontSize: 12,
      color: COLORS.muted,
    },
    offerAskRow: {
      flexDirection: "row",
      marginTop: 6,
    },
  });
