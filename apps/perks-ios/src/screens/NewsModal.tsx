import React, { useMemo, useState } from "react";
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Badge,
  Button,
  CardSwatch,
  NUM_STYLE,
  SectionCard,
  useThemedStyles,
  type ThemeColors,
} from "../components/ui";
import { formatDate } from "../lib/format";
import { tapHaptic } from "../lib/haptics";
import type { CatalogNewsChangeType, MobileActionPayload, MobileBootstrap } from "../types";

type ScopeFilter = "all" | "mine";
type TypeFilter = "all" | CatalogNewsChangeType;

const CHANGE_BADGE: Record<
  CatalogNewsChangeType,
  { label: string; shortLabel: string; tone: "green" | "amber" | "red" | "neutral" }
> = {
  benefit_added: { label: "New benefit", shortLabel: "Added", tone: "green" },
  benefit_changed: { label: "Updated", shortLabel: "Updated", tone: "amber" },
  benefit_retired: { label: "Retired", shortLabel: "Retired", tone: "red" },
  fee: { label: "Annual fee", shortLabel: "Fee", tone: "red" },
  earn_changed: { label: "Earn rate", shortLabel: "Earn", tone: "amber" },
  new_card: { label: "New card", shortLabel: "New card", tone: "green" },
  note: { label: "Heads up", shortLabel: "Note", tone: "neutral" },
};

