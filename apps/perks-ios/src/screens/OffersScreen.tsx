import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { SwipeableOfferRow } from "../components/SwipeableOfferRow";
import type { SyncIssuer } from "../lib/amex-sync";
import { isCardForIssuer, IssuerSyncModal, SyncIssuerPickerModal } from "./AmexSyncModal";
import {
  AppIcon,
  Badge,
  Button,
  CardSwatch,
  CollapsibleSection,
  FieldInput,
  GlassSurface,
  LargeTitleHeader,
  ModalSheetHeader,
  NUM_STYLE,
  SectionCard,
  SegmentedBar,
  useTabBarClearance,
  useTheme,
  useThemedStyles,
  type ThemeColors,
} from "../components/ui";
import {
  compactCardLabel,
  dueLabel,
  formatCents,
  formatDate,
  OFFER_CATEGORIES,
  OFFER_CATEGORY_LABEL,
  sortOfferGroups,
} from "../lib/format";
import { tapHaptic } from "../lib/haptics";
import { detectCardFromOffersText } from "../lib/offer-card-detect";
import { SWIPE_UNDO_TIMEOUT_MS, type SwipeOfferAction } from "../lib/offer-swipe";
import type {
  MobileActionPayload,
  MobileBootstrap,
  MobileOfferGroup,
  MobilePersonOfferGroup,
  OfferCategory,
  OfferSortKey,
  OfferStatus,
} from "../types";

type OffersScope = "mine" | "group";

type GroupOfferRow = MobilePersonOfferGroup & {
  rowKey: string;
  personId: string;
  firstName: string;
  stale: boolean;
};

type OffersListItem =
  | { kind: "mine"; key: string; group: MobileOfferGroup }
  | { kind: "group"; key: string; entry: GroupOfferRow };

function buildShareMyOfferMessage(group: MobileOfferGroup, today: string): string {
  const cardNames = [...new Set(group.items.map((i) => i.cardName).filter(Boolean))];
  const cardPart = cardNames.length > 0 ? ` on my ${cardNames.slice(0, 2).join(" / ")}` : "";
  const expPart = group.expiresOn ? ` (exp ${formatDate(group.expiresOn, today)})` : "";
  const details = group.details ? `: ${group.details}` : "";
  return `Anyone want my ${group.merchant} card offer${details}${expPart}${cardPart}?`;
}

function buildAskFriendOfferMessage(entry: GroupOfferRow, today: string): string {
  const cardNames = entry.cards.map((c) => c.cardName).filter(Boolean);
  const cardPart = cardNames.length > 0 ? ` on your ${cardNames.slice(0, 2).join(" / ")}` : "";
  const expPart = entry.expiresOn ? `, exp ${formatDate(entry.expiresOn, today)}` : "";
  const details = entry.details
    ? ` (${entry.details}${expPart})`
    : expPart
      ? ` (${expPart.slice(2)})`
      : "";
  return `Hey ${entry.firstName}! Saw on Perks you have the ${entry.merchant} offer${details}${cardPart} — any chance I could use it?`;
}

const INITIAL_OFFERS_VISIBLE = 15;
const OFFERS_PAGE_INCREMENT = 20;

type UndoSnapshot = {
  key: number;
  label: string;
  items: { id: string; status: OfferStatus }[];
};

function snapshotOfferItems(group: MobileOfferGroup): { id: string; status: OfferStatus }[] {
  return group.items.map((i) => ({
    id: i.id,
    status: (i.status === "added" ? "added" : "available") as OfferStatus,
  }));
}

