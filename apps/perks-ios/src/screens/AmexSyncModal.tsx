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
  AMEX_SWITCH_CARD_SCRIPT,
  classifyIssuerUrl,
  ISSUER_SYNC_CONFIG,
  ISSUER_WEBVIEW_BRIDGE_JS,
  mergeCapturedOffers,
  mergeDetectedPoints,
  offerBatchFingerprint,
  parseAmexBridgeMessage,
  shortPointsProgramLabel,
  structuredOfferKey,
  type AmexPageKind,
  type DetectedPointsBalance,
  type SyncIssuer,
} from "../lib/amex-sync";
import { formatCents, formatDate, formatInteger } from "../lib/format";
import { successHaptic, tapHaptic } from "../lib/haptics";
import { detectCardFromOffersText } from "../lib/offer-card-detect";
import type { MobileActionPayload, MobileCard, StructuredOfferInput } from "../types";

export function isCardForIssuer(c: MobileCard, issuer: SyncIssuer): boolean {
  if (issuer === "amex") {
    return (
      Boolean(c.templateKey && c.templateKey.startsWith("amex-")) ||
      /american express|amex/i.test(c.issuer) ||
      /\bamex\b|american express/i.test(c.name)
    );
  }
  if (issuer === "chase") {
    return (
      Boolean(c.templateKey && c.templateKey.startsWith("chase-")) ||
      /\bchase\b/i.test(c.issuer) ||
      /\bchase\b|sapphire|freedom|ink business/i.test(c.name)
    );
  }
  return (
    Boolean(c.templateKey && c.templateKey.startsWith("capital-one-")) ||
    /capital one/i.test(c.issuer) ||
    /capital one|\bventure\b|\bsavor\b|quicksilver/i.test(c.name)
  );
}