export const NewsModal = React.memo(function NewsModal({
  visible,
  data,
  busyKey,
  onClose,
  onAction,
  onOpenCard,
}: {
  visible: boolean;
  data: MobileBootstrap;
  busyKey: string | null;
  onClose: () => void;
  onAction: (payload: MobileActionPayload, key: string) => Promise<void>;
  onOpenCard: (cardId: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(makeStyles);
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const { news } = data;

  const availableTypes = useMemo(() => {
    const present = new Set<CatalogNewsChangeType>();
    for (const r of news.releases) {
      for (const item of r.items) {
        if (scope === "mine" && !item.affectsUser) continue;
        present.add(item.changeType);
      }
    }
    return [...present];
  }, [news.releases, scope]);

  const filteredReleases = useMemo(
    () =>
      news.releases
        .map((release) => ({
          ...release,
          items: release.items.filter((item) => {
            if (scope === "mine" && !item.affectsUser) return false;
            if (typeFilter !== "all" && item.changeType !== typeFilter) return false;
            return true;
          }),
        }))
        .filter((release) => release.items.length > 0),
    [news.releases, scope, typeFilter],
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.root, { paddingTop: Platform.OS === "android" ? insets.top : 8 }]}>
        <View style={styles.header}>
          <View style={styles.flexShrink}>
            <Text style={styles.title}>Card news</Text>
            <Text style={[styles.subtitle, NUM_STYLE]}>
              Catalog reviewed {formatDate(data.catalogReviewed, data.today)}
            </Text>
          </View>
          <Button label="Done" size="sm" variant="secondary" onPress={onClose} />
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom + 24, 32) },
          ]}
        >
          {data.overview.catalogUpdateCards.length > 0 ? (
            <SectionCard style={styles.highlightCard}>
              <Text style={styles.sectionTitle}>Sync updates to your cards</Text>
              <Text style={styles.noteText}>
                {data.overview.catalogUpdateCards.length === 1
                  ? "One of your open cards has"
                  : `${data.overview.catalogUpdateCards.length} of your open cards have`}{" "}
                updated catalog credits waiting to be applied. Your logged history stays intact.
              </Text>
              {data.overview.catalogUpdateCards.map((u, idx) => (
                <View key={u.cardId} style={[styles.updateItem, idx > 0 && styles.rowDivider]}>
                  <View style={styles.cardIdentity}>
                    <CardSwatch style={u.cardStyle} />
                    <Text style={styles.itemTitle}>{u.cardName}</Text>
                  </View>
                  <Text style={styles.metaText}>{u.summary.join(" · ")}</Text>
                  <Button
                    label={`Apply ${u.count} update${u.count === 1 ? "" : "s"}`}
                    size="sm"
                    loading={busyKey === `catalog.apply:${u.cardId}`}
                    onPress={() =>
                      void onAction(
                        { type: "card.applyCatalogUpdates", cardId: u.cardId },
                        `catalog.apply:${u.cardId}`,
                      )
                    }
                  />
                </View>
              ))}
            </SectionCard>
          ) : null}

          {/* Scope switcher */}
          <View style={styles.filterBlock}>
            <View style={styles.scopePillRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  tapHaptic();
                  setScope("all");
                  setTypeFilter("all");
                }}
                style={[styles.scopePill, scope === "all" && styles.scopePillActive]}
              >
                <Text
                  style={[
                    styles.scopePillText,
                    NUM_STYLE,
                    scope === "all" && styles.scopePillTextActive,
                  ]}
                >
                  All cards ({news.totalChanges})
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  tapHaptic();
                  setScope("mine");
                  setTypeFilter("all");
                }}
                style={[styles.scopePill, scope === "mine" && styles.scopePillActive]}
              >
                <Text
                  style={[
                    styles.scopePillText,
                    NUM_STYLE,
                    scope === "mine" && styles.scopePillTextActive,
                  ]}
                >
                  My cards ({news.myCardsChangeCount})
                </Text>
              </Pressable>
            </View>

            {availableTypes.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.typeChipsRow}
              >
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    tapHaptic();
                    setTypeFilter("all");
                  }}
                  style={[styles.typeChip, typeFilter === "all" && styles.typeChipActive]}
                >
                  <Text
                    style={[styles.typeChipText, typeFilter === "all" && styles.typeChipTextActive]}
                  >
                    All types
                  </Text>
                </Pressable>
                {availableTypes.map((type) => {
                  const active = typeFilter === type;
                  return (
                    <Pressable
                      key={type}
                      accessibilityRole="button"
                      onPress={() => {
                        tapHaptic();
                        setTypeFilter((cur) => (cur === type ? "all" : type));
                      }}
                      style={[styles.typeChip, active && styles.typeChipActive]}
                    >
                      <Text style={[styles.typeChipText, active && styles.typeChipTextActive]}>
                        {CHANGE_BADGE[type].label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}
          </View>

          {filteredReleases.length === 0 ? (
            <SectionCard>
              <Text style={styles.itemTitle}>No matching updates</Text>
              <Text style={styles.noteText}>
                {scope === "mine"
                  ? "None of the recorded catalog updates match your current open cards."
                  : "Try clearing the active filter to see all updates."}
              </Text>
            </SectionCard>
          ) : (
            filteredReleases.map((release, releaseIdx) => (
              <View key={release.id} style={styles.releaseBlock}>
                <SectionCard style={styles.releaseCard}>
                  <View style={styles.releaseHeader}>
                    <View style={styles.releaseMetaRow}>
                      <View style={styles.badgeWrap}>
                        <Badge label={formatDate(release.date, data.today)} tone="neutral" />
                        {releaseIdx === 0 ? <Badge label="Latest" tone="amber" /> : null}
                        {release.myCardsCount > 0 ? (
                          <Badge label={`${release.myCardsCount} in wallet`} tone="green" />
                        ) : null}
                      </View>
                      {release.sourceUrl ? (
                        <Pressable
                          accessibilityRole="link"
                          onPress={() => {
                            tapHaptic();
                            void Linking.openURL(release.sourceUrl!);
                          }}
                          style={styles.sourceLinkBtn}
                        >
                          <Text style={styles.linkText}>{release.sourceLabel} ↗</Text>
                        </Pressable>
                      ) : (
                        <Text style={styles.metaText}>{release.sourceLabel}</Text>
                      )}
                    </View>
                    <Text style={styles.releaseTitle}>{release.title}</Text>
                    <Text style={styles.releaseSummary}>{release.summary}</Text>
                  </View>

                  {release.items.map((item) => {
                    const badge = CHANGE_BADGE[item.changeType];
                    return (
                      <View
                        key={item.id}
                        style={[
                          styles.newsItem,
                          styles.rowDivider,
                          item.affectsUser && styles.newsItemMine,
                        ]}
                      >
                        <View style={styles.newsItemTop}>
                          {item.userCardId ? (
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => {
                                tapHaptic();
                                onOpenCard(item.userCardId!);
                              }}
                              style={styles.cardIdentity}
                            >
                              <CardSwatch style={item.cardStyle} />
                              <Text style={[styles.itemTitle, styles.itemTitleLink]}>
                                {item.cardName}
                              </Text>
                            </Pressable>
                          ) : (
                            <View style={styles.cardIdentity}>
                              <CardSwatch style={item.cardStyle} />
                              <Text style={styles.itemTitle}>{item.cardName}</Text>
                            </View>
                          )}
                          <Badge label={badge.label} tone={badge.tone} />
                        </View>

                        <View style={styles.badgeWrap}>
                          {item.affectsUser ? <Badge label="Your card" tone="green" /> : null}
                          {item.hasPendingSync ? (
                            <Badge label="Update available" tone="amber" />
                          ) : null}
                          {item.effectiveOn ? (
                            <Badge
                              label={`Effective ${formatDate(item.effectiveOn, data.today)}`}
                              tone="neutral"
                            />
                          ) : null}
                        </View>

                        <Text style={styles.headlineText}>{item.headline}</Text>
                        <Text style={styles.detailText}>{item.detail}</Text>

                        {item.userCardId || item.sources.length > 0 ? (
                          <View style={styles.itemFooter}>
                            {item.userCardId ? (
                              <Pressable
                                accessibilityRole="button"
                                onPress={() => {
                                  tapHaptic();
                                  onOpenCard(item.userCardId!);
                                }}
                                style={styles.footerLinkTouch}
                              >
                                <Text style={styles.linkText}>
                                  {item.hasPendingSync ? "Review & sync card →" : "Open card →"}
                                </Text>
                              </Pressable>
                            ) : null}
                            {item.sources.map((src) => (
                              <Pressable
                                key={`${item.id}-${src.url}`}
                                accessibilityRole="link"
                                onPress={() => {
                                  tapHaptic();
                                  void Linking.openURL(src.url);
                                }}
                                style={styles.footerLinkTouch}
                              >
                                <Text style={styles.sourceText}>{src.title} ↗</Text>
                              </Pressable>
                            ))}
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </SectionCard>
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </Modal>
  );
});

const makeStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: COLORS.bg,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
      backgroundColor: COLORS.card,
    },
    flexShrink: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      fontSize: 20,
      fontWeight: "700",
      color: COLORS.ink,
    },
    subtitle: {
      fontSize: 13,
      color: COLORS.muted,
      marginTop: 2,
    },
    content: {
      padding: 16,
      gap: 16,
    },
    highlightCard: {
      borderColor: COLORS.amberBorder,
      backgroundColor: COLORS.amberBg,
      gap: 10,
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: COLORS.ink,
    },
    noteText: {
      fontSize: 13,
      color: COLORS.muted,
      lineHeight: 19,
    },
    updateItem: {
      gap: 8,
      paddingTop: 10,
    },
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
    },
    filterBlock: {
      gap: 10,
    },
    scopePillRow: {
      flexDirection: "row",
      backgroundColor: COLORS.card,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: COLORS.border,
      padding: 4,
      gap: 4,
    },
    scopePill: {
      flex: 1,
      minHeight: 38,
      borderRadius: 999,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 12,
    },
    scopePillActive: {
      backgroundColor: COLORS.primary,
    },
    scopePillText: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.muted,
    },
    scopePillTextActive: {
      color: COLORS.primaryInk,
    },
    typeChipsRow: {
      gap: 8,
      paddingRight: 8,
    },
    typeChip: {
      minHeight: 38,
      paddingHorizontal: 12,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.card,
      alignItems: "center",
      justifyContent: "center",
    },
    typeChipActive: {
      borderColor: COLORS.primary,
      backgroundColor: COLORS.primarySoft,
    },
    typeChipText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.muted,
    },
    typeChipTextActive: {
      color: COLORS.primary,
    },
    releaseBlock: {
      gap: 8,
    },
    releaseCard: {
      padding: 0,
      overflow: "hidden",
    },
    releaseHeader: {
      padding: 14,
      backgroundColor: COLORS.subtle,
      gap: 6,
    },
    releaseMetaRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      flexWrap: "wrap",
    },
    badgeWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    sourceLinkBtn: {
      minHeight: 30,
      justifyContent: "center",
    },
    releaseTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: COLORS.ink,
    },
    releaseSummary: {
      fontSize: 13,
      color: COLORS.muted,
      lineHeight: 19,
    },
    newsItem: {
      padding: 14,
      gap: 8,
    },
    newsItemMine: {
      backgroundColor: COLORS.primarySoft,
    },
    newsItemTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    cardIdentity: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flex: 1,
      minWidth: 0,
    },
    itemTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.ink,
      flexShrink: 1,
    },
    itemTitleLink: {
      color: COLORS.primary,
    },
    metaText: {
      fontSize: 12,
      color: COLORS.muted,
    },
    headlineText: {
      fontSize: 14,
      fontWeight: "600",
      color: COLORS.ink,
      lineHeight: 20,
    },
    detailText: {
      fontSize: 13,
      color: COLORS.muted,
      lineHeight: 19,
    },
    itemFooter: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 14,
      marginTop: 2,
    },
    footerLinkTouch: {
      minHeight: 32,
      justifyContent: "center",
    },
    linkText: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.primary,
    },
    sourceText: {
      fontSize: 12,
      fontWeight: "500",
      color: COLORS.muted,
    },
  });
