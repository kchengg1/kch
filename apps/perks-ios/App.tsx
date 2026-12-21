import React, { startTransition, useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Button,
  FloatingToast,
  getTabBarBottomOffset,
  TabBar,
  TabBarClearanceProvider,
  useTheme,
  useThemedStyles,
  type ThemeColors,
  type ToastBanner,
} from "./src/components/ui";
import { ThemeProvider } from "./src/lib/theme";
import {
  ApiError,
  fetchBootstrap,
  postMobileAction,
  signInWithEmail,
  signOutSession,
  signUpWithEmail,
} from "./src/lib/api";
import {
  clearBiometricCredentials,
  disableBiometricLock,
  enableBiometricLock,
  getBiometricLabel,
  getBiometricLockEnabled,
  getBiometricMeta,
  isBiometricSupported,
  readBiometricCredentials,
  saveBiometricCredentials,
  shouldLockOnAppStateChange,
  unlockWithBiometrics,
  type BiometricCredentialsMeta,
  type BiometricReadResult,
  type BiometricSignInOutcome,
} from "./src/lib/biometrics";
import { successHaptic } from "./src/lib/haptics";
import {
  clearStoredPushToken,
  configureNotificationPresentation,
  extractQuickActionCredit,
  getExistingExpoPushTokenIfGranted,
  getPushPermissionStatus,
  isWrappedCollapsed,
  MARK_CREDIT_USED_ACTION_ID,
  nextWrappedPref,
  parseDeepLinkUrl,
  requestAndGetExpoPushToken,
  shouldShowPushOptInBanner,
  subscribeToNotificationResponses,
  syncAppBadgeCount,
  type DeepLinkTarget,
  type PushPermissionStatus,
} from "./src/lib/notifications";
import {
  getDefaultServerUrl,
  getPushOptInDismissedAt,
  getStoredExpoPushToken,
  getStoredServerUrl,
  getStoredToken,
  getWrappedDismissedMonth,
  setPushOptInDismissedAt,
  setStoredServerUrl,
  setStoredToken,
  setWrappedDismissedMonth,
} from "./src/lib/storage";
import { syncWidgetSnapshot } from "./src/lib/widget-sync";
import { AuthScreen } from "./src/screens/AuthScreen";
import { BiometricLockScreen } from "./src/screens/BiometricLockScreen";
import { CardDetailModal } from "./src/screens/CardDetailModal";
import { CardsScreen } from "./src/screens/CardsScreen";
import { CatchUpModal } from "./src/screens/CatchUpModal";
import { InsightsScreen } from "./src/screens/InsightsScreen";
import { NewsModal } from "./src/screens/NewsModal";
import { NotificationsModal } from "./src/screens/NotificationsModal";
import { OverviewScreen } from "./src/screens/OverviewScreen";
import { SettingsModal } from "./src/screens/SettingsModal";
import { YearEndModal, type YearEndTab } from "./src/screens/YearEndModal";
import type {
  CardsSubTabKey,
  InsightsSubTabKey,
  MobileActionPayload,
  MobileActionResponse,
  MobileBootstrap,
  TabKey,
} from "./src/types";

const INITIAL_MOUNTED_TABS: Record<TabKey, boolean> = {
  today: true,
  wallet: false,
  insights: false,
};

const TabPane = React.memo(
  function TabPane({
    active,
    mounted,
    children,
  }: {
    active: boolean;
    mounted: boolean;
    children: React.ReactNode;
  }) {
    const styles = useThemedStyles(makeStyles);
    if (!mounted && !active) return null;
    return (
      <View
        style={active ? styles.tabPaneActive : styles.tabPaneHidden}
        pointerEvents={active ? "auto" : "none"}
        accessibilityElementsHidden={!active}
        importantForAccessibility={active ? "auto" : "no-hide-descendants"}
      >
        {children}
      </View>
    );
  },
  (prev, next) => {
    // Freeze hidden tabs while inactive so background tabs never re-render during
    // tab switches or mutations; they catch up immediately once re-activated.
    if (!prev.active && !next.active && prev.mounted === next.mounted) {
      return true;
    }
    return false;
  },
);