export function IssuerSyncModal({
  visible,
  issuer = "amex",
  mode = "offers",
  today,
  cards,
  initialCardId,
  busyKey,
  onClose,
  onAction,
}: {
  visible: boolean;
  issuer?: SyncIssuer;
  mode?: "offers" | "points";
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
  const config = ISSUER_SYNC_CONFIG[issuer];
  const initialUrl = mode === "points" ? config.pointsUrl : config.offersUrl;

  const webViewRef = useRef<WebView<object>>(null);
  const autoScanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCapturedCardIdRef = useRef<string | null>(null);
  const activeAccountTokenRef = useRef<string>("");
  const lastSavedFingerprintRef = useRef<string>("");
  const manualCardLockRef = useRef<boolean>(false);
  const manualScanRequestedRef = useRef<boolean>(false);
  const capturedOffersRef = useRef<StructuredOfferInput[]>([]);
  const syncedCardIdsRef = useRef<Set<string>>(new Set());

  // Only show/select cards for the active issuer (fall back to all open cards only if none exist).
  const issuerCards = useMemo(() => {
    const open = cards.filter((c) => !c.closed);
    return open
      .filter((c) => isCardForIssuer(c, issuer))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [cards, issuer]);

  const orderedCards = useMemo(() => {
    if (issuerCards.length > 0) return issuerCards;
    return cards.filter((c) => !c.closed).sort((a, b) => a.name.localeCompare(b.name));
  }, [issuerCards, cards]);

  const defaultCardId = useMemo(() => {
    if (initialCardId && orderedCards.some((c) => c.id === initialCardId)) {
      return initialCardId;
    }
    return orderedCards[0]?.id ?? "";
  }, [initialCardId, orderedCards]);

  const [selectedCardId, setSelectedCardId] = useState<string>(defaultCardId);
  const [autoMatchedCardName, setAutoMatchedCardName] = useState<string | null>(null);
  const [cardHint, setCardHint] = useState<string>("");
  const [currentUrl, setCurrentUrl] = useState<string>(initialUrl);
  const [canGoBack, setCanGoBack] = useState(false);
  const [loading, setLoading] = useState(true);
  const [capturedOffers, setCapturedOffers] = useState<StructuredOfferInput[]>([]);
  const [captureSource, setCaptureSource] = useState<"json" | "dom" | null>(null);
  const [fallbackRawText, setFallbackRawText] = useState<string>("");
  const [removedKeys, setRemovedKeys] = useState<Set<string>>(() => new Set());
  const [syncedCardIds, setSyncedCardIds] = useState<Set<string>>(() => new Set());
  const [detectedPoints, setDetectedPoints] = useState<DetectedPointsBalance[]>([]);
  const [savedPointsMap, setSavedPointsMap] = useState<Record<string, number>>({});
  const [showPreview, setShowPreview] = useState(false);
  const [previewLimit, setPreviewLimit] = useState(25);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  capturedOffersRef.current = capturedOffers;
  syncedCardIdsRef.current = syncedCardIds;

  useEffect(() => {
    if (!visible) return;
    setSelectedCardId(defaultCardId);
    setAutoMatchedCardName(null);
    setCardHint("");
    setCurrentUrl(initialUrl);
    setCapturedOffers([]);
    setCaptureSource(null);
    setFallbackRawText("");
    setRemovedKeys(new Set());
    setSyncedCardIds(new Set());
    setDetectedPoints([]);
    setSavedPointsMap({});
    setShowPreview(false);
    setPreviewLimit(25);
    setSavedNotice(null);
    setScanMessage(null);
    lastCapturedCardIdRef.current = null;
    activeAccountTokenRef.current = "";
    lastSavedFingerprintRef.current = "";
    manualCardLockRef.current = false;
    manualScanRequestedRef.current = false;
  }, [visible, defaultCardId, initialUrl]);

  useEffect(() => {
    return () => {
      if (autoScanTimerRef.current) {
        clearTimeout(autoScanTimerRef.current);
      }
    };
  }, []);

  const pageKind: AmexPageKind = useMemo(
    () => classifyIssuerUrl(currentUrl, issuer),
    [currentUrl, issuer],
  );
  const selectedCard = useMemo(
    () => orderedCards.find((c) => c.id === selectedCardId) ?? null,
    [orderedCards, selectedCardId],
  );
  const alreadySyncedSelected = Boolean(selectedCardId && syncedCardIds.has(selectedCardId));

  const keptOffers = useMemo(
    () => capturedOffers.filter((o) => !removedKeys.has(structuredOfferKey(o))),
    [capturedOffers, removedKeys],
  );
  const addedCount = useMemo(() => keptOffers.filter((o) => o.added).length, [keptOffers]);
  const availableCount = keptOffers.length - addedCount;

  const unsavedPoints = useMemo(
    () => detectedPoints.filter((p) => savedPointsMap[p.program] !== p.balance),
    [detectedPoints, savedPointsMap],
  );
  const primaryUnsavedPoint = unsavedPoints[0] ?? null;

  const nextUnsyncedCard = useCallback(
    (alreadySynced: Set<string>) => orderedCards.find((c) => !alreadySynced.has(c.id)) ?? null,
    [orderedCards],
  );

  const triggerManualScan = useCallback(() => {
    tapHaptic();
    manualScanRequestedRef.current = true;
    setScanMessage("Scanning page…");
    webViewRef.current?.injectJavaScript(AMEX_CAPTURE_SCRIPT);
  }, []);

  const handleSwitchCard = useCallback(() => {
    tapHaptic();
    setCapturedOffers([]);
    setRemovedKeys(new Set());
    setCaptureSource(null);
    setFallbackRawText("");
    setShowPreview(false);
    setPreviewLimit(25);
    setSavedNotice(null);
    manualCardLockRef.current = false;
    setScanMessage(`Opening ${config.label} card picker…`);
    webViewRef.current?.injectJavaScript(AMEX_SWITCH_CARD_SCRIPT);
  }, [config.label]);

  const handleGoToOffers = useCallback(() => {
    tapHaptic();
    setSavedNotice(null);
    setScanMessage(null);
    webViewRef.current?.injectJavaScript(
      `window.location.href = ${JSON.stringify(config.offersUrl)}; true;`,
    );
  }, [config.offersUrl]);

  const handleGoToDashboard = useCallback(() => {
    tapHaptic();
    setSavedNotice(null);
    setScanMessage("Loading dashboard to check points balance…");
    webViewRef.current?.injectJavaScript(
      `window.location.href = ${JSON.stringify(config.homeUrl)}; true;`,
    );
  }, [config.homeUrl]);

  const handleWebViewMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const parsed = parseAmexBridgeMessage(event.nativeEvent.data, today, issuer);
      if (!parsed) {
        if (manualScanRequestedRef.current) {
          manualScanRequestedRef.current = false;
          setScanMessage("No offers or points detected on this page yet.");
        }
        return;
      }

      if (parsed.kind === "switcher_result") {
        setScanMessage(
          parsed.openedInPlace
            ? `Pick your next ${config.label} card above — offers will load automatically.`
            : `Pick your next card from the ${config.label} dashboard, then tap Offers page.`,
        );
        return;
      }

      if (parsed.kind === "points") {
        setDetectedPoints((prev) => mergeDetectedPoints(prev, parsed.points));
        setScanMessage(null);
        return;
      }

      const incomingToken = parsed.accountToken;
      const switchedByToken =
        Boolean(incomingToken) &&
        Boolean(activeAccountTokenRef.current) &&
        incomingToken !== activeAccountTokenRef.current;

      if (incomingToken) {
        activeAccountTokenRef.current = incomingToken;
      }
      if (parsed.cardHint) {
        setCardHint(parsed.cardHint);
      }

      const detectedCardId = parsed.cardHint
        ? detectCardFromOffersText(parsed.cardHint, orderedCards)
        : null;

      if (switchedByToken) {
        manualCardLockRef.current = false;
      }

      if (detectedCardId && !manualCardLockRef.current) {
        setSelectedCardId(detectedCardId);
        setAutoMatchedCardName(orderedCards.find((c) => c.id === detectedCardId)?.name ?? null);
      } else if (switchedByToken && !detectedCardId && !manualCardLockRef.current) {
        const nextCard = nextUnsyncedCard(syncedCardIdsRef.current);
        if (nextCard) {
          setSelectedCardId(nextCard.id);
        }
        setAutoMatchedCardName(null);
      }

      if (parsed.kind === "card_hint") return;

      if (parsed.points.length > 0) {
        setDetectedPoints((prev) => mergeDetectedPoints(prev, parsed.points));
      }

      const wasManualScan = manualScanRequestedRef.current;
      manualScanRequestedRef.current = false;

      if (parsed.offers.length > 0) {
        const fingerprint = offerBatchFingerprint(parsed.offers, incomingToken);
        if (!wasManualScan && fingerprint === lastSavedFingerprintRef.current) {
          return;
        }

        const switchedByCard =
          detectedCardId !== null &&
          lastCapturedCardIdRef.current !== null &&
          lastCapturedCardIdRef.current !== detectedCardId;
        const switchedCard = switchedByToken || switchedByCard;

        if (detectedCardId) {
          lastCapturedCardIdRef.current = detectedCardId;
        }

        setScanMessage(null);
        setSavedNotice(null);
        setCapturedOffers((prev) =>
          switchedCard ? parsed.offers : mergeCapturedOffers(prev, parsed.offers),
        );
        if (switchedCard) {
          setRemovedKeys(new Set());
        }
        setCaptureSource((prev) => (parsed.source === "json" ? "json" : (prev ?? "dom")));
        setFallbackRawText("");
      } else if (
        parsed.rawText &&
        classifyIssuerUrl(parsed.pageUrl || currentUrl, issuer) === "offers"
      ) {
        setFallbackRawText(parsed.rawText);
        if (capturedOffersRef.current.length === 0) {
          setScanMessage("Captured page text — pick your card below to import.");
        }
      } else if (parsed.points.length > 0) {
        setScanMessage(null);
      }
    },
    [config.label, currentUrl, issuer, nextUnsyncedCard, orderedCards, today],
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
    const kind = classifyIssuerUrl(currentUrl, issuer);
    if (kind === "offers" || kind === "dashboard") {
      autoScanTimerRef.current = setTimeout(() => {
        if (kind === "dashboard" || capturedOffersRef.current.length === 0) {
          webViewRef.current?.injectJavaScript(AMEX_CAPTURE_SCRIPT);
        }
      }, 1800);
    }
  }, [currentUrl, issuer]);

  const markPointsSaved = useCallback((list: DetectedPointsBalance[]) => {
    if (list.length === 0) return;
    setSavedPointsMap((prev) => {
      const next = { ...prev };
      for (const p of list) next[p.program] = p.balance;
      return next;
    });
  }, []);

  const handleSavePointsOnly = useCallback(async () => {
    if (unsavedPoints.length === 0) return;
    tapHaptic();
    const lines = unsavedPoints.map((p) => `${p.program}, ${p.balance}`).join("\n");
    await onAction({ type: "points.importBalances", balances: lines }, "points.importBalances");
    successHaptic();
    markPointsSaved(unsavedPoints);
    const summary = unsavedPoints
      .map((p) => `${shortPointsProgramLabel(p.program)} (${formatInteger(p.balance)} pts)`)
      .join(", ");
    setSavedNotice(`Updated ${summary}.`);
  }, [markPointsSaved, onAction, unsavedPoints]);

  const handleSaveStructured = useCallback(async () => {
    if (keptOffers.length === 0) return;
    tapHaptic();
    const savedCardName = selectedCard?.name ?? "your offers";
    const savedCardId = selectedCardId;
    const count = keptOffers.length;
    const pointsToSave = unsavedPoints.map(({ program, balance }) => ({ program, balance }));
    const batchFingerprint = offerBatchFingerprint(capturedOffers, activeAccountTokenRef.current);
    await onAction(
      {
        type: "offers.syncStructured",
        cardId: savedCardId || undefined,
        cardHint: cardHint || undefined,
        offers: keptOffers,
        pointsBalances: pointsToSave.length > 0 ? pointsToSave : undefined,
        source: config.actionSource,
      },
      "offers.syncStructured",
    );
    successHaptic();
    lastSavedFingerprintRef.current = batchFingerprint;
    manualCardLockRef.current = false;
    markPointsSaved(unsavedPoints);

    const nextSynced = new Set(syncedCardIdsRef.current);
    if (savedCardId) {
      nextSynced.add(savedCardId);
      setSyncedCardIds(nextSynced);
      const nextCard = nextUnsyncedCard(nextSynced);
      if (nextCard) {
        setSelectedCardId(nextCard.id);
        setAutoMatchedCardName(null);
      }
    }

    setCapturedOffers([]);
    setRemovedKeys(new Set());
    setCaptureSource(null);
    setShowPreview(false);
    setPreviewLimit(25);
    const ptsMsg =
      unsavedPoints.length > 0
        ? ` + ${unsavedPoints.map((p) => `${formatInteger(p.balance)} ${shortPointsProgramLabel(p.program)}`).join(", ")}`
        : "";
    setSavedNotice(
      `Synced ${count} offer${count === 1 ? "" : "s"} to ${savedCardName}${ptsMsg}. Tap Switch card below for another card.`,
    );
  }, [
    capturedOffers,
    cardHint,
    config.actionSource,
    keptOffers,
    markPointsSaved,
    nextUnsyncedCard,
    onAction,
    selectedCard?.name,
    selectedCardId,
    unsavedPoints,
  ]);

  const handleSaveFallbackText = useCallback(async () => {
    if (!fallbackRawText.trim()) return;
    tapHaptic();
    const savedCardName = selectedCard?.name ?? "your offers";
    const savedCardId = selectedCardId;
    await onAction(
      {
        type: "offers.paste",
        cardId: savedCardId || undefined,
        text: fallbackRawText,
      },
      "offers.paste",
    );
    if (unsavedPoints.length > 0) {
      const lines = unsavedPoints.map((p) => `${p.program}, ${p.balance}`).join("\n");
      await onAction({ type: "points.importBalances", balances: lines }, "points.importBalances");
      markPointsSaved(unsavedPoints);
    }
    successHaptic();
    manualCardLockRef.current = false;
    if (savedCardId) {
      const nextSynced = new Set(syncedCardIdsRef.current);
      nextSynced.add(savedCardId);
      setSyncedCardIds(nextSynced);
      const nextCard = nextUnsyncedCard(nextSynced);
      if (nextCard) {
        setSelectedCardId(nextCard.id);
        setAutoMatchedCardName(null);
      }
    }
    setFallbackRawText("");
    setScanMessage(null);
    setSavedNotice(
      `Imported page offers to ${savedCardName}. Tap Switch card below to sync another card.`,
    );
  }, [
    fallbackRawText,
    markPointsSaved,
    nextUnsyncedCard,
    onAction,
    selectedCard?.name,
    selectedCardId,
    unsavedPoints,
  ]);

  const saving =
    busyKey === "offers.syncStructured" ||
    busyKey === "offers.paste" ||
    busyKey === "points.importBalances";
  const syncedIssuerCount = issuerCards.filter((c) => syncedCardIds.has(c.id)).length;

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
            accessibilityLabel={`Close ${config.label} sync`}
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
              Sync {config.label}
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
                {syncedIssuerCount > 0 && issuerCards.length > 1
                  ? `${syncedIssuerCount} of ${issuerCards.length} ${config.label} cards synced`
                  : `Direct on ${config.domain}`}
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
            key={`${issuer}:${mode}`}
            ref={webViewRef}
            source={{ uri: initialUrl }}
            injectedJavaScriptBeforeContentLoaded={ISSUER_WEBVIEW_BRIDGE_JS}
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

          {detectedPoints.length > 0 ? (
            <View style={styles.pointsBanner}>
              <View style={styles.pointsBannerLeft}>
                <AppIcon
                  name={unsavedPoints.length > 0 ? "sparkles" : "checkmark.circle.fill"}
                  size={15}
                  color={unsavedPoints.length > 0 ? colors.primary : colors.greenInk}
                  weight="semibold"
                  fallback="✦"
                />
                <Text style={[styles.pointsBannerText, NUM_STYLE]} numberOfLines={1}>
                  {detectedPoints
                    .map(
                      (p) =>
                        `${shortPointsProgramLabel(p.program)} · ${formatInteger(p.balance)} pts`,
                    )
                    .join("  •  ")}
                </Text>
              </View>
              {unsavedPoints.length > 0 && keptOffers.length === 0 ? (
                <Button
                  label="Save points"
                  size="sm"
                  loading={busyKey === "points.importBalances"}
                  onPress={() => void handleSavePointsOnly()}
                />
              ) : unsavedPoints.length === 0 ? (
                <Badge label="Synced" tone="green" />
              ) : (
                <Badge label="Will save" tone="neutral" />
              )}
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
                      {captureSource === "json" ? ` · Live ${config.label} feed` : " · Page scan"}
                    </Text>
                  </View>
                </View>

                <View style={styles.captureTools}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={triggerManualScan}
                    style={({ pressed }) => [styles.miniPill, pressed && styles.pressed]}
                  >
                    <Text style={styles.miniPillText}>Rescan</Text>
                  </Pressable>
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
                    onPress={handleSwitchCard}
                    style={({ pressed }) => [styles.miniPill, pressed && styles.pressed]}
                  >
                    <Text style={styles.miniPillText}>Switch card</Text>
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
                  const synced = syncedCardIds.has(c.id);
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => {
                        tapHaptic();
                        manualCardLockRef.current = true;
                        setSelectedCardId(c.id);
                        setAutoMatchedCardName(null);
                      }}
                      style={[
                        styles.cardChip,
                        synced && !active && styles.cardChipSynced,
                        active && styles.cardChipActive,
                      ]}
                    >
                      <CardSwatch style={c.style} />
                      {synced ? (
                        <AppIcon
                          name="checkmark.circle.fill"
                          size={13}
                          color={colors.greenInk}
                          weight="semibold"
                          fallback="✓"
                        />
                      ) : null}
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
                    manualCardLockRef.current = true;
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

              {alreadySyncedSelected && selectedCard ? (
                <Text style={styles.alreadySyncedNote}>
                  Already synced {selectedCard.name} just now — tap another card chip above if you
                  switched cards in {config.label}.
                </Text>
              ) : autoMatchedCardName ? (
                <Text style={styles.autoMatchNote}>
                  Auto-matched {autoMatchedCardName} from {config.label} page.
                </Text>
              ) : null}

              {showPreview ? (
                <ScrollView style={styles.previewList} showsVerticalScrollIndicator>
                  {keptOffers.slice(0, previewLimit).map((offer) => {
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
                  {keptOffers.length > previewLimit ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        tapHaptic();
                        setPreviewLimit((n) => n + 40);
                      }}
                      style={({ pressed }) => [styles.previewMoreBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.previewMore}>
                        Show more ({keptOffers.length - previewLimit} left)
                      </Text>
                    </Pressable>
                  ) : null}
                </ScrollView>
              ) : null}

              <Button
                label={(() => {
                  const offerPart = `Save ${keptOffers.length} offer${keptOffers.length === 1 ? "" : "s"}`;
                  const ptsPart = primaryUnsavedPoint
                    ? ` + ${formatInteger(primaryUnsavedPoint.balance)} pts`
                    : "";
                  return selectedCard
                    ? `${offerPart}${ptsPart} to ${selectedCard.name}`
                    : `${offerPart}${ptsPart}`;
                })()}
                loading={saving}
                onPress={() => void handleSaveStructured()}
              />
            </View>
          ) : (
            <View style={styles.idleStack}>
              <View style={styles.idleTextCol}>
                <Text style={styles.idleTitle}>
                  {pageKind === "login"
                    ? `Sign in to ${config.fullName}`
                    : pageKind === "dashboard"
                      ? detectedPoints.length > 0
                        ? `${config.label} points detected`
                        : `Signed in to ${config.label}`
                      : syncedCardIds.size > 0
                        ? `Ready for your next ${config.label} card`
                        : `Waiting for ${config.label} Offers`}
                </Text>
                <Text style={styles.idleSubtitle}>
                  {scanMessage ??
                    (pageKind === "login"
                      ? `Your password stays on-device. Offers and points sync automatically once signed in.`
                      : pageKind === "dashboard"
                        ? "Tap Offers page to pull offers, or Scan to grab your points balance."
                        : syncedCardIds.size > 0
                          ? `Tap Switch card for another ${config.label} card, or Dashboard to refresh points.`
                          : "Scroll down to load offers, or tap Scan.")}
                </Text>
              </View>

              {fallbackRawText ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.cardStrip}
                >
                  {orderedCards.map((c) => {
                    const active = selectedCardId === c.id;
                    const synced = syncedCardIds.has(c.id);
                    return (
                      <Pressable
                        key={c.id}
                        onPress={() => {
                          tapHaptic();
                          manualCardLockRef.current = true;
                          setSelectedCardId(c.id);
                          setAutoMatchedCardName(null);
                        }}
                        style={[
                          styles.cardChip,
                          synced && !active && styles.cardChipSynced,
                          active && styles.cardChipActive,
                        ]}
                      >
                        <CardSwatch style={c.style} />
                        {synced ? (
                          <AppIcon
                            name="checkmark.circle.fill"
                            size={13}
                            color={colors.greenInk}
                            weight="semibold"
                            fallback="✓"
                          />
                        ) : null}
                        <Text
                          style={[styles.cardChipText, active && styles.cardChipTextActive]}
                          numberOfLines={1}
                        >
                          {c.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              <View style={styles.idleButtons}>
                {pageKind === "offers" || syncedCardIds.size > 0 ? (
                  <Button
                    label="Switch card"
                    size="sm"
                    icon="creditcard"
                    variant={
                      syncedCardIds.size > 0 && pageKind === "offers" && !fallbackRawText
                        ? "primary"
                        : "secondary"
                    }
                    onPress={handleSwitchCard}
                  />
                ) : null}
                {pageKind !== "offers" ? (
                  <Button
                    label="Offers page"
                    size="sm"
                    icon="tag"
                    variant={mode === "offers" ? "primary" : "secondary"}
                    onPress={handleGoToOffers}
                  />
                ) : detectedPoints.length === 0 ? (
                  <Button
                    label="Points"
                    size="sm"
                    icon="sparkles"
                    variant="secondary"
                    onPress={handleGoToDashboard}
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
                    label="Scan"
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

export const SYNC_ISSUERS: readonly SyncIssuer[] = ["amex", "chase", "capital-one"];

const ISSUER_POINTS_SUMMARY: Record<SyncIssuer, string> = {
  amex: "Membership Rewards & co-brand points",
  chase: "Ultimate Rewards points",
  "capital-one": "Venture miles & rewards",
};

export function SyncIssuerPickerModal({
  visible,
  mode = "offers",
  cards,
  cardChecks,
  onSelect,
  onClose,
}: {
  visible: boolean;
  mode?: "offers" | "points";
  cards: MobileCard[];
  cardChecks?: readonly { cardId: string; stale: boolean }[];
  onSelect: (issuer: SyncIssuer) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const pendingIssuerRef = useRef<SyncIssuer | null>(null);
  const androidTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (androidTimerRef.current) clearTimeout(androidTimerRef.current);
    };
  }, []);

  const issuerRows = useMemo(() => {
    const openCards = cards.filter((c) => !c.closed);
    const checkByCardId = new Map((cardChecks ?? []).map((chk) => [chk.cardId, chk]));
    return SYNC_ISSUERS.map((issuer, baseIndex) => {
      const matched = openCards.filter((c) => isCardForIssuer(c, issuer));
      const checks = matched
        .map((c) => checkByCardId.get(c.id))
        .filter((chk): chk is { cardId: string; stale: boolean } => Boolean(chk));
      const staleCount = checks.filter((chk) => chk.stale).length;
      return {
        issuer,
        baseIndex,
        config: ISSUER_SYNC_CONFIG[issuer],
        cards: matched,
        staleCount,
        hasChecks: checks.length > 0,
      };
    }).sort(
      (a, b) =>
        Number(b.cards.length > 0) - Number(a.cards.length > 0) || a.baseIndex - b.baseIndex,
    );
  }, [cards, cardChecks]);

  const handlePick = useCallback(
    (issuer: SyncIssuer) => {
      tapHaptic();
      if (Platform.OS === "ios") {
        // Wait for iOS UIKit modal dismissal before presenting the WebView pageSheet.
        pendingIssuerRef.current = issuer;
        onClose();
      } else {
        onClose();
        if (androidTimerRef.current) clearTimeout(androidTimerRef.current);
        androidTimerRef.current = setTimeout(() => {
          onSelect(issuer);
        }, 60);
      }
    },
    [onClose, onSelect],
  );

  const handleDismiss = useCallback(() => {
    const next = pendingIssuerRef.current;
    pendingIssuerRef.current = null;
    if (next) {
      onSelect(next);
    }
  }, [onSelect]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onDismiss={handleDismiss}
      onRequestClose={onClose}
    >
      <View style={styles.pickerOverlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close sync menu"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View style={[styles.pickerSheet, { paddingBottom: Math.max(insets.bottom + 16, 24) }]}>
          <View style={styles.pickerGrabber} />
          <View style={styles.pickerHeader}>
            <View style={styles.flexShrink}>
              <Text style={styles.pickerTitle}>
                {mode === "points" ? "Sync points & miles" : "Sync offers & points"}
              </Text>
              <Text style={styles.pickerSubtitle}>
                Choose an issuer to sign in directly on-device.
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={() => {
                tapHaptic();
                onClose();
              }}
              style={({ pressed }) => [styles.pickerCloseBtn, pressed && styles.pressed]}
            >
              <AppIcon name="xmark" size={14} color={colors.muted} weight="semibold" fallback="✕" />
            </Pressable>
          </View>

          <View style={styles.pickerList}>
            {issuerRows.map((row) => {
              const cardCountText =
                row.cards.length > 0
                  ? `${row.cards.length} card${row.cards.length === 1 ? "" : "s"}`
                  : null;
              const detailText =
                mode === "points"
                  ? [cardCountText, ISSUER_POINTS_SUMMARY[row.issuer]].filter(Boolean).join(" · ")
                  : [
                      cardCountText,
                      `Offers & ${shortPointsProgramLabel(row.config.defaultProgram)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ");

              return (
                <Pressable
                  key={row.issuer}
                  accessibilityRole="button"
                  accessibilityLabel={`Sync ${row.config.fullName}`}
                  onPress={() => handlePick(row.issuer)}
                  style={({ pressed }) => [styles.pickerRow, pressed && styles.pressed]}
                >
                  {row.cards.length > 0 ? (
                    <View style={styles.pickerSwatchStack}>
                      {row.cards.slice(0, 3).map((c, idx) => (
                        <View
                          key={c.id}
                          style={[styles.pickerSwatchItem, idx > 0 && styles.pickerSwatchOverlap]}
                        >
                          <CardSwatch style={c.style} />
                        </View>
                      ))}
                    </View>
                  ) : (
                    <View style={styles.pickerIconBox}>
                      <AppIcon
                        name="creditcard"
                        size={16}
                        color={colors.muted}
                        weight="semibold"
                        fallback="💳"
                      />
                    </View>
                  )}

                  <View style={styles.flexShrink}>
                    <View style={styles.pickerRowTitleLine}>
                      <Text style={styles.pickerRowTitle} numberOfLines={1}>
                        {row.config.fullName}
                      </Text>
                      {mode === "offers" && row.hasChecks ? (
                        row.staleCount > 0 ? (
                          <Badge
                            label={
                              row.staleCount === row.cards.length
                                ? "Needs sync"
                                : `${row.staleCount} stale`
                            }
                            tone="amber"
                          />
                        ) : (
                          <Badge label="Up to date" tone="green" />
                        )
                      ) : null}
                    </View>
                    <Text style={styles.pickerRowSub} numberOfLines={1}>
                      {detailText}
                    </Text>
                  </View>

                  <AppIcon
                    name="chevron.right"
                    size={13}
                    color={colors.muted}
                    weight="semibold"
                    fallback="›"
                  />
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

export const AmexSyncModal = IssuerSyncModal;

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
    pointsBanner: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      backgroundColor: COLORS.primarySoft,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    pointsBannerLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      flex: 1,
    },
    pointsBannerText: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.ink,
      flexShrink: 1,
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
      maxWidth: 210,
    },
    cardChipSynced: {
      borderColor: COLORS.greenBorder,
      backgroundColor: COLORS.greenBg,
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
    alreadySyncedNote: {
      fontSize: 12,
      fontWeight: "500",
      color: COLORS.amberInk,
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
    previewMoreBtn: {
      minHeight: 38,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 8,
    },
    previewMore: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.primary,
      textAlign: "center",
    },
    removeBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
    },
    idleStack: {
      gap: 10,
    },
    idleTextCol: {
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
      flexWrap: "wrap",
      alignItems: "center",
      gap: 8,
    },
    flexShrink: {
      flex: 1,
    },
    pressed: {
      opacity: 0.65,
    },
    pickerOverlay: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: "rgba(0, 0, 0, 0.42)",
    },
    pickerSheet: {
      backgroundColor: COLORS.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 18,
      paddingTop: 10,
      gap: 14,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: COLORS.border,
    },
    pickerGrabber: {
      alignSelf: "center",
      width: 36,
      height: 5,
      borderRadius: 999,
      backgroundColor: COLORS.borderStrong,
      opacity: 0.7,
    },
    pickerHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 12,
    },
    pickerTitle: {
      fontSize: 18,
      fontWeight: "700",
      color: COLORS.ink,
      letterSpacing: -0.3,
    },
    pickerSubtitle: {
      fontSize: 13,
      color: COLORS.muted,
      marginTop: 2,
    },
    pickerCloseBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: COLORS.subtle,
      alignItems: "center",
      justifyContent: "center",
    },
    pickerList: {
      gap: 10,
    },
    pickerRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 13,
      borderRadius: 16,
      backgroundColor: COLORS.subtle,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: COLORS.border,
    },
    pickerSwatchStack: {
      flexDirection: "row",
      alignItems: "center",
      minWidth: 42,
    },
    pickerSwatchItem: {
      borderRadius: 4,
      borderWidth: 1,
      borderColor: COLORS.subtle,
    },
    pickerSwatchOverlap: {
      marginLeft: -12,
    },
    pickerIconBox: {
      width: 42,
      height: 28,
      borderRadius: 8,
      backgroundColor: COLORS.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: COLORS.border,
      alignItems: "center",
      justifyContent: "center",
    },
    pickerRowTitleLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flexWrap: "wrap",
    },
    pickerRowTitle: {
      fontSize: 15,
      fontWeight: "600",
      color: COLORS.ink,
    },
    pickerRowSub: {
      fontSize: 12,
      color: COLORS.muted,
      marginTop: 2,
    },
  });