const OfferGroupCard = React.memo(function OfferGroupCard({
  group,
  today,
  busyKey,
  onAction,
  onSetGroupStatus,
}: {
  group: MobileOfferGroup;
  today: string;
  busyKey: string | null;
  onAction: (payload: MobileActionPayload, key: string) => Promise<void>;
  onSetGroupStatus: (
    group: MobileOfferGroup,
    status: SwipeOfferAction,
    optimistic: boolean,
  ) => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const due = dueLabel(group.daysLeft);
  const [cardsExpanded, setCardsExpanded] = useState(false);
  const hasMultipleCards = group.items.length >= 3;
  const addedCount = group.items.filter((i) => i.status === "added").length;

  const renderCardChips = () => (
    <View style={styles.offerCardChipRow}>
      {group.items.map((item) => {
        const added = item.status === "added";
        const key = `offer.status:${item.id}`;
        return (
          <Pressable
            key={item.id}
            disabled={busyKey === key}
            onPress={() => {
              tapHaptic();
              void onAction(
                {
                  type: "offers.setStatus",
                  id: item.id,
                  status: added ? "available" : "added",
                },
                key,
              );
            }}
            style={[styles.offerCardChip, added && styles.cardChipAdded]}
          >
            <CardSwatch style={item.cardStyle} />
            <AppIcon
              name={added ? "checkmark.circle.fill" : "plus.circle"}
              size={12}
              color={added ? colors.greenInk : colors.muted}
              weight="semibold"
              fallback={added ? "✓" : "+"}
            />
            <Text
              style={[styles.offerCardChipLabel, added && styles.cardChipLabelAdded]}
              numberOfLines={1}
            >
              {compactCardLabel(item.cardName)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View style={styles.offerBlock}>
      <View style={styles.offerHeader}>
        <View style={styles.flexShrink}>
          <Text style={styles.merchantName}>{group.merchant}</Text>
          <Text style={styles.offerDetails}>{group.details}</Text>
        </View>
        {group.maxCents ? (
          <Text style={[styles.offerValue, NUM_STYLE]}>{formatCents(group.maxCents)}</Text>
        ) : null}
      </View>

      <View style={styles.badgeWrap}>
        {group.category && group.category !== "other" ? (
          <Badge label={OFFER_CATEGORY_LABEL[group.category]} tone="neutral" />
        ) : null}
        {group.rateLabel ? (
          <Badge label={group.rateLabel} tone={group.weak ? "neutral" : "green"} />
        ) : null}
        {due ? (
          <Badge
            label={due}
            tone={group.daysLeft !== null && group.daysLeft <= 7 ? "red" : "amber"}
          />
        ) : null}
      </View>

      {hasMultipleCards ? (
        <View style={styles.compactCardsWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              cardsExpanded
                ? `Hide ${group.items.length} cards`
                : `Show ${group.items.length} cards with this offer`
            }
            onPress={() => {
              tapHaptic();
              setCardsExpanded((v) => !v);
            }}
            style={({ pressed }) => [
              styles.cardStackPill,
              addedCount > 0 && styles.cardChipAdded,
              pressed && styles.rowPressed,
            ]}
          >
            {!cardsExpanded ? (
              <View style={styles.swatchStack}>
                {group.items.slice(0, 4).map((item, idx) => (
                  <View
                    key={item.id}
                    style={[styles.swatchStackItem, idx > 0 && styles.swatchStackOverlap]}
                  >
                    <CardSwatch style={item.cardStyle} />
                  </View>
                ))}
              </View>
            ) : null}
            <Text
              style={[styles.cardStackLabel, addedCount > 0 && styles.cardChipLabelAdded]}
              numberOfLines={1}
            >
              {group.items.length} cards
              {addedCount > 0 ? ` · ${addedCount} added` : ""}
            </Text>
            <AppIcon
              name={cardsExpanded ? "chevron.up" : "chevron.down"}
              size={11}
              color={addedCount > 0 ? colors.greenInk : colors.muted}
              weight="semibold"
              fallback={cardsExpanded ? "▴" : "▾"}
            />
          </Pressable>
          {cardsExpanded ? renderCardChips() : null}
        </View>
      ) : (
        renderCardChips()
      )}

      <View style={styles.actionRow}>
        <Button
          label="Used"
          size="sm"
          variant="secondary"
          loading={busyKey === `group:used:${group.key}`}
          onPress={() => onSetGroupStatus(group, "used", false)}
        />
        <Button
          label="Skip"
          size="sm"
          variant="secondary"
          loading={busyKey === `group:skip:${group.key}`}
          onPress={() => onSetGroupStatus(group, "dismissed", false)}
        />
        <Button
          label="Share"
          size="sm"
          icon="square.and.arrow.up"
          variant="secondary"
          onPress={() => {
            tapHaptic();
            void Share.share({ message: buildShareMyOfferMessage(group, today) });
          }}
        />
        <Button
          label="Hide merchant"
          size="sm"
          variant="ghost"
          loading={busyKey === `hide:${group.key}`}
          onPress={() =>
            void onAction(
              { type: "offers.hideMerchant", merchant: group.merchant },
              `hide:${group.key}`,
            )
          }
        />
      </View>
    </View>
  );
});

const GroupOfferCard = React.memo(function GroupOfferCard({
  entry,
  today,
}: {
  entry: GroupOfferRow;
  today: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const due = dueLabel(entry.daysLeft);

  return (
    <View style={styles.offerBlock}>
      <View style={styles.offerHeader}>
        <View style={styles.flexShrink}>
          <Text style={styles.merchantName}>{entry.merchant}</Text>
          <Text style={styles.offerDetails}>
            {entry.details || "Added to card. Deal details not saved."}
          </Text>
        </View>
        {entry.maxCents ? (
          <Text style={[styles.offerValue, NUM_STYLE]}>{formatCents(entry.maxCents)}</Text>
        ) : null}
      </View>

      <View style={styles.badgeWrap}>
        <Badge label={entry.firstName} tone="neutral" />
        {entry.missingFromMine ? <Badge label="Not in yours" tone="green" /> : null}
        {entry.category && entry.category !== "other" ? (
          <Badge label={OFFER_CATEGORY_LABEL[entry.category]} tone="neutral" />
        ) : null}
        {entry.rateLabel ? (
          <Badge label={entry.rateLabel} tone={entry.weak ? "neutral" : "green"} />
        ) : null}
        {due ? (
          <Badge
            label={due}
            tone={entry.daysLeft !== null && entry.daysLeft <= 7 ? "red" : "amber"}
          />
        ) : null}
      </View>

      {entry.cards.length > 0 ? (
        <View style={styles.offerCardChipRow}>
          {entry.cards.map((card) => (
            <View key={card.id} style={styles.offerCardChip}>
              <CardSwatch style={card.cardStyle} />
              <Text style={styles.offerCardChipLabel} numberOfLines={1}>
                {compactCardLabel(card.cardName)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.actionRow}>
        <Button
          label={`Ask ${entry.firstName}`}
          size="sm"
          icon="square.and.arrow.up"
          variant="secondary"
          onPress={() => {
            tapHaptic();
            void Share.share({ message: buildAskFriendOfferMessage(entry, today) });
          }}
        />
      </View>
    </View>
  );
});

export const OffersScreen = React.memo(function OffersScreen({
  data,
  refreshing,
  busyKey,
  onRefresh,
  onAction,
}: {
  data: MobileBootstrap;
  refreshing: boolean;
  busyKey: string | null;
  onRefresh: () => void;
  onAction: (payload: MobileActionPayload, key: string) => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tabBarClearance = useTabBarClearance();
  const listRef = useRef<FlatList<OffersListItem>>(null);
  const activeSwipeCountRef = useRef(0);
  const actionQueueRef = useRef<Promise<void>>(Promise.resolve());
  const openCards = useMemo(() => data.cards.filter((c) => !c.closed), [data.cards]);
  const openAmexCards = useMemo(
    () => openCards.filter((c) => isCardForIssuer(c, "amex")),
    [openCards],
  );
  const openChaseCards = useMemo(
    () => openCards.filter((c) => isCardForIssuer(c, "chase")),
    [openCards],
  );
  const openCapOneCards = useMemo(
    () => openCards.filter((c) => isCardForIssuer(c, "capital-one")),
    [openCards],
  );
  const staleAmexChecks = useMemo(() => {
    const amexIds = new Set(openAmexCards.map((c) => c.id));
    return data.offers.cardChecks.filter((check) => amexIds.has(check.cardId) && check.stale);
  }, [data.offers.cardChecks, openAmexCards]);
  const staleChaseChecks = useMemo(() => {
    const chaseIds = new Set(openChaseCards.map((c) => c.id));
    return data.offers.cardChecks.filter((check) => chaseIds.has(check.cardId) && check.stale);
  }, [data.offers.cardChecks, openChaseCards]);
  const staleCapOneChecks = useMemo(() => {
    const capOneIds = new Set(openCapOneCards.map((c) => c.id));
    return data.offers.cardChecks.filter((check) => capOneIds.has(check.cardId) && check.stale);
  }, [data.offers.cardChecks, openCapOneCards]);
  const [showPaste, setShowPaste] = useState(false);
  const [showSyncPicker, setShowSyncPicker] = useState(false);
  const [showIssuerSync, setShowIssuerSync] = useState(false);
  const [syncIssuer, setSyncIssuer] = useState<SyncIssuer>("amex");
  const [syncCardId, setSyncCardId] = useState<string | undefined>(undefined);
  const pendingOpenPickerAfterPasteRef = useRef(false);

  const openIssuerSync = useCallback(
    (issuer: SyncIssuer, explicitCardId?: string) => {
      setSyncIssuer(issuer);
      if (explicitCardId !== undefined) {
        setSyncCardId(explicitCardId);
      } else if (issuer === "amex") {
        setSyncCardId(staleAmexChecks[0]?.cardId);
      } else if (issuer === "chase") {
        setSyncCardId(staleChaseChecks[0]?.cardId);
      } else {
        setSyncCardId(staleCapOneChecks[0]?.cardId);
      }
      setShowIssuerSync(true);
    },
    [staleAmexChecks, staleChaseChecks, staleCapOneChecks],
  );
  const [pasteCardId, setPasteCardId] = useState<string>(openCards[0]?.id ?? "");
  const [autoDetectedName, setAutoDetectedName] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [scope, setScope] = useState<OffersScope>("mine");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [onlyMissingFromMine, setOnlyMissingFromMine] = useState(false);
  const [sortBy, setSortBy] = useState<OfferSortKey>("return");
  const [selectedCategory, setSelectedCategory] = useState<OfferCategory | null>(null);
  const [visibleOfferLimit, setVisibleOfferLimit] = useState<number>(INITIAL_OFFERS_VISIBLE);
  const [undoState, setUndoState] = useState<UndoSnapshot | null>(null);
  const [restoringUndoKey, setRestoringUndoKey] = useState<number | null>(null);
  const [listScrollEnabled, setListScrollEnabled] = useState(true);
  const [pendingHiddenKeys, setPendingHiddenKeys] = useState<Set<string>>(() => new Set());

  const selectedPasteCard = useMemo(
    () => openCards.find((c) => c.id === pasteCardId) ?? null,
    [openCards, pasteCardId],
  );

  const isRestoringUndo =
    busyKey === "offers.restore" || (undoState !== null && restoringUndoKey === undoState.key);

  useEffect(() => {
    if (!undoState || isRestoringUndo) return;
    const timer = setTimeout(() => setUndoState(null), SWIPE_UNDO_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [undoState, isRestoringUndo]);

  const enqueueAction = useCallback((task: () => Promise<void>) => {
    const next = actionQueueRef.current.then(task, task);
    actionQueueRef.current = next.catch(() => undefined);
    return next;
  }, []);

  const handleSwipeActiveChange = useCallback((active: boolean) => {
    if (active) {
      activeSwipeCountRef.current += 1;
      setListScrollEnabled(false);
    } else {
      activeSwipeCountRef.current = Math.max(0, activeSwipeCountRef.current - 1);
      if (activeSwipeCountRef.current === 0) {
        setListScrollEnabled(true);
      }
    }
  }, []);

  const handleSetGroupStatus = useCallback(
    (group: MobileOfferGroup, status: SwipeOfferAction, optimistic: boolean) => {
      const snap = snapshotOfferItems(group);
      const ids = group.items.map((i) => i.id);
      const label =
        status === "used" ? `Marked ${group.merchant} used` : `Skipped ${group.merchant}`;
      const actionKey = `group:${status === "used" ? "used" : "skip"}:${group.key}`;

      if (optimistic) {
        setPendingHiddenKeys((prev) => {
          const next = new Set(prev);
          next.add(group.key);
          return next;
        });
        setUndoState({ key: Date.now(), label, items: snap });
      }

      void enqueueAction(async () => {
        try {
          await onAction({ type: "offers.setGroupStatus", ids, status }, actionKey);
          if (!optimistic) {
            setUndoState({ key: Date.now(), label, items: snap });
          }
        } finally {
          if (optimistic) {
            setPendingHiddenKeys((prev) => {
              if (!prev.has(group.key)) return prev;
              const next = new Set(prev);
              next.delete(group.key);
              return next;
            });
          }
        }
      });
    },
    [enqueueAction, onAction],
  );

  const handleUndoRestore = useCallback(
    (snapshot: UndoSnapshot) => {
      tapHaptic();
      setRestoringUndoKey(snapshot.key);
      void enqueueAction(async () => {
        try {
          await onAction({ type: "offers.restore", items: snapshot.items }, "offers.restore");
          setUndoState((current) => (current?.key === snapshot.key ? null : current));
        } finally {
          setRestoringUndoKey((current) => (current === snapshot.key ? null : current));
        }
      });
    },
    [enqueueAction, onAction],
  );

  const visibleStrong = useMemo(
    () =>
      pendingHiddenKeys.size === 0
        ? data.offers.strong
        : data.offers.strong.filter((g) => !pendingHiddenKeys.has(g.key)),
    [data.offers.strong, pendingHiddenKeys],
  );

  const visibleWeak = useMemo(
    () =>
      pendingHiddenKeys.size === 0
        ? data.offers.weak
        : data.offers.weak.filter((g) => !pendingHiddenKeys.has(g.key)),
    [data.offers.weak, pendingHiddenKeys],
  );

  const visibleStrongValueCents = useMemo(() => {
    if (pendingHiddenKeys.size === 0) return data.offers.strongValueCents;
    return visibleStrong.reduce((sum, g) => sum + (g.maxCents ?? 0), 0);
  }, [data.offers.strongValueCents, pendingHiddenKeys.size, visibleStrong]);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const groupPeopleWithOffers = useMemo(
    () => data.people.others.filter((p) => (p.offers?.groups.length ?? 0) > 0),
    [data.people.others],
  );
  const hasGroupMembers = data.people.others.length > 0;
  const allGroupOfferRows = useMemo<GroupOfferRow[]>(() => {
    const out: GroupOfferRow[] = [];
    for (const p of groupPeopleWithOffers) {
      for (const g of p.offers?.groups ?? []) {
        out.push({
          ...g,
          rowKey: `${p.id}:${g.key}`,
          personId: p.id,
          firstName: p.firstName,
          stale: Boolean(p.offers?.stale),
        });
      }
    }
    return out;
  }, [groupPeopleWithOffers]);

  const filteredGroupBase = useMemo(() => {
    return allGroupOfferRows.filter((entry) => {
      if (selectedPersonId && entry.personId !== selectedPersonId) return false;
      if (onlyMissingFromMine && !entry.missingFromMine) return false;
      if (normalizedSearch) {
        const hay = [
          entry.merchant,
          entry.details,
          entry.firstName,
          ...entry.cards.map((c) => c.cardName),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(normalizedSearch)) return false;
      }
      return true;
    });
  }, [allGroupOfferRows, selectedPersonId, onlyMissingFromMine, normalizedSearch]);

  const searchedStrong = useMemo(() => {
    if (!normalizedSearch) return visibleStrong;
    return visibleStrong.filter((g) => {
      const hay = [g.merchant, g.details, ...g.items.map((i) => i.cardName)]
        .join(" ")
        .toLowerCase();
      return hay.includes(normalizedSearch);
    });
  }, [visibleStrong, normalizedSearch]);

  const searchedWeak = useMemo(() => {
    if (!normalizedSearch) return visibleWeak;
    return visibleWeak.filter((g) => {
      const hay = [g.merchant, g.details, ...g.items.map((i) => i.cardName)]
        .join(" ")
        .toLowerCase();
      return hay.includes(normalizedSearch);
    });
  }, [visibleWeak, normalizedSearch]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<OfferCategory, number>();
    if (scope === "group") {
      for (const g of filteredGroupBase) {
        counts.set(g.category, (counts.get(g.category) ?? 0) + 1);
      }
      return counts;
    }
    for (const g of searchedStrong) {
      counts.set(g.category, (counts.get(g.category) ?? 0) + 1);
    }
    for (const g of searchedWeak) {
      counts.set(g.category, (counts.get(g.category) ?? 0) + 1);
    }
    return counts;
  }, [scope, filteredGroupBase, searchedStrong, searchedWeak]);

  const visibleCategories = useMemo(
    () => OFFER_CATEGORIES.filter((c) => (categoryCounts.get(c.id) ?? 0) > 0),
    [categoryCounts],
  );
  const totalOfferCount =
    scope === "group" ? filteredGroupBase.length : searchedStrong.length + searchedWeak.length;

  const sortedStrong = useMemo(() => {
    const list = selectedCategory
      ? searchedStrong.filter((g) => g.category === selectedCategory)
      : searchedStrong;
    return sortOfferGroups(list, sortBy);
  }, [searchedStrong, selectedCategory, sortBy]);
  const sortedWeak = useMemo(() => {
    const list = selectedCategory
      ? searchedWeak.filter((g) => g.category === selectedCategory)
      : searchedWeak;
    return sortOfferGroups(list, sortBy);
  }, [searchedWeak, selectedCategory, sortBy]);
  const sortedGroupOffers = useMemo(() => {
    const list = selectedCategory
      ? filteredGroupBase.filter((g) => g.category === selectedCategory)
      : filteredGroupBase;
    return sortOfferGroups(list, sortBy);
  }, [filteredGroupBase, selectedCategory, sortBy]);

  const scopeOptions = useMemo<{ key: OffersScope; label: string }[]>(
    () => [
      { key: "mine", label: `Mine (${visibleStrong.length + visibleWeak.length})` },
      { key: "group", label: `Group (${allGroupOfferRows.length})` },
    ],
    [visibleStrong.length, visibleWeak.length, allGroupOfferRows.length],
  );

  function handlePasteTextChange(nextText: string) {
    setPasteText(nextText);
    const detectedId = detectCardFromOffersText(nextText, openCards);
    if (detectedId) {
      setPasteCardId(detectedId);
      setAutoDetectedName(openCards.find((c) => c.id === detectedId)?.name ?? null);
    } else {
      setAutoDetectedName(null);
    }
  }

  async function handleClipboardPaste() {
    const text = await Clipboard.getStringAsync();
    if (text.trim()) {
      handlePasteTextChange(text);
    }
  }

  useEffect(() => {
    setVisibleOfferLimit(INITIAL_OFFERS_VISIBLE);
  }, [scope, sortBy, selectedCategory, normalizedSearch, selectedPersonId, onlyMissingFromMine]);

  const activeTotalCount = scope === "group" ? sortedGroupOffers.length : sortedStrong.length;
  const listItems = useMemo<OffersListItem[]>(() => {
    if (scope === "group") {
      return sortedGroupOffers
        .slice(0, visibleOfferLimit)
        .map((entry) => ({ kind: "group", key: entry.rowKey, entry }));
    }
    return sortedStrong
      .slice(0, visibleOfferLimit)
      .map((group) => ({ kind: "mine", key: group.key, group }));
  }, [scope, sortedGroupOffers, sortedStrong, visibleOfferLimit]);

  const remainingStrongCount = Math.max(0, activeTotalCount - listItems.length);
  const canCollapseOffers = remainingStrongCount === 0 && activeTotalCount > INITIAL_OFFERS_VISIBLE;

  const hasFooter = true;

  const keyExtractor = useCallback((item: OffersListItem) => item.key, []);
  const strongLength = listItems.length;
  const renderOfferItem = useCallback(
    ({ item, index }: { item: OffersListItem; index: number }) => {
      const isFirst = index === 0;
      const isLast = index === strongLength - 1;
      return (
        <View
          style={[
            styles.offerListCell,
            isFirst && styles.offerListCellFirst,
            !isFirst && styles.rowDivider,
            isLast && styles.offerListCellLast,
          ]}
        >
          {item.kind === "group" ? (
            <View
              style={[
                styles.offerCellContent,
                isFirst && styles.offerCellContentFirst,
                isLast && styles.offerCellContentLast,
              ]}
            >
              <GroupOfferCard entry={item.entry} today={data.today} />
            </View>
          ) : (
            <SwipeableOfferRow
              itemKey={item.group.key}
              contentStyle={[
                styles.offerCellContent,
                isFirst && styles.offerCellContentFirst,
                isLast && styles.offerCellContentLast,
              ]}
              onSwipeCommit={(action) => handleSetGroupStatus(item.group, action, true)}
              onSwipeActiveChange={handleSwipeActiveChange}
            >
              <OfferGroupCard
                group={item.group}
                today={data.today}
                busyKey={busyKey}
                onAction={onAction}
                onSetGroupStatus={handleSetGroupStatus}
              />
            </SwipeableOfferRow>
          )}
        </View>
      );
    },
    [
      busyKey,
      data.today,
      handleSetGroupStatus,
      handleSwipeActiveChange,
      onAction,
      strongLength,
      styles,
    ],
  );

  return (
    <View style={styles.screen}>
      <FlatList
        ref={listRef}
        data={listItems}
        keyExtractor={keyExtractor}
        scrollEnabled={listScrollEnabled}
        removeClippedSubviews={Platform.OS === "android"}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        updateCellsBatchingPeriod={40}
        windowSize={5}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: tabBarClearance + (undoState ? 76 : 18) },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.sectionStack}>
            <LargeTitleHeader
              title="Offers"
              eyebrow={`${visibleStrong.length} worth a look · ${formatCents(visibleStrongValueCents)}`}
              right={
                <Button
                  label="Sync"
                  size="sm"
                  icon="arrow.triangle.2.circlepath"
                  onPress={() => {
                    tapHaptic();
                    setShowSyncPicker(true);
                  }}
                />
              }
            />

            {data.offers.cardChecks.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.cardSyncStrip}
              >
                {data.offers.cardChecks.map((check) => {
                  const matchedCard = openCards.find((c) => c.id === check.cardId);
                  const isAmex = matchedCard !== undefined && isCardForIssuer(matchedCard, "amex");
                  const isChase =
                    matchedCard !== undefined && isCardForIssuer(matchedCard, "chase");
                  const isCapOne =
                    matchedCard !== undefined && isCardForIssuer(matchedCard, "capital-one");
                  const canAutoSync = isAmex || isChase || isCapOne;
                  const statusLabel = check.checkedOn
                    ? check.checkedOn === data.today
                      ? "Today"
                      : formatDate(check.checkedOn, data.today)
                    : canAutoSync
                      ? "Sync"
                      : "Not synced";
                  return (
                    <Pressable
                      key={check.cardId}
                      accessibilityRole="button"
                      accessibilityLabel={`${canAutoSync ? "Sync" : "Update"} offers for ${check.cardName}`}
                      onPress={() => {
                        tapHaptic();
                        if (isAmex) {
                          setSyncIssuer("amex");
                          setSyncCardId(check.cardId);
                          setShowIssuerSync(true);
                        } else if (isChase) {
                          setSyncIssuer("chase");
                          setSyncCardId(check.cardId);
                          setShowIssuerSync(true);
                        } else if (isCapOne) {
                          setSyncIssuer("capital-one");
                          setSyncCardId(check.cardId);
                          setShowIssuerSync(true);
                        } else {
                          setPasteCardId(check.cardId);
                          setShowPaste(true);
                        }
                      }}
                      style={({ pressed }) => [
                        styles.cardSyncPill,
                        check.stale ? styles.cardSyncPillStale : styles.cardSyncPillFresh,
                        pressed && styles.rowPressed,
                      ]}
                    >
                      <CardSwatch style={check.cardStyle} />
                      <Text style={styles.cardSyncName} numberOfLines={1}>
                        {compactCardLabel(check.cardName)}
                      </Text>
                      <View style={styles.cardSyncStatusRow}>
                        {!check.stale ? (
                          <AppIcon
                            name="checkmark.circle.fill"
                            size={12}
                            color={colors.greenInk}
                            weight="semibold"
                            fallback="✓"
                          />
                        ) : null}
                        <Text
                          style={[
                            styles.cardSyncStatus,
                            check.stale ? styles.cardSyncStatusStale : styles.cardSyncStatusFresh,
                          ]}
                        >
                          {statusLabel}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {hasGroupMembers ? (
              <SegmentedBar<OffersScope>
                options={scopeOptions}
                value={scope}
                onChange={(next) => {
                  setScope(next);
                  setSelectedCategory(null);
                }}
              />
            ) : null}

            <View style={styles.searchBar}>
              <AppIcon
                name="magnifyingglass"
                size={15}
                color={colors.muted}
                weight="semibold"
                fallback="🔍"
              />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder={
                  scope === "group"
                    ? "Search merchant, card, or friend…"
                    : "Search merchant or card…"
                }
                placeholderTextColor={colors.faint}
                returnKeyType="search"
                clearButtonMode="never"
                style={styles.searchInput}
              />
              {searchQuery.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => {
                    tapHaptic();
                    setSearchQuery("");
                  }}
                  style={styles.searchClearBtn}
                >
                  <AppIcon name="xmark.circle.fill" size={16} color={colors.muted} fallback="✕" />
                </Pressable>
              ) : null}
            </View>

            {scope === "group" && groupPeopleWithOffers.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.categoryScroll}
              >
                <Pressable
                  onPress={() => {
                    tapHaptic();
                    setOnlyMissingFromMine((v) => !v);
                  }}
                  style={[styles.categoryPill, onlyMissingFromMine && styles.categoryPillActive]}
                >
                  <Text
                    style={[
                      styles.categoryPillText,
                      onlyMissingFromMine && styles.categoryPillTextActive,
                    ]}
                  >
                    Not in mine
                  </Text>
                </Pressable>
                {groupPeopleWithOffers.length > 1 ? (
                  <>
                    <Pressable
                      onPress={() => {
                        tapHaptic();
                        setSelectedPersonId(null);
                      }}
                      style={[styles.categoryPill, !selectedPersonId && styles.categoryPillActive]}
                    >
                      <Text
                        style={[
                          styles.categoryPillText,
                          !selectedPersonId && styles.categoryPillTextActive,
                        ]}
                      >
                        Everyone
                      </Text>
                    </Pressable>
                    {groupPeopleWithOffers.map((p) => {
                      const active = selectedPersonId === p.id;
                      return (
                        <Pressable
                          key={p.id}
                          onPress={() => {
                            tapHaptic();
                            setSelectedPersonId(active ? null : p.id);
                          }}
                          style={[styles.categoryPill, active && styles.categoryPillActive]}
                        >
                          <Text
                            style={[
                              styles.categoryPillText,
                              active && styles.categoryPillTextActive,
                            ]}
                          >
                            {p.firstName} ({p.offers?.groups.length ?? 0})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </>
                ) : null}
              </ScrollView>
            ) : null}

            <View style={styles.sortRow}>
              {(
                [
                  { key: "return", label: "Best return" },
                  { key: "value", label: "Biggest reward" },
                  { key: "expiry", label: "Expiring soonest" },
                  { key: "category", label: "Category" },
                ] as { key: OfferSortKey; label: string }[]
              ).map((pill) => {
                const active = sortBy === pill.key;
                return (
                  <Pressable
                    key={pill.key}
                    onPress={() => {
                      tapHaptic();
                      setSortBy(pill.key);
                    }}
                    style={[styles.sortPill, active && styles.sortPillActive]}
                  >
                    <Text style={[styles.sortPillText, active && styles.sortPillTextActive]}>
                      {pill.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {visibleCategories.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.categoryScroll}
              >
                <Pressable
                  onPress={() => {
                    tapHaptic();
                    setSelectedCategory(null);
                  }}
                  style={[styles.categoryPill, !selectedCategory && styles.categoryPillActive]}
                >
                  <Text
                    style={[
                      styles.categoryPillText,
                      !selectedCategory && styles.categoryPillTextActive,
                    ]}
                  >
                    All ({totalOfferCount})
                  </Text>
                </Pressable>
                {visibleCategories.map((cat) => {
                  const active = selectedCategory === cat.id;
                  const count = categoryCounts.get(cat.id) ?? 0;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => {
                        tapHaptic();
                        setSelectedCategory(active ? null : cat.id);
                      }}
                      style={[styles.categoryPill, active && styles.categoryPillActive]}
                    >
                      <Text
                        style={[styles.categoryPillText, active && styles.categoryPillTextActive]}
                      >
                        {cat.label} ({count})
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {scope === "mine" && (sortedStrong.length > 0 || sortedWeak.length > 0) ? (
              <Text style={styles.swipeHint}>Swipe left to skip · right to mark used</Text>
            ) : null}

            {scope === "group" && sortedGroupOffers.length === 0 ? (
              <SectionCard style={styles.emptyOffersCard}>
                <Text style={styles.emptyOffersTitle}>
                  {allGroupOfferRows.length === 0
                    ? "No shared offers from friends yet"
                    : "No matching group offers"}
                </Text>
                <Text style={styles.noteText}>
                  {allGroupOfferRows.length === 0
                    ? "When friends in your Perks group sync their Amex, Chase, or Capital One cards, their active offers show up here automatically."
                    : "Try clearing your search or filter to see more offers from your group."}
                </Text>
              </SectionCard>
            ) : null}

            {scope === "mine" && sortedStrong.length === 0 ? (
              <SectionCard style={styles.emptyOffersCard}>
                <Text style={styles.emptyOffersTitle}>
                  {normalizedSearch
                    ? `No offers matching "${searchQuery.trim()}"`
                    : selectedCategory
                      ? `No strong ${OFFER_CATEGORY_LABEL[selectedCategory].toLowerCase()} offers right now`
                      : "Sync your card offers"}
                </Text>
                <Text style={styles.noteText}>
                  {normalizedSearch
                    ? hasGroupMembers
                      ? "Try switching to Group above to see if a friend has this offer."
                      : "Try another merchant or card name."
                    : selectedCategory
                      ? "Try switching categories or syncing your cards for new deals."
                      : "Sign in directly on Amex, Chase, or Capital One inside Perks to import offers and points balances automatically."}
                </Text>
                {!selectedCategory && !normalizedSearch ? (
                  <View style={styles.emptyOffersActions}>
                    <Button
                      label="Sync offers"
                      icon="arrow.triangle.2.circlepath"
                      onPress={() => {
                        tapHaptic();
                        setShowSyncPicker(true);
                      }}
                    />
                    <Button
                      label="Paste manually (fallback)"
                      size="sm"
                      variant="ghost"
                      onPress={() => setShowPaste(true)}
                    />
                  </View>
                ) : null}
              </SectionCard>
            ) : null}
          </View>
        }
        renderItem={renderOfferItem}
        ListFooterComponent={
          hasFooter ? (
            <View style={styles.footerStack}>
              {remainingStrongCount > 0 ? (
                <View style={styles.showMoreRow}>
                  <Button
                    label={`Show more (${remainingStrongCount} left)`}
                    variant="secondary"
                    icon="chevron.down"
                    onPress={() => {
                      tapHaptic();
                      setVisibleOfferLimit((n) => n + OFFERS_PAGE_INCREMENT);
                    }}
                  />
                  {remainingStrongCount > OFFERS_PAGE_INCREMENT ? (
                    <Button
                      label="Show all"
                      variant="ghost"
                      onPress={() => {
                        tapHaptic();
                        setVisibleOfferLimit(activeTotalCount);
                      }}
                    />
                  ) : null}
                </View>
              ) : canCollapseOffers ? (
                <View style={styles.showMoreRow}>
                  <Button
                    label="Show fewer offers"
                    variant="ghost"
                    icon="chevron.up"
                    onPress={() => {
                      tapHaptic();
                      setVisibleOfferLimit(INITIAL_OFFERS_VISIBLE);
                      listRef.current?.scrollToOffset({ offset: 0, animated: true });
                    }}
                  />
                </View>
              ) : null}

              {scope === "mine" && sortedWeak.length > 0 ? (
                <CollapsibleSection
                  title={`Under ${Math.round(data.offers.weakRateThreshold * 100)}% back`}
                  countLabel={`${sortedWeak.length}`}
                >
                  {() =>
                    sortedWeak.map((g, idx) => (
                      <View key={g.key} style={[styles.weakOfferRow, idx > 0 && styles.rowDivider]}>
                        <SwipeableOfferRow
                          itemKey={g.key}
                          contentStyle={styles.offerCellContent}
                          onSwipeCommit={(action) => handleSetGroupStatus(g, action, true)}
                          onSwipeActiveChange={handleSwipeActiveChange}
                        >
                          <OfferGroupCard
                            group={g}
                            today={data.today}
                            busyKey={busyKey}
                            onAction={onAction}
                            onSetGroupStatus={handleSetGroupStatus}
                          />
                        </SwipeableOfferRow>
                      </View>
                    ))
                  }
                </CollapsibleSection>
              ) : null}

              {data.offers.hiddenMerchants.length > 0 ? (
                <CollapsibleSection
                  title="Hidden merchants"
                  countLabel={`${data.offers.hiddenMerchants.length}`}
                >
                  {() =>
                    data.offers.hiddenMerchants.map((h, idx) => (
                      <View
                        key={h.merchantKey}
                        style={[styles.simpleRow, idx > 0 && styles.rowDivider]}
                      >
                        <Text style={styles.simpleTitle}>{h.label}</Text>
                        <Button
                          label="Show again"
                          size="sm"
                          variant="secondary"
                          loading={busyKey === `unhide:${h.merchantKey}`}
                          onPress={() =>
                            void onAction(
                              { type: "offers.unhideMerchant", merchantKey: h.merchantKey },
                              `unhide:${h.merchantKey}`,
                            )
                          }
                        />
                      </View>
                    ))
                  }
                </CollapsibleSection>
              ) : null}

              {data.offers.past.length > 0 ? (
                <CollapsibleSection
                  title="Used & skipped"
                  countLabel={`${data.offers.past.length}`}
                >
                  {() =>
                    data.offers.past.slice(0, 40).map((p, idx) => (
                      <View key={p.id} style={[styles.simpleRow, idx > 0 && styles.rowDivider]}>
                        <View style={styles.flexShrink}>
                          <Text style={styles.simpleTitle}>{p.merchant}</Text>
                          <Text style={styles.noteText} numberOfLines={1}>
                            {p.status === "used" ? "Used" : "Skipped"} · {p.details}
                          </Text>
                        </View>
                        <Button
                          label="Delete"
                          size="sm"
                          variant="ghost"
                          loading={busyKey === `offer.del:${p.id}`}
                          onPress={() =>
                            void onAction({ type: "offers.delete", id: p.id }, `offer.del:${p.id}`)
                          }
                        />
                      </View>
                    ))
                  }
                </CollapsibleSection>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Manual paste fallback for Chase or other offers"
                onPress={() => {
                  tapHaptic();
                  setShowPaste(true);
                }}
                style={({ pressed }) => [styles.manualFallbackRow, pressed && styles.rowPressed]}
              >
                <View style={styles.flexShrink}>
                  <Text style={styles.manualFallbackTitle}>Manual paste (fallback)</Text>
                  <Text style={styles.manualFallbackSub}>
                    Last resort if in-app Amex / Chase / Capital One sync isn&rsquo;t available
                  </Text>
                </View>
                <Text style={styles.rowChevron}>›</Text>
              </Pressable>
            </View>
          ) : undefined
        }
      />

      {undoState ? (
        <View
          style={[styles.undoToastWrap, { bottom: tabBarClearance + 10 }]}
          pointerEvents="box-none"
        >
          <View style={styles.undoToastShadow}>
            <GlassSurface style={styles.undoToast} interactive>
              <Text style={styles.undoToastText} numberOfLines={1}>
                {undoState.label}
              </Text>
              <View style={styles.rowGap}>
                <Pressable
                  accessibilityRole="button"
                  disabled={isRestoringUndo}
                  onPress={() => handleUndoRestore(undoState)}
                  style={({ pressed }) => [styles.undoActionBtn, pressed && styles.rowPressed]}
                >
                  <AppIcon
                    name="arrow.uturn.backward"
                    size={13}
                    color={colors.primary}
                    weight="bold"
                    fallback="↺"
                  />
                  <Text style={styles.undoActionText}>{isRestoringUndo ? "Undoing…" : "Undo"}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss undo notification"
                  onPress={() => setUndoState(null)}
                  style={({ pressed }) => [styles.undoCloseBtn, pressed && styles.rowPressed]}
                >
                  <AppIcon name="xmark" size={12} color={colors.muted} weight="bold" fallback="✕" />
                </Pressable>
              </View>
            </GlassSurface>
          </View>
        </View>
      ) : null}

      <Modal
        visible={showPaste}
        animationType="slide"
        presentationStyle="pageSheet"
        onDismiss={() => {
          if (pendingOpenPickerAfterPasteRef.current) {
            pendingOpenPickerAfterPasteRef.current = false;
            setShowSyncPicker(true);
          }
        }}
        onRequestClose={() => setShowPaste(false)}
      >
        <KeyboardAvoidingView
          style={[styles.sheetRoot, { paddingTop: Platform.OS === "android" ? insets.top : 0 }]}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ModalSheetHeader
            title="Manual Paste"
            closeLabel="Cancel"
            onClose={() => setShowPaste(false)}
          />
          <ScrollView
            contentContainerStyle={[
              styles.sheetContent,
              { paddingBottom: Math.max(insets.bottom + 24, 32) },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <SectionCard style={styles.pasteSyncCallout}>
              <View style={styles.flexShrink}>
                <Text style={styles.syncHeroTitle}>Importing Amex, Chase, or Capital One?</Text>
                <Text style={styles.syncHeroSubtitle}>
                  Use in-app Sync instead — grabs offers &amp; points automatically.
                </Text>
              </View>
              <Button
                label="Sync"
                size="sm"
                icon="arrow.triangle.2.circlepath"
                onPress={() => {
                  tapHaptic();
                  if (Platform.OS === "ios") {
                    pendingOpenPickerAfterPasteRef.current = true;
                    setShowPaste(false);
                  } else {
                    setShowPaste(false);
                    setTimeout(() => setShowSyncPicker(true), 80);
                  }
                }}
              />
            </SectionCard>

            <SectionCard style={styles.pastePanel}>
              <Text style={styles.smallLabel}>Card</Text>
              <View style={styles.cardChipRow}>
                <Pressable
                  onPress={() => {
                    setPasteCardId("");
                    setAutoDetectedName(null);
                  }}
                  style={[styles.cardChip, pasteCardId === "" && styles.cardChipSelected]}
                >
                  <Text style={styles.cardChipLabel}>Any card</Text>
                </Pressable>
                {openCards.map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => {
                      setPasteCardId(c.id);
                      setAutoDetectedName(null);
                    }}
                    style={[styles.cardChip, pasteCardId === c.id && styles.cardChipSelected]}
                  >
                    <CardSwatch style={c.style} />
                    <Text style={styles.cardChipLabel} numberOfLines={1}>
                      {c.name}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {autoDetectedName ? (
                <Text style={styles.autoDetectedText}>
                  Auto-selected {autoDetectedName} from pasted text.
                </Text>
              ) : null}

              <View style={styles.rowGap}>
                <Button
                  label="Paste from clipboard"
                  size="sm"
                  icon="doc.on.clipboard"
                  variant="secondary"
                  onPress={() => void handleClipboardPaste()}
                />
              </View>

              <FieldInput
                label="Amex / Chase / Capital One offers text"
                value={pasteText}
                onChangeText={handlePasteTextChange}
                multiline
                placeholder={"JetBlue\nSpend $250 or more, earn $50 back\nExpires 12/15/2026"}
              />

              <Button
                label={
                  selectedPasteCard ? `Save offers to ${selectedPasteCard.name}` : "Save offers"
                }
                loading={busyKey === "offers.paste"}
                disabled={!pasteText.trim()}
                onPress={() =>
                  void onAction(
                    {
                      type: "offers.paste",
                      cardId: pasteCardId || undefined,
                      text: pasteText,
                    },
                    "offers.paste",
                  ).then(() => {
                    setPasteText("");
                    setAutoDetectedName(null);
                    setShowPaste(false);
                  })
                }
              />

              {selectedPasteCard ? (
                <Button
                  label={`Mark ${selectedPasteCard.name} checked`}
                  variant="secondary"
                  loading={busyKey === "offers.markChecked"}
                  onPress={() =>
                    void onAction(
                      {
                        type: "offers.markChecked",
                        cardId: selectedPasteCard.id,
                      },
                      "offers.markChecked",
                    ).then(() => {
                      setPasteText("");
                      setAutoDetectedName(null);
                      setShowPaste(false);
                    })
                  }
                />
              ) : null}
            </SectionCard>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <SyncIssuerPickerModal
        visible={showSyncPicker}
        mode="offers"
        cards={data.cards}
        cardChecks={data.offers.cardChecks}
        onSelect={(issuer) => openIssuerSync(issuer)}
        onClose={() => setShowSyncPicker(false)}
      />

      <IssuerSyncModal
        visible={showIssuerSync}
        issuer={syncIssuer}
        mode="offers"
        today={data.today}
        cards={data.cards}
        initialCardId={syncCardId}
        busyKey={busyKey}
        onClose={() => setShowIssuerSync(false)}
        onAction={onAction}
      />
    </View>
  );
});

const makeStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      position: "relative",
    },
    content: {
      paddingHorizontal: 16,
      paddingTop: 14,
      paddingBottom: 28,
    },
    sectionStack: {
      gap: 14,
    },
    footerStack: {
      marginTop: 14,
      gap: 14,
    },
    showMoreRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      flexWrap: "wrap",
    },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    emptyOffersCard: {
      gap: 10,
    },
    emptyOffersTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: COLORS.ink,
    },
    emptyOffersActions: {
      gap: 8,
      marginTop: 4,
    },
    cardSyncStrip: {
      gap: 8,
      paddingRight: 4,
    },
    cardSyncPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      minHeight: 40,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      maxWidth: 240,
    },
    cardSyncPillStale: {
      borderColor: COLORS.amberBorder,
      backgroundColor: COLORS.amberBg,
    },
    cardSyncPillFresh: {
      borderColor: COLORS.border,
      backgroundColor: COLORS.card,
    },
    cardSyncName: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.ink,
      flexShrink: 1,
    },
    cardSyncStatusRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
    },
    cardSyncStatus: {
      fontSize: 12,
      fontWeight: "600",
    },
    cardSyncStatusStale: {
      color: COLORS.amberInk,
    },
    cardSyncStatusFresh: {
      color: COLORS.greenInk,
    },
    syncHeroTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.ink,
    },
    syncHeroSubtitle: {
      fontSize: 12,
      color: COLORS.muted,
      marginTop: 1,
    },
    manualFallbackRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 14,
      backgroundColor: COLORS.subtle,
    },
    manualFallbackTitle: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.muted,
    },
    manualFallbackSub: {
      fontSize: 12,
      color: COLORS.faint,
      marginTop: 2,
    },
    pasteSyncCallout: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    flexShrink: {
      flex: 1,
    },
    title: {
      fontSize: 26,
      fontWeight: "700",
      color: COLORS.ink,
      letterSpacing: -0.5,
    },
    subtitle: {
      fontSize: 13,
      color: COLORS.muted,
      marginTop: 2,
    },
    swipeHint: {
      fontSize: 12,
      color: COLORS.muted,
    },
    undoToastWrap: {
      position: "absolute",
      left: 16,
      right: 16,
      bottom: 92,
      zIndex: 25,
    },
    undoToastShadow: {
      borderRadius: 18,
      shadowColor: COLORS.shadow,
      shadowOpacity: COLORS.isDark ? 0.42 : 0.16,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
      elevation: 8,
    },
    undoToast: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      borderRadius: 18,
      overflow: "hidden",
      paddingLeft: 16,
      paddingRight: 8,
      paddingVertical: 8,
    },
    undoToastText: {
      fontSize: 13.5,
      fontWeight: "600",
      color: COLORS.ink,
      flex: 1,
    },
    undoActionBtn: {
      minHeight: 36,
      paddingHorizontal: 12,
      borderRadius: 999,
      backgroundColor: COLORS.primarySoft,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
    },
    undoActionText: {
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.primary,
    },
    undoCloseBtn: {
      minWidth: 34,
      minHeight: 34,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 999,
    },
    rowGap: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    pastePanel: {
      gap: 10,
    },
    smallLabel: {
      fontSize: 13,
      fontWeight: "500",
      color: COLORS.muted,
    },
    sortRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    sortPill: {
      minHeight: 34,
      paddingHorizontal: 13,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: COLORS.card,
      justifyContent: "center",
    },
    sortPillActive: {
      backgroundColor: COLORS.primary,
    },
    sortPillText: {
      fontSize: 13.5,
      fontWeight: "500",
      color: COLORS.ink,
    },
    sortPillTextActive: {
      color: COLORS.primaryInk,
      fontWeight: "600",
    },
    categoryScroll: {
      gap: 6,
      paddingRight: 8,
    },
    categoryPill: {
      minHeight: 32,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: COLORS.subtle,
      justifyContent: "center",
    },
    categoryPillActive: {
      backgroundColor: COLORS.primarySoft,
    },
    categoryPillText: {
      fontSize: 13,
      fontWeight: "500",
      color: COLORS.muted,
    },
    categoryPillTextActive: {
      color: COLORS.primary,
      fontWeight: "600",
    },
    offerListCell: {
      backgroundColor: COLORS.card,
      overflow: "hidden",
    },
    offerListCellFirst: {
      marginTop: 14,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
    },
    offerListCellLast: {
      borderBottomLeftRadius: 16,
      borderBottomRightRadius: 16,
    },
    offerCellContent: {
      paddingHorizontal: 16,
    },
    offerCellContentFirst: {
      paddingTop: 6,
    },
    offerCellContentLast: {
      paddingBottom: 6,
    },
    weakOfferRow: {
      marginHorizontal: -16,
    },
    rowDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: COLORS.hairline,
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
    offerBlock: {
      paddingVertical: 10,
      gap: 8,
    },
    offerHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 10,
    },
    merchantName: {
      fontSize: 15,
      fontWeight: "700",
      color: COLORS.ink,
    },
    offerDetails: {
      fontSize: 13,
      color: COLORS.muted,
      marginTop: 2,
      lineHeight: 18,
    },
    offerValue: {
      fontSize: 16,
      fontWeight: "700",
      color: COLORS.ink,
    },
    badgeWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    cardChipRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    cardChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
      backgroundColor: COLORS.card,
    },
    cardChipSelected: {
      borderColor: COLORS.ink,
      backgroundColor: COLORS.subtle,
    },
    cardChipAdded: {
      backgroundColor: COLORS.greenBg,
      borderColor: COLORS.greenBorder,
    },
    cardChipLabel: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.ink,
      maxWidth: 175,
    },
    cardChipLabelAdded: {
      color: COLORS.greenInk,
    },
    compactCardsWrap: {
      gap: 6,
      alignItems: "flex-start",
    },
    offerCardChipRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 5,
    },
    offerCardChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      minHeight: 28,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
      backgroundColor: COLORS.card,
    },
    offerCardChipLabel: {
      fontSize: 11.5,
      fontWeight: "600",
      color: COLORS.ink,
      maxWidth: 135,
    },
    cardStackPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 30,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
      backgroundColor: COLORS.subtle,
    },
    swatchStack: {
      flexDirection: "row",
      alignItems: "center",
    },
    swatchStackItem: {
      borderRadius: 4,
      borderWidth: 1.5,
      borderColor: COLORS.card,
    },
    swatchStackOverlap: {
      marginLeft: -7,
    },
    cardStackLabel: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.ink,
    },
    actionRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    noteText: {
      fontSize: 13,
      lineHeight: 18,
      color: COLORS.muted,
    },
    autoDetectedText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.greenInk,
    },
    simpleRow: {
      minHeight: 44,
      paddingVertical: 8,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    rowIdentity: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flex: 1,
    },
    simpleTitle: {
      fontSize: 14,
      fontWeight: "600",
      color: COLORS.ink,
      flexShrink: 1,
    },
    rowPressed: {
      opacity: 0.7,
    },
    rowChevron: {
      fontSize: 18,
      fontWeight: "600",
      color: COLORS.muted,
    },
    searchBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 40,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: COLORS.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: COLORS.border,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      color: COLORS.ink,
      paddingVertical: 8,
    },
    searchClearBtn: {
      width: 28,
      height: 28,
      alignItems: "center",
      justifyContent: "center",
    },
  });