function PerksShell() {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [initializing, setInitializing] = useState(true);
  const [serverUrl, setServerUrl] = useState<string>(getDefaultServerUrl());
  const [token, setToken] = useState<string | null>(null);
  const [bootstrap, setBootstrap] = useState<MobileBootstrap | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<ToastBanner | null>(null);

  const [biometricsSupported, setBiometricsSupported] = useState<boolean>(() =>
    isBiometricSupported(),
  );
  const [biometricMeta, setBiometricMeta] = useState<BiometricCredentialsMeta | null>(null);
  const [biometricLockEnabled, setBiometricLockEnabled] = useState(false);
  const [appLocked, setAppLocked] = useState(false);
  const [autoPromptBiometrics, setAutoPromptBiometrics] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>("today");
  const [cardsSubTab, setCardsSubTab] = useState<CardsSubTabKey>("cards");
  const [insightsSubTab, setInsightsSubTab] = useState<InsightsSubTabKey>("summary");
  const [pointsSubTab, setPointsSubTab] = useState<"balances" | "certificates">("balances");
  const [shareTemplateKey, setShareTemplateKey] = useState<string | null>(null);
  const [mountedTabs, setMountedTabs] = useState<Record<TabKey, boolean>>(INITIAL_MOUNTED_TABS);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [catchUpOpen, setCatchUpOpen] = useState(false);
  const [catchUpCardId, setCatchUpCardId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [yearEndOpen, setYearEndOpen] = useState(false);
  const [yearEndTab, setYearEndTab] = useState<YearEndTab>("expiring");
  const [newsOpen, setNewsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [pushPermissionStatus, setPushPermissionStatus] =
    useState<PushPermissionStatus>("undetermined");
  const [pushOptInDismissedAt, setPushOptInDismissedAtState] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [wrappedDismissedMonth, setWrappedDismissedMonthState] = useState<string | null>(null);

  const tokenRef = useRef<string | null>(null);
  const serverRef = useRef<string>(serverUrl);
  const bootstrapRef = useRef<MobileBootstrap | null>(null);
  const pendingDeepLinkRef = useRef<DeepLinkTarget | null>(null);
  const silentPushSyncedRef = useRef(false);
  const biometricMetaRef = useRef<BiometricCredentialsMeta | null>(null);
  const biometricLockEnabledRef = useRef(false);
  const appLockedRef = useRef(false);
  const biometricPromptInFlightRef = useRef(false);

  tokenRef.current = token;
  serverRef.current = serverUrl;
  bootstrapRef.current = bootstrap;
  biometricMetaRef.current = biometricMeta;
  biometricLockEnabledRef.current = biometricLockEnabled;
  appLockedRef.current = appLocked;

  const handleTabChange = useCallback((nextTab: TabKey) => {
    startTransition(() => {
      setActiveTab(nextTab);
      setMountedTabs((prev) => (prev[nextTab] ? prev : { ...prev, [nextTab]: true }));
    });
  }, []);

  const handleCardsSubTabChange = useCallback((nextSubTab: CardsSubTabKey) => {
    startTransition(() => {
      setCardsSubTab(nextSubTab);
      if (nextSubTab !== "bonuses") {
        setShareTemplateKey(null);
      }
    });
  }, []);

  const handleInsightsSubTabChange = useCallback((nextSubTab: InsightsSubTabKey) => {
    startTransition(() => {
      setInsightsSubTab(nextSubTab);
    });
  }, []);

  const handlePointsSubTabChange = useCallback((nextSubTab: "balances" | "certificates") => {
    startTransition(() => {
      setPointsSubTab(nextSubTab);
    });
  }, []);

  const handleOpenReferrals = useCallback(
    (templateKey?: string) => {
      setShareTemplateKey(templateKey ?? null);
      setCardsSubTab("bonuses");
      handleTabChange("wallet");
    },
    [handleTabChange],
  );

  const handleOpenWhichCard = useCallback(() => {
    setCardsSubTab("pick");
    handleTabChange("wallet");
  }, [handleTabChange]);

  const handleOpenOffers = useCallback(() => {
    setCardsSubTab("offers");
    handleTabChange("wallet");
  }, [handleTabChange]);

  const handleOpenCertificates = useCallback(() => {
    setPointsSubTab("certificates");
    setInsightsSubTab("points");
    handleTabChange("insights");
  }, [handleTabChange]);

  const handleOpenCard = useCallback((cardId: string) => {
    setSelectedCardId(cardId);
  }, []);

  const handleCloseCard = useCallback(() => {
    setSelectedCardId(null);
  }, []);

  const handleOpenCatchUp = useCallback((cardId?: string) => {
    setCatchUpCardId(typeof cardId === "string" ? cardId : null);
    setCatchUpOpen(true);
  }, []);

  const handleCloseCatchUp = useCallback(() => {
    setCatchUpOpen(false);
    setCatchUpCardId(null);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setSettingsOpen(true);
  }, []);

  const handleCloseSettings = useCallback(() => {
    setSettingsOpen(false);
  }, []);

  const handleOpenYearEnd = useCallback((initialTab: YearEndTab = "expiring") => {
    setYearEndTab(initialTab);
    setYearEndOpen(true);
  }, []);

  const handleCloseYearEnd = useCallback(() => {
    setYearEndOpen(false);
  }, []);

  const handleYearEndOpenCard = useCallback((id: string) => {
    setYearEndOpen(false);
    setSelectedCardId(id);
  }, []);

  const handleOpenNews = useCallback(() => {
    setNewsOpen(true);
  }, []);

  const handleCloseNews = useCallback(() => {
    setNewsOpen(false);
  }, []);

  const handleNewsOpenCard = useCallback((id: string) => {
    setNewsOpen(false);
    setSelectedCardId(id);
  }, []);

  const handleOpenNotifications = useCallback(() => {
    setNotificationsOpen(true);
  }, []);

  const handleCloseNotifications = useCallback(() => {
    setNotificationsOpen(false);
  }, []);

  const applyDeepLinkTarget = useCallback(
    (target: DeepLinkTarget) => {
      setNotificationsOpen(false);
      setSettingsOpen(false);
      setNewsOpen(false);
      setYearEndOpen(false);
      setCatchUpOpen(false);
      setSelectedCardId(null);

      switch (target.kind) {
        case "card": {
          const cards = bootstrapRef.current?.cards ?? [];
          if (cards.some((c) => c.id === target.cardId)) {
            setSelectedCardId(target.cardId);
          } else {
            setCardsSubTab("cards");
            handleTabChange("wallet");
          }
          break;
        }
        case "tab":
          handleTabChange(target.tab);
          break;
        case "offers":
          handleOpenOffers();
          break;
        case "points":
          setPointsSubTab("balances");
          setInsightsSubTab("points");
          handleTabChange("insights");
          break;
        case "people":
          setInsightsSubTab("people");
          handleTabChange("insights");
          break;
        case "pick":
          handleOpenWhichCard();
          break;
        case "referrals":
          handleOpenReferrals();
          break;
        case "certificates":
          handleOpenCertificates();
          break;
        case "catchUp":
          handleOpenCatchUp(target.cardId);
          break;
        case "news":
          setNewsOpen(true);
          break;
        case "settings":
          setSettingsOpen(true);
          break;
        case "notifications":
          setNotificationsOpen(true);
          break;
        case "yearEnd":
          handleOpenYearEnd(target.tab ?? "expiring");
          break;
      }
    },
    [
      handleOpenCatchUp,
      handleOpenCertificates,
      handleOpenReferrals,
      handleOpenWhichCard,
      handleOpenYearEnd,
      handleTabChange,
    ],
  );

  const handleNavigateDeepLink = useCallback(
    (rawUrl: string | null | undefined) => {
      const target = parseDeepLinkUrl(rawUrl);
      if (!target) return;
      if (!bootstrapRef.current || appLockedRef.current) {
        pendingDeepLinkRef.current = target;
        return;
      }
      applyDeepLinkTarget(target);
    },
    [applyDeepLinkTarget],
  );

  const handleYearEndOpenReferrals = useCallback(() => {
    setYearEndOpen(false);
    handleOpenReferrals();
  }, [handleOpenReferrals]);

  const loadSnapshot = useCallback(async (baseUrl: string, authToken: string) => {
    const snap = await fetchBootstrap({ baseUrl, token: authToken });
    setBootstrap(snap);
    setBootError(null);
  }, []);

  const handleSessionExpired = useCallback(async () => {
    await setStoredToken(null);
    const supported = isBiometricSupported();
    const hasSavedBiometrics = supported && biometricMetaRef.current !== null;
    setBiometricsSupported(supported);
    setAppLocked(false);
    setToken(null);
    setBootstrap(null);
    setAutoPromptBiometrics(hasSavedBiometrics);
    setSessionNotice(
      hasSavedBiometrics
        ? `Your session expired. Sign in with ${getBiometricLabel()} to continue.`
        : "Your session expired. Please sign in again.",
    );
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [
          savedUrl,
          savedToken,
          savedMeta,
          savedLockEnabled,
          savedPushDismissed,
          savedWrappedMonth,
          permStatus,
        ] = await Promise.all([
          getStoredServerUrl(),
          getStoredToken(),
          getBiometricMeta(),
          getBiometricLockEnabled(),
          getPushOptInDismissedAt(),
          getWrappedDismissedMonth(),
          getPushPermissionStatus(),
        ]);
        if (!active) return;
        void configureNotificationPresentation();
        const supported = isBiometricSupported();
        setServerUrl(savedUrl);
        setBiometricsSupported(supported);
        setBiometricMeta(savedMeta);
        setBiometricLockEnabled(savedLockEnabled);
        setPushOptInDismissedAtState(savedPushDismissed);
        setWrappedDismissedMonthState(savedWrappedMonth);
        setPushPermissionStatus(permStatus);

        if (savedToken) {
          if (supported && savedLockEnabled) {
            setAppLocked(true);
          }
          setToken(savedToken);
          try {
            await loadSnapshot(savedUrl, savedToken);
          } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
              await setStoredToken(null);
              if (active) {
                const canUseFaceId = supported && savedMeta !== null;
                setAppLocked(false);
                setToken(null);
                setAutoPromptBiometrics(canUseFaceId);
                setSessionNotice(
                  canUseFaceId
                    ? `Your session expired. Sign in with ${getBiometricLabel()} to continue.`
                    : "Your session expired. Please sign in again.",
                );
              }
            } else if (active) {
              setBootError(err instanceof Error ? err.message : "Could not reach server.");
            }
          }
        } else {
          setAutoPromptBiometrics(supported && savedMeta !== null);
        }
      } finally {
        if (active) setInitializing(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadSnapshot]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      const supported = isBiometricSupported();
      if (
        shouldLockOnAppStateChange(state, {
          signedIn: Boolean(tokenRef.current),
          lockEnabled: biometricLockEnabledRef.current && supported,
        })
      ) {
        setAppLocked(true);
        return;
      }
      if (state === "active") {
        setBiometricsSupported(supported);
        void getPushPermissionStatus().then((status) => setPushPermissionStatus(status));
        if (tokenRef.current && !appLockedRef.current) {
          void loadSnapshot(serverRef.current, tokenRef.current).catch(() => undefined);
        }
      }
    });
    return () => sub.remove();
  }, [loadSnapshot]);

  // Pre-mount remaining tabs in gentle staggered slices on iOS after Today finishes painting.
  // On Android, lazy-mounting on first tap avoids startup JS stalls and keeps hidden view trees lean.
  const hasBootstrap = bootstrap !== null && !appLocked;
  useEffect(() => {
    if (!hasBootstrap || Platform.OS === "android") return;
    let cancelled = false;
    const queue: TabKey[] = ["wallet", "insights"];
    const timers: ReturnType<typeof setTimeout>[] = [];
    const rafId = requestAnimationFrame(() => {
      if (cancelled) return;
      queue.forEach((tab, idx) => {
        timers.push(
          setTimeout(
            () => {
              if (!cancelled) {
                setMountedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
              }
            },
            250 * (idx + 1),
          ),
        );
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      for (const timer of timers) clearTimeout(timer);
    };
  }, [hasBootstrap]);

  useEffect(() => {
    if (!banner || banner.tone !== "info") return;
    const ms = banner.actionLabel ? 4600 : 3200;
    const timer = setTimeout(() => setBanner(null), ms);
    return () => clearTimeout(timer);
  }, [banner]);

  const handleRefresh = useCallback(async () => {
    const activeToken = tokenRef.current;
    if (!activeToken) return;
    setRefreshing(true);
    try {
      await loadSnapshot(serverRef.current, activeToken);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await handleSessionExpired();
      } else {
        setBanner({
          text: err instanceof Error ? err.message : "Could not refresh.",
          tone: "error",
        });
      }
    } finally {
      setRefreshing(false);
    }
  }, [handleSessionExpired, loadSnapshot]);

  const triggerRefresh = useCallback(() => {
    void handleRefresh();
  }, [handleRefresh]);

  const handleRunRawAction = useCallback(
    async (payload: MobileActionPayload, key: string): Promise<MobileActionResponse> => {
      const activeToken = tokenRef.current;
      if (!activeToken) {
        throw new Error("Not signed in.");
      }
      setBusyKey(key);
      setBanner(null);
      try {
        const res = await postMobileAction({
          baseUrl: serverRef.current,
          token: activeToken,
          payload,
        });
        if (res.bootstrap) {
          setBootstrap(res.bootstrap);
        }
        if (payload.type === "usage.markUsed") {
          setBanner({
            text: res.message || "Marked credit used",
            tone: "info",
            actionLabel: "Undo",
            onAction: () => {
              setBanner(null);
              void postMobileAction({
                baseUrl: serverRef.current,
                token: activeToken,
                payload: {
                  type: "usage.clearUsed",
                  benefitId: payload.benefitId,
                  periodKey: payload.periodKey,
                },
              })
                .then((undoRes) => {
                  if (undoRes.bootstrap) setBootstrap(undoRes.bootstrap);
                  setBanner({ text: "Undid credit check-off", tone: "info" });
                })
                .catch(() => {
                  setBanner({ text: "Could not undo change.", tone: "error" });
                });
            },
          });
        } else if (res.message) {
          setBanner({ text: res.message, tone: "info" });
        }
        successHaptic();
        return res;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await handleSessionExpired();
        } else {
          setBanner({
            text: err instanceof Error ? err.message : "Could not save change.",
            tone: "error",
          });
        }
        throw err;
      } finally {
        setBusyKey(null);
      }
    },
    [handleSessionExpired],
  );

  const handleAction = useCallback(
    async (payload: MobileActionPayload, key: string): Promise<void> => {
      try {
        await handleRunRawAction(payload, key);
      } catch {
        // Error surfaced via banner
      }
    },
    [handleRunRawAction],
  );

  const handleActionReturningCardId = useCallback(
    async (payload: MobileActionPayload, key: string): Promise<string | undefined> => {
      try {
        const res = await handleRunRawAction(payload, key);
        return res.cardId;
      } catch {
        return undefined;
      }
    },
    [handleRunRawAction],
  );

  const handleSignOut = useCallback(async () => {
    const activeToken = tokenRef.current;
    const activeServerUrl = serverRef.current;
    setSettingsOpen(false);
    setNotificationsOpen(false);
    setSelectedCardId(null);
    setCatchUpOpen(false);
    setYearEndOpen(false);
    setAppLocked(false);
    setAutoPromptBiometrics(false);
    setSessionNotice(null);
    setActiveTab("today");
    setCardsSubTab("cards");
    setInsightsSubTab("summary");
    setShareTemplateKey(null);
    setMountedTabs(INITIAL_MOUNTED_TABS);
    silentPushSyncedRef.current = false;
    const prevPushToken = await clearStoredPushToken();
    if (activeToken && prevPushToken) {
      await postMobileAction({
        baseUrl: activeServerUrl,
        token: activeToken,
        payload: { type: "notifications.unregisterPushToken", token: prevPushToken },
      }).catch(() => undefined);
    }
    void syncAppBadgeCount(0);
    await setStoredToken(null);
    setToken(null);
    setBootstrap(null);
    if (activeToken) {
      await signOutSession({ baseUrl: activeServerUrl, token: activeToken });
    }
  }, []);

  const handleEnablePushNotifications = useCallback(async (): Promise<{
    ok: boolean;
    message?: string;
  }> => {
    if (pushBusy) return { ok: false };
    setPushBusy(true);
    try {
      const result = await requestAndGetExpoPushToken();
      if (!result.ok) {
        setPushPermissionStatus(result.status);
        setBanner({ text: result.message, tone: "error" });
        return { ok: false, message: result.message };
      }
      setPushPermissionStatus("granted");
      await handleRunRawAction(
        {
          type: "notifications.registerPushToken",
          token: result.token,
          platform: result.platform,
          deviceName: result.deviceName ?? undefined,
        },
        "notifications.registerPushToken",
      );
      await setPushOptInDismissedAt(null);
      setPushOptInDismissedAtState(null);
      return { ok: true, message: "Push notifications enabled on this device." };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not enable push notifications.";
      return { ok: false, message };
    } finally {
      setPushBusy(false);
    }
  }, [handleRunRawAction, pushBusy]);

  const handleDisablePushNotifications = useCallback(async (): Promise<{
    ok: boolean;
    message?: string;
  }> => {
    if (pushBusy) return { ok: false };
    setPushBusy(true);
    try {
      const existing = await getStoredExpoPushToken();
      const tokenToRemove = existing ?? (await getExistingExpoPushTokenIfGranted())?.token ?? null;
      await clearStoredPushToken();
      if (tokenToRemove) {
        await handleRunRawAction(
          { type: "notifications.unregisterPushToken", token: tokenToRemove },
          "notifications.unregisterPushToken",
        );
      }
      return { ok: true, message: "Push notifications disabled on this device." };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not disable push notifications.";
      return { ok: false, message };
    } finally {
      setPushBusy(false);
    }
  }, [handleRunRawAction, pushBusy]);

  const handleDismissPushOptIn = useCallback(() => {
    const nowIso = new Date().toISOString();
    setPushOptInDismissedAtState(nowIso);
    void setPushOptInDismissedAt(nowIso);
  }, []);

  const handleToggleWrapped = useCallback(() => {
    const snap = bootstrapRef.current;
    const monthKey = snap?.engagement.monthlyRecap?.monthKey ?? null;
    if (!snap || !monthKey) return;
    setWrappedDismissedMonthState((curr) => {
      const currentlyCollapsed = isWrappedCollapsed(snap.today, monthKey, curr);
      const next = nextWrappedPref(monthKey, currentlyCollapsed);
      void setWrappedDismissedMonth(next);
      return next;
    });
  }, []);

  // Sync app icon badge count & iOS WidgetKit snapshot whenever bootstrap updates
  useEffect(() => {
    if (!bootstrap) return;
    void syncAppBadgeCount(bootstrap.notifications.unreadCount);
    syncWidgetSnapshot(bootstrap);
  }, [bootstrap]);

  // Flush any queued deep link once bootstrap is loaded and app is unlocked
  useEffect(() => {
    if (!bootstrap || appLocked) return;
    const pending = pendingDeepLinkRef.current;
    if (pending) {
      pendingDeepLinkRef.current = null;
      applyDeepLinkTarget(pending);
    }
  }, [appLocked, applyDeepLinkTarget, bootstrap]);

  // Silently sync Expo push token when OS permission is already granted (never prompt cold)
  useEffect(() => {
    if (!bootstrap || !token || appLocked || silentPushSyncedRef.current) return;
    if (pushPermissionStatus !== "granted") return;
    silentPushSyncedRef.current = true;
    void getExistingExpoPushTokenIfGranted().then((existing) => {
      if (!existing || !tokenRef.current) return;
      if (bootstrapRef.current?.notifications.mobilePushRegistered) return;
      void postMobileAction({
        baseUrl: serverRef.current,
        token: tokenRef.current,
        payload: {
          type: "notifications.registerPushToken",
          token: existing.token,
          platform: existing.platform,
          deviceName: existing.deviceName ?? undefined,
        },
      })
        .then((res) => {
          if (res.bootstrap) setBootstrap(res.bootstrap);
        })
        .catch(() => undefined);
    });
  }, [appLocked, bootstrap, pushPermissionStatus, token]);

  // Handle notification taps & Lock-Screen MARK_CREDIT_USED quick action
  useEffect(() => {
    return subscribeToNotificationResponses(({ actionIdentifier, data }) => {
      if (actionIdentifier === MARK_CREDIT_USED_ACTION_ID) {
        const credit = extractQuickActionCredit(data);
        if (credit && tokenRef.current) {
          void handleAction(
            {
              type: "usage.markUsed",
              benefitId: credit.benefitId,
              periodKey: credit.periodKey,
            },
            `push.markUsed:${credit.benefitId}:${credit.periodKey}`,
          );
        }
        return;
      }

      const notifId = typeof data.notificationId === "string" ? data.notificationId : null;
      if (notifId && tokenRef.current) {
        void postMobileAction({
          baseUrl: serverRef.current,
          token: tokenRef.current,
          payload: { type: "notifications.markRead", id: notifId },
        })
          .then((res) => {
            if (res.bootstrap) setBootstrap(res.bootstrap);
          })
          .catch(() => undefined);
      }

      const url = typeof data.url === "string" ? data.url : null;
      if (url) {
        handleNavigateDeepLink(url);
      }
    });
  }, [handleAction, handleNavigateDeepLink]);

  // Handle incoming perks:// deep links (e.g. from iOS Home Screen / Lock Screen Widget)
  useEffect(() => {
    void Linking.getInitialURL()
      .then((initialUrl) => {
        if (initialUrl) handleNavigateDeepLink(initialUrl);
      })
      .catch(() => undefined);

    const sub = Linking.addEventListener("url", (event) => {
      if (event.url) handleNavigateDeepLink(event.url);
    });
    return () => sub.remove();
  }, [handleNavigateDeepLink]);

  const handleBiometricSignIn = useCallback(async (): Promise<BiometricSignInOutcome> => {
    if (biometricPromptInFlightRef.current) {
      return { status: "canceled" };
    }
    biometricPromptInFlightRef.current = true;
    const previousEmail = biometricMetaRef.current?.email;
    try {
      const readRes = await readBiometricCredentials();
      if (readRes.status === "canceled") {
        return { status: "canceled" };
      }
      if (readRes.status === "empty") {
        setBiometricMeta(null);
        return { status: "empty", email: previousEmail };
      }
      if (readRes.status === "unavailable") {
        return { status: "error", message: readRes.message };
      }

      const creds = readRes.value;
      try {
        const { token: newToken } = await signInWithEmail({
          baseUrl: creds.serverUrl,
          email: creds.email,
          password: creds.password,
        });
        await Promise.all([setStoredServerUrl(creds.serverUrl), setStoredToken(newToken)]);
        setServerUrl(creds.serverUrl);
        setSessionNotice(null);
        setAppLocked(false);
        setToken(newToken);
        await loadSnapshot(creds.serverUrl, newToken);
        successHaptic();
        return { status: "ok" };
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 400)) {
          return {
            status: "invalid_credentials",
            email: creds.email,
            message: err.message,
          };
        }
        return {
          status: "error",
          message: err instanceof Error ? err.message : "Could not sign in to Perks.",
        };
      }
    } finally {
      biometricPromptInFlightRef.current = false;
    }
  }, [loadSnapshot]);

  const handleUnlockWithBiometrics = useCallback(async (): Promise<BiometricReadResult<true>> => {
    if (biometricPromptInFlightRef.current) {
      return { status: "canceled" };
    }
    biometricPromptInFlightRef.current = true;
    try {
      const res = await unlockWithBiometrics();
      if (res.status === "ok") {
        setAppLocked(false);
        successHaptic();
        if (tokenRef.current) {
          void loadSnapshot(serverRef.current, tokenRef.current).catch(() => undefined);
        }
      } else if (res.status === "empty") {
        // Biometrics changed on the device and invalidated the lock sentinel — sign out cleanly
        // so the user is never permanently locked out of Perks.
        await disableBiometricLock();
        setBiometricLockEnabled(false);
        await handleSignOut();
        setSessionNotice(
          `${getBiometricLabel()} settings changed on this device. Please sign in again.`,
        );
      }
      return res;
    } finally {
      biometricPromptInFlightRef.current = false;
    }
  }, [handleSignOut, loadSnapshot]);

  const handleEnableBiometricSignIn = useCallback(
    async (password: string): Promise<void> => {
      const email = bootstrap?.user.email;
      if (!email) {
        throw new Error("Could not determine your account email.");
      }
      const activeUrl = serverRef.current;
      const { token: refreshedToken } = await signInWithEmail({
        baseUrl: activeUrl,
        email,
        password,
      });
      const savedMeta = await saveBiometricCredentials({
        email,
        password,
        serverUrl: activeUrl,
      });
      await setStoredToken(refreshedToken);
      setToken(refreshedToken);
      setBiometricMeta(savedMeta);
      successHaptic();
    },
    [bootstrap?.user.email],
  );

  const handleDisableBiometricSignIn = useCallback(async (): Promise<void> => {
    await clearBiometricCredentials();
    setBiometricMeta(null);
  }, []);

  const handleToggleBiometricLock = useCallback(
    async (enabled: boolean): Promise<{ ok: boolean; message?: string }> => {
      const label = getBiometricLabel();
      if (!enabled) {
        await disableBiometricLock();
        setBiometricLockEnabled(false);
        return { ok: true, message: `${label} app lock turned off.` };
      }
      if (biometricPromptInFlightRef.current) {
        return { ok: false };
      }
      biometricPromptInFlightRef.current = true;
      try {
        const res = await enableBiometricLock();
        if (res.status === "ok") {
          setBiometricLockEnabled(true);
          successHaptic();
          return { ok: true, message: `${label} app lock enabled.` };
        }
        if (res.status === "canceled") {
          return { ok: false };
        }
        return {
          ok: false,
          message:
            res.status === "unavailable"
              ? res.message
              : `Could not enable ${label} lock on this device.`,
        };
      } finally {
        biometricPromptInFlightRef.current = false;
      }
    },
    [],
  );

  if (initializing) {
    return (
      <View style={[styles.centered, { paddingTop: insets.top }]}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!token) {
    return (
      <View style={[styles.flex, { paddingTop: insets.top }]}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <AuthScreen
          initialServerUrl={serverUrl}
          defaultServerUrl={getDefaultServerUrl()}
          biometricsSupported={biometricsSupported}
          biometricMeta={biometricMeta}
          autoPromptBiometrics={autoPromptBiometrics}
          sessionNotice={sessionNotice}
          onSaveServerUrl={async (nextUrl) => {
            const saved = await setStoredServerUrl(nextUrl);
            setServerUrl(saved);
            return saved;
          }}
          onBiometricSignIn={handleBiometricSignIn}
          onSignIn={async (email, password, chosenUrl, saveForBiometrics) => {
            const { token: newToken } = await signInWithEmail({
              baseUrl: chosenUrl,
              email,
              password,
            });
            await setStoredToken(newToken);
            if (saveForBiometrics && isBiometricSupported()) {
              try {
                const savedMeta = await saveBiometricCredentials({
                  email,
                  password,
                  serverUrl: chosenUrl,
                });
                setBiometricMeta(savedMeta);
              } catch {
                // Never block sign-in if saving biometric credentials fails
              }
            }
            setServerUrl(chosenUrl);
            setSessionNotice(null);
            setAppLocked(false);
            setToken(newToken);
            await loadSnapshot(chosenUrl, newToken);
            successHaptic();
          }}
          onSignUp={async (name, email, password, chosenUrl, saveForBiometrics) => {
            const { token: newToken } = await signUpWithEmail({
              baseUrl: chosenUrl,
              name,
              email,
              password,
            });
            await setStoredToken(newToken);
            if (saveForBiometrics && isBiometricSupported()) {
              try {
                const savedMeta = await saveBiometricCredentials({
                  email,
                  password,
                  serverUrl: chosenUrl,
                });
                setBiometricMeta(savedMeta);
              } catch {
                // Never block account creation if saving biometric credentials fails
              }
            }
            setServerUrl(chosenUrl);
            setSessionNotice(null);
            setAppLocked(false);
            setToken(newToken);
            await loadSnapshot(chosenUrl, newToken);
            successHaptic();
          }}
        />
      </View>
    );
  }

  if (appLocked) {
    return (
      <View style={[styles.flex, { paddingTop: insets.top }]}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <BiometricLockScreen
          email={bootstrap?.user.email ?? biometricMeta?.email ?? null}
          onUnlock={handleUnlockWithBiometrics}
          onSignOut={handleSignOut}
        />
      </View>
    );
  }

  if (!bootstrap) {
    return (
      <View style={[styles.centered, { paddingTop: insets.top, paddingHorizontal: 24 }]}>
        <StatusBar style={isDark ? "light" : "dark"} />
        {bootError ? (
          <>
            <Text style={styles.errorHeading}>Could not connect to Perks</Text>
            <Text style={styles.errorDetail}>{bootError}</Text>
            <View style={styles.retryRow}>
              <Button label="Retry" onPress={triggerRefresh} loading={refreshing} />
              <Button label="Sign out" variant="secondary" onPress={() => void handleSignOut()} />
            </View>
          </>
        ) : (
          <ActivityIndicator size="large" color={colors.primary} />
        )}
      </View>
    );
  }

  const selectedCard = selectedCardId
    ? (bootstrap.cards.find((c) => c.id === selectedCardId) ?? null)
    : null;
  const tabBarClearance = getTabBarBottomOffset(insets.bottom) + 70;
  const openCardCount = bootstrap.cards.filter((c) => !c.closed).length;
  const showPushOptIn = shouldShowPushOptInBanner({
    openCardCount,
    hasRegisteredDevice: bootstrap.notifications.mobilePushRegistered,
    permissionStatus: pushPermissionStatus,
    dismissedAtIso: pushOptInDismissedAt,
  });
  const wrappedCollapsed = bootstrap.engagement.monthlyRecap
    ? isWrappedCollapsed(
        bootstrap.today,
        bootstrap.engagement.monthlyRecap.monthKey,
        wrappedDismissedMonth,
      )
    : false;

  return (
    <TabBarClearanceProvider value={tabBarClearance}>
      <View style={[styles.flex, { paddingTop: insets.top }]}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <FloatingToast banner={banner} topOffset={insets.top} onDismiss={() => setBanner(null)} />

        <View style={styles.tabHost}>
          <TabPane active={activeTab === "today"} mounted={mountedTabs.today}>
            <OverviewScreen
              data={bootstrap}
              refreshing={activeTab === "today" && refreshing}
              busyKey={activeTab === "today" ? busyKey : null}
              onRefresh={triggerRefresh}
              onAction={handleAction}
              onOpenCard={handleOpenCard}
              onOpenCatchUp={handleOpenCatchUp}
              onOpenNotifications={handleOpenNotifications}
              onOpenSettings={handleOpenSettings}
              onOpenYearEnd={handleOpenYearEnd}
              onOpenNews={handleOpenNews}
              onOpenReferrals={handleOpenReferrals}
              onOpenWhichCard={handleOpenWhichCard}
              onOpenOffers={handleOpenOffers}
              onOpenCertificates={handleOpenCertificates}
              onNavigateTab={handleTabChange}
              showPushOptIn={showPushOptIn}
              pushOptInBusy={pushBusy}
              onEnablePush={() => void handleEnablePushNotifications()}
              onDismissPush={handleDismissPushOptIn}
              wrappedCollapsed={wrappedCollapsed}
              onToggleWrapped={handleToggleWrapped}
            />
          </TabPane>

          <TabPane active={activeTab === "wallet"} mounted={mountedTabs.wallet}>
            <CardsScreen
              data={bootstrap}
              refreshing={activeTab === "wallet" && refreshing}
              busyKey={activeTab === "wallet" ? busyKey : null}
              subTab={cardsSubTab}
              onSubTabChange={handleCardsSubTabChange}
              shareTemplateKey={shareTemplateKey}
              onRefresh={triggerRefresh}
              onAction={handleActionReturningCardId}
              onVoidAction={handleAction}
              onOpenCard={handleOpenCard}
              onOpenCatchUp={handleOpenCatchUp}
            />
          </TabPane>

          <TabPane active={activeTab === "insights"} mounted={mountedTabs.insights}>
            <InsightsScreen
              data={bootstrap}
              refreshing={activeTab === "insights" && refreshing}
              busyKey={activeTab === "insights" ? busyKey : null}
              subTab={insightsSubTab}
              onSubTabChange={handleInsightsSubTabChange}
              pointsSubTab={pointsSubTab}
              onPointsSubTabChange={handlePointsSubTabChange}
              onRefresh={triggerRefresh}
              onAction={handleAction}
              onRunRawAction={handleRunRawAction}
              onOpenCard={handleOpenCard}
              onOpenWhichCard={handleOpenWhichCard}
              onOpenSettings={handleOpenSettings}
            />
          </TabPane>
        </View>

        <TabBar active={activeTab} onChange={handleTabChange} bottomInset={insets.bottom} />

        {selectedCard ? (
          <CardDetailModal
            key={selectedCard.id}
            card={selectedCard}
            today={bootstrap.today}
            catalog={bootstrap.catalog}
            referrals={bootstrap.referrals}
            busyKey={busyKey}
            onClose={handleCloseCard}
            onAction={handleAction}
            onOpenReferrals={handleOpenReferrals}
            onOpenCatchUp={handleOpenCatchUp}
          />
        ) : null}

        {catchUpOpen ? (
          <CatchUpModal
            visible
            data={bootstrap}
            initialCardId={catchUpCardId}
            busyKey={busyKey}
            onClose={handleCloseCatchUp}
            onRunRawAction={handleRunRawAction}
          />
        ) : null}

        {yearEndOpen ? (
          <YearEndModal
            visible
            initialTab={yearEndTab}
            data={bootstrap}
            busyKey={busyKey}
            onClose={handleCloseYearEnd}
            onAction={handleAction}
            onOpenCard={handleYearEndOpenCard}
            onOpenReferrals={handleYearEndOpenReferrals}
          />
        ) : null}

        {newsOpen ? (
          <NewsModal
            visible
            data={bootstrap}
            busyKey={busyKey}
            onClose={handleCloseNews}
            onAction={handleAction}
            onOpenCard={handleNewsOpenCard}
          />
        ) : null}

        {notificationsOpen ? (
          <NotificationsModal
            visible
            data={bootstrap}
            busyKey={busyKey}
            onClose={handleCloseNotifications}
            onAction={handleAction}
            onNavigateUrl={handleNavigateDeepLink}
            onOpenSettings={handleOpenSettings}
          />
        ) : null}

        {settingsOpen ? (
          <SettingsModal
            visible
            data={bootstrap}
            serverUrl={serverUrl}
            busyKey={busyKey}
            biometricsSupported={biometricsSupported}
            biometricMeta={biometricMeta}
            biometricLockEnabled={biometricLockEnabled}
            pushPermissionStatus={pushPermissionStatus}
            pushBusy={pushBusy}
            onEnablePush={handleEnablePushNotifications}
            onDisablePush={handleDisablePushNotifications}
            onClose={handleCloseSettings}
            onRunRawAction={handleRunRawAction}
            onEnableBiometricSignIn={handleEnableBiometricSignIn}
            onDisableBiometricSignIn={handleDisableBiometricSignIn}
            onToggleBiometricLock={handleToggleBiometricLock}
            onSignOut={handleSignOut}
          />
        ) : null}
      </View>
    </TabBarClearanceProvider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <PerksShell />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const makeStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
      backgroundColor: COLORS.bg,
    },
    tabHost: {
      flex: 1,
      position: "relative",
      overflow: "hidden",
      backgroundColor: COLORS.bg,
    },
    tabPaneActive:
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
    tabPaneHidden:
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
    centered: {
      flex: 1,
      backgroundColor: COLORS.bg,
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
    },
    errorHeading: {
      fontSize: 18,
      fontWeight: "700",
      color: COLORS.ink,
      textAlign: "center",
    },
    errorDetail: {
      fontSize: 14,
      color: COLORS.muted,
      textAlign: "center",
      lineHeight: 20,
    },
    retryRow: {
      flexDirection: "row",
      gap: 10,
      marginTop: 6,
    },
  });
