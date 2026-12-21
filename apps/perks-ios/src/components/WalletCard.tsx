import React, { useCallback } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { AppIcon, NUM_STYLE, ScalePressable, isLightHex } from "./ui";
import { formatCents, formatDate, formatSignedCents } from "../lib/format";
import type { WalletSortKey } from "../lib/insights";
import type { MobileCard } from "../types";

/**
 * Genuine ISO credit-card-proportioned (1.586:1) metallic Apple Wallet card.
 *
 * Used both inside the overlapping Apple Wallet stack on the Cards tab and as
 * the full tactile card hero at the top of CardDetailModal.
 */
export const WalletCardFace = React.memo(function WalletCardFace({
  card,
  stackedLipOnly = false,
  badgeMode = "net",
  today,
  onPress,
  onOpenCard,
}: {
  card: MobileCard;
  /** When stacked underneath another card in Wallet view, emphasise the top lip. */
  stackedLipOnly?: boolean;
  badgeMode?: WalletSortKey;
  today?: string;
  onPress?: () => void;
  onOpenCard?: (cardId: string) => void;
}) {
  const handlePress = useCallback(() => {
    if (onPress) {
      onPress();
    } else if (onOpenCard) {
      onOpenCard(card.id);
    }
  }, [card.id, onOpenCard, onPress]);
  const lightFace = isLightHex(card.style.from);
  const ink = lightFace ? "#111827" : "#FFFFFF";
  const subInk = lightFace ? "rgba(17, 24, 39, 0.64)" : "rgba(255, 255, 255, 0.72)";
  const trackBg = lightFace ? "rgba(17, 24, 39, 0.14)" : "rgba(255, 255, 255, 0.22)";
  const trackFill = lightFace ? "rgba(17, 24, 39, 0.78)" : "rgba(255, 255, 255, 0.94)";
  const pillBg = lightFace ? "rgba(255, 255, 255, 0.56)" : "rgba(0, 0, 0, 0.28)";
  const pillBorder = lightFace ? "rgba(17, 24, 39, 0.12)" : "rgba(255, 255, 255, 0.18)";
  const chipColor = card.style.chip.startsWith("#")
    ? card.style.chip
    : card.style.chip === "gold"
      ? "#E8C97A"
      : "#D7DCE3";

  const feeLabel = card.annualFeeCents > 0 ? `${formatCents(card.annualFeeCents)}/yr` : "No fee";
  const netCents = card.renewal ? card.renewal.netCents : card.capturedCents - card.annualFeeCents;
  const ridgeBadge =
    badgeMode === "fee"
      ? feeLabel
      : badgeMode === "renewal" && card.nextFeeOn
        ? formatDate(card.nextFeeOn, today)
        : !card.closed && card.annualFeeCents > 0
          ? netCents === 0
            ? "Even"
            : formatSignedCents(netCents)
          : !card.closed && card.availableCents > 0
            ? `${formatCents(card.capturedCents)} / ${formatCents(card.availableCents)}`
            : feeLabel;
  const issuerLine = `${card.issuer || "Card"}${card.business ? " · Business" : ""}`;
  const pct =
    card.availableCents > 0
      ? Math.min(100, Math.round((card.capturedCents / card.availableCents) * 100))
      : 0;
  const breakEvenTag = card.breakEven
    ? card.breakEven.state === "covered"
      ? "Fee covered"
      : `${card.breakEven.pct}% of fee`
    : null;
  const hasAlert = !card.closed && (card.catalogUpdates.count > 0 || card.msr?.state === "active");

  const cardBody = (
    <View style={[styles.cardShell, { opacity: card.closed ? 0.64 : 1 }]}>
      <LinearGradient
        colors={[card.style.from, card.style.to]}
        start={{ x: 0.05, y: 0 }}
        end={{ x: 0.95, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {Platform.OS === "ios" ? (
        <LinearGradient
          colors={[
            lightFace ? "rgba(255,255,255,0.42)" : "rgba(255,255,255,0.22)",
            "rgba(255,255,255,0.02)",
            "rgba(0,0,0,0.22)",
          ]}
          locations={[0, 0.44, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {/* Top metallic edge highlight */}
      <View style={styles.specularRim} />

      {/* Top lip — always visible even when stacked in Apple Wallet */}
      <View style={styles.lipWrap}>
        <View style={styles.lipTopRow}>
          <View style={styles.identityCol}>
            <Text style={[styles.issuerText, { color: subInk }]} numberOfLines={1}>
              {issuerLine.toUpperCase()}
            </Text>
            <Text style={[styles.cardTitle, { color: ink }]} numberOfLines={1}>
              {card.name}
            </Text>
          </View>

          <View style={styles.lipRight}>
            {hasAlert ? <View style={styles.alertDot} /> : null}
            <View style={[styles.feePill, { backgroundColor: pillBg, borderColor: pillBorder }]}>
              <Text style={[styles.feePillText, { color: ink }, NUM_STYLE]}>{ridgeBadge}</Text>
            </View>
          </View>
        </View>

        {/* Compact progress hairline tucked cleanly onto the visible lip when stacked */}
        {stackedLipOnly && !card.closed && card.availableCents > 0 ? (
          <View style={[styles.lipTrack, { backgroundColor: trackBg }]}>
            <View style={[styles.lipFill, { width: `${pct}%`, backgroundColor: trackFill }]} />
          </View>
        ) : null}
      </View>

      {/* Mid-card EMV metallic chip + contactless symbol */}
      <View style={styles.midRow}>
        <View style={[styles.emvChip, { backgroundColor: chipColor }]}>
          <View style={styles.chipLineH1} />
          <View style={styles.chipLineH2} />
          <View style={styles.chipLineV} />
        </View>
        <AppIcon name="wave.3.right" size={16} color={subInk} weight="semibold" fallback=")))" />
      </View>

      {/* Bottom footer — omitted on stacked background cards where the next card overlaps it */}
      {!stackedLipOnly ? (
        <View style={styles.bottomBlock}>
          {!card.closed && card.availableCents > 0 ? (
            <>
              <View style={styles.bottomRow}>
                <Text style={[styles.bottomStat, { color: ink }, NUM_STYLE]}>
                  {formatCents(card.capturedCents)}{" "}
                  <Text style={[styles.bottomSub, { color: subInk }]}>
                    of {formatCents(card.availableCents)} credits
                  </Text>
                </Text>
                <Text style={[styles.bottomMeta, { color: subInk }, NUM_STYLE]}>
                  {breakEvenTag ? `${breakEvenTag} · ${feeLabel}` : feeLabel}
                </Text>
              </View>
              <View style={[styles.fullTrack, { backgroundColor: trackBg }]}>
                <View style={[styles.fullFill, { width: `${pct}%`, backgroundColor: trackFill }]} />
              </View>
            </>
          ) : (
            <View style={styles.bottomRow}>
              <Text style={[styles.bottomSub, { color: subInk }]}>
                {card.closed ? "Closed card" : "No annual credits tracked"}
              </Text>
              <Text style={[styles.bottomMeta, { color: subInk }, NUM_STYLE]}>{feeLabel}</Text>
            </View>
          )}
        </View>
      ) : (
        <View />
      )}
    </View>
  );

  if (!onPress && !onOpenCard) return cardBody;

  return (
    <ScalePressable
      haptic
      scaleTo={0.985}
      onPress={handlePress}
      accessibilityLabel={`${card.name}, ${formatCents(card.capturedCents)} of ${formatCents(card.availableCents)} credits used`}
    >
      {cardBody}
    </ScalePressable>
  );
});

/**
 * Overlapping Apple Wallet card stack.
 * When `selectedCardId` + `onSelectCard` are provided, the selected card moves cleanly to the front
 * (bottom of the stack) with its full 1.586:1 face visible, while tapping any peeking card brings it
 * forward to inspect inline.
 */
export const WalletCardStack = React.memo(function WalletCardStack({
  cards,
  selectedCardId,
  badgeMode = "net",
  today,
  onSelectCard,
  onOpenCard,
}: {
  cards: MobileCard[];
  selectedCardId?: string | null;
  badgeMode?: WalletSortKey;
  today?: string;
  onSelectCard?: (cardId: string) => void;
  onOpenCard: (cardId: string) => void;
}) {
  const ordered =
    selectedCardId && cards.some((c) => c.id === selectedCardId)
      ? [
          ...cards.filter((c) => c.id !== selectedCardId),
          ...cards.filter((c) => c.id === selectedCardId),
        ]
      : cards;

  return (
    <View style={styles.stackWrap}>
      {ordered.map((card, idx) => {
        const isFront = idx === ordered.length - 1;
        return (
          <View
            key={card.id}
            style={[styles.stackSlot, idx > 0 && styles.stackOverlap, { zIndex: idx + 1 }]}
          >
            <WalletCardFace
              card={card}
              stackedLipOnly={!isFront}
              badgeMode={badgeMode}
              today={today}
              onPress={() => {
                if (onSelectCard && !isFront) {
                  onSelectCard(card.id);
                } else {
                  onOpenCard(card.id);
                }
              }}
            />
          </View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  stackWrap: {
    paddingTop: 2,
    paddingBottom: 4,
  },
  stackSlot: {
    shadowColor: "#000000",
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -3 },
    elevation: 6,
  },
  stackOverlap: {
    marginTop: -124,
  },
  cardShell: {
    width: "100%",
    aspectRatio: 1.586,
    borderRadius: 18,
    overflow: "hidden",
    paddingHorizontal: 18,
    paddingTop: 15,
    paddingBottom: 16,
    justifyContent: "space-between",
    position: "relative",
  },
  specularRim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.28)",
  },
  lipWrap: {
    gap: 8,
  },
  lipTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  identityCol: {
    flex: 1,
    gap: 1,
  },
  issuerText: {
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.85,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.35,
  },
  lipRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 2,
  },
  alertDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#FF9F0A",
  },
  feePill: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  feePillText: {
    fontSize: 12,
    fontWeight: "700",
  },
  lipTrack: {
    height: 3,
    borderRadius: 999,
    overflow: "hidden",
  },
  lipFill: {
    height: "100%",
    borderRadius: 999,
  },
  midRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  emvChip: {
    width: 38,
    height: 27,
    borderRadius: 5.5,
    borderWidth: 0.5,
    borderColor: "rgba(0,0,0,0.26)",
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
  },
  chipLineH1: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "33%",
    height: 0.5,
    backgroundColor: "rgba(0,0,0,0.22)",
  },
  chipLineH2: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "66%",
    height: 0.5,
    backgroundColor: "rgba(0,0,0,0.22)",
  },
  chipLineV: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: "50%",
    width: 0.5,
    backgroundColor: "rgba(0,0,0,0.22)",
  },
  bottomBlock: {
    gap: 7,
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
  },
  bottomStat: {
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  bottomSub: {
    fontSize: 12.5,
    fontWeight: "500",
  },
  bottomMeta: {
    fontSize: 12,
    fontWeight: "600",
  },
  fullTrack: {
    height: 5,
    borderRadius: 999,
    overflow: "hidden",
  },
  fullFill: {
    height: "100%",
    borderRadius: 999,
  },
});
