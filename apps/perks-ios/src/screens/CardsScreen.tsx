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
import { CATEGORIES, classify, EARN_REVIEWED, rankCards } from "../lib/earn";
import { centsToInputDollars, formatCents, formatCpp, formatDate } from "../lib/format";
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
          <Text style={styles.compactName} numberOfLines={1}>
            {card.name}
          </Text>
          <Text style={[styles.compactAmount, NUM_STYLE]} numberOfLines={1}>
            {hasCredits ? formatCents(card.capturedCents) : feeLabel}
          </Text>
        </View>

        <View style={styles.compactSubLine}>
          <Text style={[styles.compactSub, NUM_STYLE]} numberOfLines={1}>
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

const WhichCardPane = React.memo(function WhichCardPane({
  data,
  refreshing,
  onRefresh,
  onOpenCard,
  onNavigateTab,
  onAddFirstCard,
}: {
  data: MobileBootstrap;
  refreshing: boolean;
  onRefresh: () => void;
  onOpenCard: (cardId: string) => void;
  onNavigateTab: (tab: TabKey) => void;
  onAddFirstCard: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tabBarClearance = useTabBarClearance();
  const [query, setQuery] = useState("Dining");
  const openCards = useMemo(() => data.cards.filter((c) => !c.closed), [data.cards]);
  const cardById = useMemo(() => new Map(openCards.map((c) => [c.id, c])), [openCards]);
  const valueByProgram = useMemo(
    () => new Map(data.points.programs.map((p) => [p.program, p.centsPerPoint])),
    [data.points.programs],
  );

  const trimmed = query.trim();
  const target = useMemo(() => classify(trimmed || "other"), [trimmed]);
  const categoryLabel =
    CATEGORIES.find((c) => c.id === target.category)?.label ?? "Everything else";
  const picks = useMemo(
    () => rankCards(openCards, target, (program) => valueByProgram.get(program) ?? 1),
    [openCards, target, valueByProgram],
  );
  const matchingOffers = useMemo(
    () =>
      trimmed.length >= 3
        ? [...data.offers.strong, ...data.offers.weak].filter((g) =>
            g.merchant.toLowerCase().includes(trimmed.toLowerCase()),
          )
        : [],
    [data.offers.strong, data.offers.weak, trimmed],
  );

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
            placeholder="Merchant or category (Hyatt, Costco, dining…)"
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.catScroll}
          >
            {CATEGORIES.map((cat) => {
              const active =
                trimmed.toLowerCase() === cat.label.toLowerCase() ||
                (!trimmed && cat.id === "other");
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => {
                    tapHaptic();
                    setQuery(cat.label);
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

          {matchingOffers.length > 0 ? (
            <View style={styles.sectionGroup}>
              <SectionHeader title={`Saved offers · ${trimmed}`} />
              <GroupedCard>
                {matchingOffers.map((o, idx) => (
                  <React.Fragment key={o.key}>
                    {idx > 0 ? <HairlineDivider inset={16} /> : null}
                    <Pressable
                      onPress={() => {
                        tapHaptic();
                        onNavigateTab("offers");
                      }}
                      style={({ pressed }) => [styles.offerBannerRow, pressed && styles.rowPressed]}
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

          <View style={styles.sectionGroup}>
            <SectionHeader
              title={`${categoryLabel}${target.chain ? ` · ${target.chain}` : ""}`}
              trailing={`${picks.length} cards`}
            />

            {picks.length === 0 ? (
              <SectionCard>
                <Text style={styles.compactSub}>
                  Link a card to a built-in template in card details to rank earn rates.
                </Text>
              </SectionCard>
            ) : (
              <GroupedCard>
                {picks.map((p, idx) => {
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
                            {Number(p.x.toFixed(2))}x {p.currency}
                            {p.currency !== "Cash back" ? ` · ${formatCpp(p.centsPerPoint)}` : ""}
                          </Text>
                          {p.note ? (
                            <Text style={styles.pickNote} numberOfLines={1}>
                              {p.note}
                            </Text>
                          ) : null}
                        </View>
                        <View style={styles.pickRight}>
                          <Badge
                            label={`~${p.returnPct}%`}
                            tone={idx === 0 ? "green" : "neutral"}
                          />
                          <DisclosureChevron />
                        </View>
                      </Pressable>
                    </React.Fragment>
                  );
                })}
              </GroupedCard>
            )}
          </View>
        </>
      )}

      <Text style={styles.footNote}>Earn rates reviewed {formatDate(EARN_REVIEWED)}</Text>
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
              onRefresh={onRefresh}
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
    subPaneActive: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      opacity: 1,
      zIndex: 1,
    },
    subPaneHidden: {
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
      flex: 1,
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
      flex: 1,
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
    catScroll: {
      flexDirection: "row",
      gap: 7,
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
    pickRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 12,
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
