import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from "react-native-webview";
import {
  AppIcon,
  Badge,
  Button,
  CardSwatch,
  NUM_STYLE,
  useTheme,
  useThemedStyles,
  type ThemeColors,
} from "../components/ui";
import {
  AMEX_CAPTURE_SCRIPT,
  AMEX_OFFERS_URL,
  AMEX_WEBVIEW_BRIDGE_JS,
  classifyAmexUrl,
  mergeCapturedOffers,
  parseAmexBridgeMessage,
  structuredOfferKey,
  type AmexPageKind,
} from "../lib/amex-sync";
import { formatCents, formatDate } from "../lib/format";
import { successHaptic, tapHaptic } from "../lib/haptics";
import { detectCardFromOffersText } from "../lib/offer-card-detect";
import type { MobileActionPayload, MobileCard, StructuredOfferInput } from "../types";

export function AmexSyncModal({
  visible,
  today,
  cards,
  initialCardId,
  busyKey,
  onClose,
  onAction,
}: {
  visible: boolean;
  today: string;
  cards: MobileCard[];
  initialCardId?: string;
  busyKey: string | null;
  onClose: () => void;
  onAction: (payload: MobileActionPayload, key: string) => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const webViewRef = useRef<WebView<object>>(null);
  const autoScanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCapturedCardIdRef = useRef<string | null>(null);
  const capturedOffersRef = useRef<StructuredOfferInput[]>([]);

  // Put American Express cards first in the picker for fast selection.
  const orderedCards = useMemo(() => {
    const open = cards.filter((c) => !c.closed);
    return [...open].sort(
      (a, b) =>
        Number(/american express|amex/i.test(b.issuer) || /amex/i.test(b.name)) -
          Number(/american express|amex/i.test(a.issuer) || /amex/i.test(a.name)) ||
        a.name.localeCompare(b.name),
    );
  }, [cards]);

  const defaultCardId = useMemo(() => {
    if (initialCardId && orderedCards.some((c) => c.id === initialCardId)) {
      return initialCardId;
    }
    return orderedCards[0]?.id ?? "";
  }, [initialCardId, orderedCards]);

  const [selectedCardId, setSelectedCardId] = useState<string>(defaultCardId);
  const [autoMatchedCardName, setAutoMatchedCardName] = useState<string | null>(null);
  const [cardHint, setCardHint] = useState<string>("");
  const [currentUrl, setCurrentUrl] = useState<string>(AMEX_OFFERS_URL);
  const [canGoBack, setCanGoBack] = useState(false);
  const [loading, setLoading] = useState(true);
  const [capturedOffers, setCapturedOffers] = useState<StructuredOfferInput[]>([]);
  const [captureSource, setCaptureSource] = useState<"json" | "dom" | null>(null);
  const [fallbackRawText, setFallbackRawText] = useState<string>("");
  const [removedKeys, setRemovedKeys] = useState<Set<string>>(() => new Set());
  const [showPreview, setShowPreview] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  capturedOffersRef.current = capturedOffers;

  useEffect(() => {
    if (!visible) return;
    setSelectedCardId(defaultCardId);
    setAutoMatchedCardName(null);
    setCardHint("");
    setCurrentUrl(AMEX_OFFERS_URL);
    setCapturedOffers([]);
    setCaptureSource(null);
    setFallbackRawText("");
    setRemovedKeys(new Set());
    setShowPreview(false);
    setSavedNotice(null);
    setScanMessage(null);
    lastCapturedCardIdRef.current = null;
  }, [visible, defaultCardId]);

  useEffect(() => {
    return () => {
      if (autoScanTimerRef.current) {
        clearTimeout(autoScanTimerRef.current);
      }
    };
  }, []);

  const pageKind: AmexPageKind = useMemo(() => classifyAmexUrl(currentUrl), [currentUrl]);
  const selectedCard = useMemo(
    () => orderedCards.find((c) => c.id === selectedCardId) ?? null,
    [orderedCards, selectedCardId],
  );

  const keptOffers = useMemo(
    () => capturedOffers.filter((o) => !removedKeys.has(structuredOfferKey(o))),
    [capturedOffers, removedKeys],
  );
  const addedCount = useMemo(() => keptOffers.filter((o) => o.added).length, [keptOffers]);
  const availableCount = keptOffers.length - addedCount;

  const triggerManualScan = useCallback(() => {
    tapHaptic();
    setScanMessage("Scanning page…");
    webViewRef.current?.injectJavaScript(AMEX_CAPTURE_SCRIPT);
  }, []);

  const handleGoToOffers = useCallback(() => {
    tapHaptic();
    setSavedNotice(null);
    setScanMessage(null);
    webViewRef.current?.injectJavaScript(
      `window.location.href = ${JSON.stringify(AMEX_OFFERS_URL)}; true;`,
    );
  }, []);

  const handleWebViewMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const parsed = parseAmexBridgeMessage(event.nativeEvent.data, today);
      if (!parsed) {
        setScanMessage((prev) =>
          prev === "Scanning page…" ? "No offers detected on this page yet." : prev,
        );
        return;
      }

      if (parsed.cardHint) {
        setCardHint(parsed.cardHint);
      }

      const detectedCardId = parsed.cardHint
        ? detectCardFromOffersText(parsed.cardHint, orderedCards)
        : null;
      if (detectedCardId) {
        setSelectedCardId(detectedCardId);
        setAutoMatchedCardName(orderedCards.find((c) => c.id === detectedCardId)?.name ?? null);
      }

      if (parsed.kind === "card_hint") return;

      setScanMessage(null);
      setSavedNotice(null);

      if (parsed.offers.length > 0) {
        const switchedCard =
          detectedCardId !== null &&
          lastCapturedCardIdRef.current !== null &&
          lastCapturedCardIdRef.current !== detectedCardId;

        if (detectedCardId) {
          lastCapturedCardIdRef.current = detectedCardId;
        }

        setCapturedOffers((prev) =>
          switchedCard ? parsed.offers : mergeCapturedOffers(prev, parsed.offers),
        );
        if (switchedCard) {
          setRemovedKeys(new Set());
        }
        setCaptureSource((prev) => (parsed.source === "json" ? "json" : (prev ?? "dom")));
        setFallbackRawText("");
      } else if (parsed.rawText) {
        setFallbackRawText(parsed.rawText);
        if (capturedOffersRef.current.length === 0) {
          setScanMessage("Captured page text — tap Import page text below to parse.");
        }
      }
    },
    [orderedCards, today],
  );

  const handleNavigationChange = useCallback((nav: WebViewNavigation) => {
    if (nav.url) setCurrentUrl(nav.url);
    setCanGoBack(Boolean(nav.canGoBack));
  }, []);

  const handleLoadEnd = useCallback(() => {
    setLoading(false);
    if (autoScanTimerRef.current) {
      clearTimeout(autoScanTimerRef.current);
      autoScanTimerRef.current = null;
    }
    if (classifyAmexUrl(currentUrl) === "offers") {
      autoScanTimerRef.current = setTimeout(() => {
        if (capturedOffersRef.current.length === 0) {
          webViewRef.current?.injectJavaScript(AMEX_CAPTURE_SCRIPT);
        }
      }, 1800);
    }
  }, [currentUrl]);

  const handleSaveStructured = useCallback(async () => {
    if (keptOffers.length === 0) return;
    tapHaptic();
    const savedCardName = selectedCard?.name ?? "your offers";
    const count = keptOffers.length;
    await onAction(
      {
        type: "offers.syncStructured",
        cardId: selectedCardId || undefined,
        cardHint: cardHint || undefined,
        offers: keptOffers,
        source: "amex-webview",
      },
      "offers.syncStructured",
    );
    successHaptic();
    setCapturedOffers([]);
    setRemovedKeys(new Set());
    setCaptureSource(null);
    setShowPreview(false);
    setSavedNotice(
      `Synced ${count} offer${count === 1 ? "" : "s"} to ${savedCardName}. Switch cards above to sync another, or tap Done.`,
    );
  }, [cardHint, keptOffers, onAction, selectedCard?.name, selectedCardId]);

  const handleSaveFallbackText = useCallback(async () => {
    if (!fallbackRawText.trim()) return;
    tapHaptic();
    const savedCardName = selectedCard?.name ?? "your offers";
    await onAction(
      {
        type: "offers.paste",
        cardId: selectedCardId || undefined,
        text: fallbackRawText,
      },
      "offers.paste",
    );
    successHaptic();
    setFallbackRawText("");
    setScanMessage(null);
    setSavedNotice(
      `Imported page offers to ${savedCardName}. Switch cards above to sync another, or tap Done.`,
    );
  }, [fallbackRawText, onAction, selectedCard?.name, selectedCardId]);

  const saving = busyKey === "offers.syncStructured" || busyKey === "offers.paste";

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close Amex sync"
            onPress={() => {
              tapHaptic();
              onClose();
            }}
            style={({ pressed }) => [styles.headerCloseBtn, pressed && styles.pressed]}
          >
            <Text style={styles.headerCloseText}>Done</Text>
          </Pressable>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Sync Amex Offers
            </Text>
            <View style={styles.trustRow}>
              <AppIcon
                name="lock.shield.fill"
                size={11}
                color={colors.greenInk}
                weight="semibold"
                fallback="🔒"
              />
              <Text style={styles.trustText} numberOfLines={1}>
                Direct on americanexpress.com
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              disabled={!canGoBack}
              onPress={() => {
                tapHaptic();
                webViewRef.current?.goBack();
              }}
              style={({ pressed }) => [
                styles.navIconBtn,
                !canGoBack && styles.navIconDisabled,
                pressed && styles.pressed,
              ]}
            >
              <AppIcon
                name="chevron.left"
                size={16}
                color={colors.ink}
                weight="semibold"
                fallback="‹"
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reload"
              onPress={() => {
                tapHaptic();
                webViewRef.current?.reload();
              }}
              style={({ pressed }) => [styles.navIconBtn, pressed && styles.pressed]}
            >
              <AppIcon
                name="arrow.triangle.2.circlepath"
                size={15}
                color={colors.ink}
                weight="semibold"
                fallback="↻"
              />
            </Pressable>
          </View>
        </View>

        <View style={styles.webWrap}>
          {loading ? (
            <View style={styles.loadingBar}>
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : null}

          <WebView<object>
            ref={webViewRef}
            source={{ uri: AMEX_OFFERS_URL }}
            injectedJavaScriptBeforeContentLoaded={AMEX_WEBVIEW_BRIDGE_JS}
            onMessage={handleWebViewMessage}
            onNavigationStateChange={handleNavigationChange}
            onLoadStart={() => setLoading(true)}
            onLoadEnd={handleLoadEnd}
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            domStorageEnabled
            javaScriptEnabled
            allowsBackForwardNavigationGestures={Platform.OS === "ios"}
            startInLoadingState={false}
            style={styles.webView}
          />
        </View>

        <View style={[styles.dock, { paddingBottom: Math.max(insets.bottom + 10, 16) }]}>
          {savedNotice ? (
            <View style={styles.noticeBanner}>
              <AppIcon
                name="checkmark.circle.fill"
                size={16}
                color={colors.greenInk}
                weight="semibold"
                fallback="✓"
              />
              <Text style={styles.noticeText}>{savedNotice}</Text>
            </View>
          ) : null}

          {keptOffers.length > 0 ? (
            <View style={styles.captureStack}>
              <View style={styles.captureHeader}>
                <View style={styles.captureTitleRow}>
                  <AppIcon
                    name="checkmark.circle.fill"
                    size={18}
                    color={colors.greenInk}
                    weight="semibold"
                    fallback="✓"
                  />
                  <View style={styles.flexShrink}>
                    <Text style={styles.captureTitle}>
                      {keptOffers.length} offer{keptOffers.length === 1 ? "" : "s"} captured
                    </Text>
                    <Text style={styles.captureSubtitle}>
                      {availableCount} available · {addedCount} added
                      {captureSource === "json" ? " · Live Amex feed" : " · Page scan"}
                    </Text>
                  </View>
                </View>

                <View style={styles.captureTools}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      tapHaptic();
                      setShowPreview((v) => !v);
                    }}
                    style={({ pressed }) => [styles.miniPill, pressed && styles.pressed]}
                  >
                    <Text style={styles.miniPillText}>{showPreview ? "Hide" : "Preview"}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      tapHaptic();
                      setCapturedOffers([]);
                      setRemovedKeys(new Set());
                      setCaptureSource(null);
                      setShowPreview(false);
                    }}
                    style={({ pressed }) => [styles.miniPill, pressed && styles.pressed]}
                  >
                    <Text style={styles.miniPillText}>Clear</Text>
                  </Pressable>
                </View>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.cardStrip}
              >
                {orderedCards.map((c) => {
                  const active = selectedCardId === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => {
                        tapHaptic();
                        setSelectedCardId(c.id);
                        setAutoMatchedCardName(null);
                      }}
                      style={[styles.cardChip, active && styles.cardChipActive]}
                    >
                      <CardSwatch style={c.style} />
                      <Text
                        style={[styles.cardChipText, active && styles.cardChipTextActive]}
                        numberOfLines={1}
                      >
                        {c.name}
                      </Text>
                    </Pressable>
                  );
                })}
                <Pressable
                  onPress={() => {
                    tapHaptic();
                    setSelectedCardId("");
                    setAutoMatchedCardName(null);
                  }}
                  style={[styles.cardChip, selectedCardId === "" && styles.cardChipActive]}
                >
                  <Text
                    style={[
                      styles.cardChipText,
                      selectedCardId === "" && styles.cardChipTextActive,
                    ]}
                  >
                    Any card
                  </Text>
                </Pressable>
              </ScrollView>

              {autoMatchedCardName ? (
                <Text style={styles.autoMatchNote}>
                  Auto-matched {autoMatchedCardName} from Amex page.
                </Text>
              ) : null}

              {showPreview ? (
                <ScrollView style={styles.previewList} showsVerticalScrollIndicator>
                  {keptOffers.slice(0, 60).map((offer) => {
                    const key = structuredOfferKey(offer);
                    return (
                      <View key={key} style={styles.previewRow}>
                        <View style={styles.flexShrink}>
                          <View style={styles.previewTitleRow}>
                            <Text style={styles.previewMerchant} numberOfLines={1}>
                              {offer.merchant}
                            </Text>
                            {offer.added ? <Badge label="Added" tone="green" /> : null}
                            {offer.valueCents ? (
                              <Text style={[styles.previewValue, NUM_STYLE]}>
                                {formatCents(offer.valueCents)}
                              </Text>
                            ) : null}
                          </View>
                          <Text style={styles.previewDetail} numberOfLines={1}>
                            {offer.details || "Added to card"}
                            {offer.expiresOn ? ` · exp ${formatDate(offer.expiresOn, today)}` : ""}
                          </Text>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${offer.merchant}`}
                          onPress={() => {
                            tapHaptic();
                            setRemovedKeys((prev) => new Set(prev).add(key));
                          }}
                          style={({ pressed }) => [styles.removeBtn, pressed && styles.pressed]}
                        >
                          <AppIcon
                            name="xmark"
                            size={12}
                            color={colors.muted}
                            weight="semibold"
                            fallback="✕"
                          />
                        </Pressable>
                      </View>
                    );
                  })}
                  {keptOffers.length > 60 ? (
                    <Text style={styles.previewMore}>
                      +{keptOffers.length - 60} more offers will also be saved
                    </Text>
                  ) : null}
                </ScrollView>
              ) : null}

              <Button
                label={
                  selectedCard
                    ? `Save ${keptOffers.length} offer${keptOffers.length === 1 ? "" : "s"} to ${selectedCard.name}`
                    : `Save ${keptOffers.length} offer${keptOffers.length === 1 ? "" : "s"}`
                }
                loading={saving}
                onPress={() => void handleSaveStructured()}
              />
            </View>
          ) : (
            <View style={styles.idleStack}>
              <View style={styles.idleTextCol}>
                <Text style={styles.idleTitle}>
                  {pageKind === "login"
                    ? "Sign in to American Express"
                    : pageKind === "dashboard"
                      ? "Signed in — open Amex Offers"
                      : "Waiting for Amex Offers"}
                </Text>
                <Text style={styles.idleSubtitle}>
                  {scanMessage ??
                    (pageKind === "login"
                      ? "Your password stays on-device. Offers sync automatically once you open Amex Offers."
                      : pageKind === "dashboard"
                        ? "Tap Offers Page to load your eligible & added offers."
                        : "Scroll or switch cards to load offers, or tap Scan page.")}
                </Text>
              </View>

              <View style={styles.idleButtons}>
                {pageKind !== "offers" ? (
                  <Button
                    label="Offers page"
                    size="sm"
                    icon="tag"
                    variant="primary"
                    onPress={handleGoToOffers}
                  />
                ) : null}
                {fallbackRawText ? (
                  <Button
                    label={selectedCard ? `Import to ${selectedCard.name}` : "Import page text"}
                    size="sm"
                    variant="primary"
                    loading={saving}
                    onPress={() => void handleSaveFallbackText()}
                  />
                ) : (
                  <Button
                    label="Scan page"
                    size="sm"
                    icon="doc.text.magnifyingglass"
                    variant="secondary"
                    onPress={triggerManualScan}
                  />
                )}
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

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
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: COLORS.border,
      backgroundColor: COLORS.card,
      gap: 8,
    },
    headerCloseBtn: {
      minHeight: 38,
      minWidth: 52,
      justifyContent: "center",
      paddingHorizontal: 6,
    },
    headerCloseText: {
      fontSize: 16,
      fontWeight: "600",
      color: COLORS.primary,
    },
    headerCenter: {
      flex: 1,
      alignItems: "center",
    },
    headerTitle: {
      fontSize: 15,
      fontWeight: "700",
      color: COLORS.ink,
    },
    trustRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      marginTop: 2,
    },
    trustText: {
      fontSize: 11,
      color: COLORS.muted,
    },
    headerActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    navIconBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: COLORS.subtle,
    },
    navIconDisabled: {
      opacity: 0.35,
    },
    webWrap: {
      flex: 1,
      position: "relative",
      backgroundColor: COLORS.bg,
    },
    webView: {
      flex: 1,
      backgroundColor: COLORS.bg,
    },
    loadingBar: {
      position: "absolute",
      top: 10,
      right: 12,
      zIndex: 5,
      padding: 6,
      borderRadius: 14,
      backgroundColor: COLORS.card,
    },
    dock: {
      backgroundColor: COLORS.card,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: COLORS.border,
      paddingHorizontal: 16,
      paddingTop: 12,
      gap: 10,
    },
    noticeBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: COLORS.greenBg,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    noticeText: {
      flex: 1,
      fontSize: 13,
      fontWeight: "500",
      color: COLORS.greenInk,
    },
    captureStack: {
      gap: 10,
    },
    captureHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    captureTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flex: 1,
    },
    captureTitle: {
      fontSize: 15,
      fontWeight: "700",
      color: COLORS.ink,
    },
    captureSubtitle: {
      fontSize: 12,
      color: COLORS.muted,
      marginTop: 1,
    },
    captureTools: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    miniPill: {
      minHeight: 34,
      paddingHorizontal: 11,
      borderRadius: 999,
      backgroundColor: COLORS.subtle,
      alignItems: "center",
      justifyContent: "center",
    },
    miniPillText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.ink,
    },
    cardStrip: {
      gap: 8,
      paddingVertical: 2,
    },
    cardChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 38,
      paddingHorizontal: 11,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.subtle,
      maxWidth: 200,
    },
    cardChipActive: {
      borderColor: COLORS.primary,
      backgroundColor: COLORS.primarySoft,
    },
    cardChipText: {
      fontSize: 13,
      fontWeight: "500",
      color: COLORS.muted,
      flexShrink: 1,
    },
    cardChipTextActive: {
      color: COLORS.primary,
      fontWeight: "600",
    },
    autoMatchNote: {
      fontSize: 12,
      fontWeight: "500",
      color: COLORS.primary,
    },
    previewList: {
      maxHeight: 200,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: COLORS.border,
      borderRadius: 12,
      backgroundColor: COLORS.subtle,
    },
    previewRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: COLORS.border,
    },
    previewTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    previewMerchant: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.ink,
      flexShrink: 1,
    },
    previewValue: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.greenInk,
    },
    previewDetail: {
      fontSize: 12,
      color: COLORS.muted,
      marginTop: 2,
    },
    previewMore: {
      fontSize: 12,
      color: COLORS.muted,
      textAlign: "center",
      paddingVertical: 8,
    },
    removeBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
    },
    idleStack: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    idleTextCol: {
      flex: 1,
      gap: 2,
    },
    idleTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.ink,
    },
    idleSubtitle: {
      fontSize: 12,
      color: COLORS.muted,
      lineHeight: 16,
    },
    idleButtons: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    flexShrink: {
      flex: 1,
    },
    pressed: {
      opacity: 0.65,
    },
  });
