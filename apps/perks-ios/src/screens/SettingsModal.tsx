import React, { useEffect, useMemo, useState } from "react";
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import {
  AppIcon,
  Badge,
  Button,
  FaceIdIcon,
  FieldInput,
  ModalSheetHeader,
  NUM_STYLE,
  SectionCard,
  SegmentedBar,
  useTheme,
  useThemedStyles,
  type ThemeColors,
  type ThemeMode,
} from "../components/ui";
import {
  getBiometricLabel,
  getKeychainLabel,
  isBiometricMetaForEmail,
  type BiometricCredentialsMeta,
} from "../lib/biometrics";
import { formatDate } from "../lib/format";
import { tapHaptic } from "../lib/haptics";
import { formatLastActive } from "../lib/last-active";
import { formatHourLabel, type PushPermissionStatus } from "../lib/notifications";
import {
  checkAndFetchOtaUpdate,
  formatOtaBundleLabel,
  formatOtaDebugLine,
  formatOtaTimestamp,
  getOtaSnapshot,
  reloadForOtaUpdate,
} from "../lib/ota-info";
import type {
  MobileActionPayload,
  MobileActionResponse,
  MobileBootstrap,
  NotificationPrefs,
} from "../types";

const APPEARANCE_OPTIONS: { key: ThemeMode; label: string }[] = [
  { key: "system", label: "System" },
  { key: "light", label: "Light" },
  { key: "dark", label: "Dark" },
];

export const SettingsModal = React.memo(function SettingsModal({
  visible,
  data,
  serverUrl,
  busyKey,
  biometricsSupported,
  biometricMeta,
  biometricLockEnabled,
  pushPermissionStatus,
  pushBusy,
  onEnablePush,
  onDisablePush,
  onClose,
  onRunRawAction,
  onEnableBiometricSignIn,
  onDisableBiometricSignIn,
  onToggleBiometricLock,
  onSignOut,
}: {
  visible: boolean;
  data: MobileBootstrap;
  serverUrl: string;
  busyKey: string | null;
  biometricsSupported: boolean;
  biometricMeta: BiometricCredentialsMeta | null;
  biometricLockEnabled: boolean;
  pushPermissionStatus: PushPermissionStatus;
  pushBusy: boolean;
  onEnablePush: () => Promise<{ ok: boolean; message?: string }>;
  onDisablePush: () => Promise<{ ok: boolean; message?: string }>;
  onClose: () => void;
  onRunRawAction: (payload: MobileActionPayload, key: string) => Promise<MobileActionResponse>;
  onEnableBiometricSignIn: (password: string) => Promise<void>;
  onDisableBiometricSignIn: () => Promise<void>;
  onToggleBiometricLock: (enabled: boolean) => Promise<{ ok: boolean; message?: string }>;
  onSignOut: () => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const { colors, mode, setMode, holidayEffects, setHolidayEffects } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const biometricLabel = getBiometricLabel();
  const keychainLabel = getKeychainLabel();
  const deviceLabel = Platform.OS === "ios" ? "iPhone" : "device";
  const [digestFeedback, setDigestFeedback] = useState<string | null>(null);
  const [pushFeedback, setPushFeedback] = useState<{
    text: string;
    tone: "info" | "error";
  } | null>(null);
  const [showPasswordSetup, setShowPasswordSetup] = useState(false);
  const [setupPassword, setSetupPassword] = useState("");
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [lockBusy, setLockBusy] = useState(false);
  const [biometricFeedback, setBiometricFeedback] = useState<{
    text: string;
    tone: "info" | "error";
  } | null>(null);
  const [otaChecking, setOtaChecking] = useState(false);
  const [otaReadyToReload, setOtaReadyToReload] = useState(false);
  const [otaFeedback, setOtaFeedback] = useState<{
    text: string;
    tone: "info" | "error";
  } | null>(null);
  const [copiedDebug, setCopiedDebug] = useState(false);

  const ota = useMemo(() => getOtaSnapshot(), []);
  const otaDebugLine = useMemo(() => formatOtaDebugLine(ota), [ota]);
  const otaPublishedLabel = useMemo(() => formatOtaTimestamp(ota.createdAt), [ota.createdAt]);

  async function handleCheckForUpdate() {
    if (otaChecking) return;
    tapHaptic();
    setOtaChecking(true);
    setOtaFeedback(null);
    try {
      const outcome = await checkAndFetchOtaUpdate();
      setOtaReadyToReload(outcome.status === "ready");
      setOtaFeedback({
        text: outcome.message,
        tone: outcome.status === "error" ? "error" : "info",
      });
    } finally {
      setOtaChecking(false);
    }
  }

  async function handleCopyDebugLine() {
    tapHaptic();
    await Clipboard.setStringAsync(otaDebugLine);
    setCopiedDebug(true);
    setTimeout(() => setCopiedDebug(false), 1800);
  }

  useEffect(() => {
    if (!visible) {
      setShowPasswordSetup(false);
      setSetupPassword("");
      setBiometricFeedback(null);
      setPushFeedback(null);
    }
  }, [visible]);

  const notifPrefs = data.settings.notificationPrefs;
  const pushActive = data.notifications.mobilePushRegistered && pushPermissionStatus === "granted";

  function updateNotifPref(prefs: Partial<NotificationPrefs>, key: string) {
    void onRunRawAction({ type: "settings.setNotificationPrefs", prefs }, key).catch(
      () => undefined,
    );
  }

  function stepHour(current: number, delta: number): number {
    return (current + delta + 24) % 24;
  }

  async function handlePushToggle(next: boolean) {
    setPushFeedback(null);
    const res = next ? await onEnablePush() : await onDisablePush();
    if (res.message) {
      setPushFeedback({ text: res.message, tone: res.ok ? "info" : "error" });
    }
  }

  const signInEnabledForUser = isBiometricMetaForEmail(biometricMeta, data.user.email);

  async function handleSignInSwitch(next: boolean) {
    setBiometricFeedback(null);
    if (!next) {
      setShowPasswordSetup(false);
      setSetupPassword("");
      setBiometricBusy(true);
      try {
        await onDisableBiometricSignIn();
        setBiometricFeedback({ text: `${biometricLabel} sign-in turned off.`, tone: "info" });
      } finally {
        setBiometricBusy(false);
      }
      return;
    }
    setShowPasswordSetup(true);
  }

  async function handleConfirmPasswordSetup() {
    if (!setupPassword) {
      setBiometricFeedback({
        text: `Enter your password to enable ${biometricLabel} sign-in.`,
        tone: "error",
      });
      return;
    }
    setBiometricFeedback(null);
    setBiometricBusy(true);
    try {
      await onEnableBiometricSignIn(setupPassword);
      setSetupPassword("");
      setShowPasswordSetup(false);
      setBiometricFeedback({
        text: `${biometricLabel} sign-in enabled for ${data.user.email}.`,
        tone: "info",
      });
    } catch (err) {
      setBiometricFeedback({
        text: err instanceof Error ? err.message : `Could not enable ${biometricLabel} sign-in.`,
        tone: "error",
      });
    } finally {
      setBiometricBusy(false);
    }
  }

  async function handleLockSwitch(next: boolean) {
    if (lockBusy) return;
    setBiometricFeedback(null);
    setLockBusy(true);
    try {
      const res = await onToggleBiometricLock(next);
      if (res.message) {
        setBiometricFeedback({ text: res.message, tone: res.ok ? "info" : "error" });
      }
    } finally {
      setLockBusy(false);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.root, { paddingTop: Platform.OS === "android" ? insets.top : 0 }]}>
        <ModalSheetHeader title="Settings" onClose={onClose} />

        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom + 24, 32) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <SectionCard style={styles.cardGap}>
            <Text style={styles.sectionTitle}>Appearance</Text>
            <Text style={styles.noteText}>
              Choose Light, Dark, or match your {deviceLabel}&rsquo;s system appearance
              automatically.
            </Text>
            <SegmentedBar options={APPEARANCE_OPTIONS} value={mode} onChange={setMode} />
            <View style={styles.switchRow}>
              <View style={styles.switchTextCol}>
                <Text style={styles.switchLabel}>Holiday effects</Text>
                <Text style={styles.metaText}>
                  Light snowfall at Christmas and sparkles for the New Year on Overview.
                </Text>
              </View>
              <Switch
                value={holidayEffects}
                onValueChange={setHolidayEffects}
                accessibilityLabel="Holiday effects"
              />
            </View>
          </SectionCard>

          <SectionCard style={styles.cardGap}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.faceIdBadge}>
                <FaceIdIcon size={18} color={colors.primary} />
              </View>
              <Text style={styles.sectionTitle}>{biometricLabel}</Text>
            </View>

            {biometricsSupported ? (
              <>
                <View style={styles.switchRow}>
                  <View style={styles.switchTextCol}>
                    <Text style={styles.switchLabel}>Sign in with {biometricLabel}</Text>
                    <Text style={styles.metaText}>
                      {signInEnabledForUser
                        ? `Saved in ${keychainLabel} for ${data.user.email}.`
                        : "Save credentials securely so you can sign back in with one tap."}
                    </Text>
                  </View>
                  <Switch
                    value={signInEnabledForUser || showPasswordSetup}
                    disabled={biometricBusy}
                    onValueChange={(next) => void handleSignInSwitch(next)}
                  />
                </View>

                {showPasswordSetup ? (
                  <View style={styles.passwordSetupBox}>
                    <FieldInput
                      label={`Confirm password for ${data.user.email}`}
                      value={setupPassword}
                      onChangeText={setSetupPassword}
                      placeholder="••••••••"
                      secureTextEntry
                      autoCapitalize="none"
                      textContentType="password"
                      autoComplete="password"
                    />
                    <View style={styles.setupActions}>
                      <Button
                        label={`Save & enable ${biometricLabel}`}
                        size="sm"
                        loading={biometricBusy}
                        onPress={() => void handleConfirmPasswordSetup()}
                      />
                      <Button
                        label="Cancel"
                        size="sm"
                        variant="ghost"
                        disabled={biometricBusy}
                        onPress={() => {
                          setShowPasswordSetup(false);
                          setSetupPassword("");
                          setBiometricFeedback(null);
                        }}
                      />
                    </View>
                  </View>
                ) : null}

                <View style={styles.divider} />

                <View style={styles.switchRow}>
                  <View style={styles.switchTextCol}>
                    <Text style={styles.switchLabel}>Require {biometricLabel} to open</Text>
                    <Text style={styles.metaText}>
                      Lock Perks when launching or returning from the background.
                    </Text>
                  </View>
                  <Switch
                    value={biometricLockEnabled}
                    disabled={lockBusy}
                    onValueChange={(next) => void handleLockSwitch(next)}
                  />
                </View>

                {biometricFeedback ? (
                  <Text
                    style={
                      biometricFeedback.tone === "error" ? styles.errorText : styles.feedbackText
                    }
                  >
                    {biometricFeedback.text}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text style={styles.noteText}>
                {biometricLabel} isn&rsquo;t available on this device. Set up {biometricLabel} in{" "}
                {deviceLabel} Settings to sign in and unlock Perks with {biometricLabel}.
              </Text>
            )}
          </SectionCard>

          <SectionCard style={styles.cardGap}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.faceIdBadge}>
                <AppIcon name="bell.badge.fill" size={16} color={colors.primary} />
              </View>
              <Text style={[styles.sectionTitle, styles.flexOne]}>Push notifications</Text>
              <Badge
                label={
                  pushActive
                    ? "On"
                    : pushPermissionStatus === "denied"
                      ? "Blocked"
                      : pushPermissionStatus === "unavailable"
                        ? "Device only"
                        : "Off"
                }
                tone={pushActive ? "green" : pushPermissionStatus === "denied" ? "red" : "neutral"}
              />
            </View>

            <Text style={styles.noteText}>
              Get timely alerts before monthly credits expire, when new credits reset, and when
              friends nudge you.
            </Text>

            <View style={styles.switchRow}>
              <View style={styles.switchTextCol}>
                <Text style={styles.switchLabel}>Enable on this {deviceLabel}</Text>
                <Text style={styles.metaText}>
                  {pushActive
                    ? "Registered to receive Expo push alerts."
                    : "Automated alerts are batched to at most 1 push per day."}
                </Text>
              </View>
              <Switch
                value={pushActive}
                disabled={pushBusy || pushPermissionStatus === "unavailable"}
                onValueChange={(next) => void handlePushToggle(next)}
              />
            </View>

            {pushPermissionStatus === "denied" ? (
              <View style={styles.recoveryBox}>
                <Text style={styles.metaText}>
                  Notifications are turned off in {deviceLabel} Settings. Open Settings → Perks →
                  Notifications to allow alerts, then return here.
                </Text>
                <Button
                  label="Open device Settings"
                  size="sm"
                  variant="secondary"
                  onPress={() => {
                    tapHaptic();
                    void Linking.openSettings();
                  }}
                />
              </View>
            ) : null}

            {pushActive ? (
              <View style={styles.setupActions}>
                <Button
                  label="Send test push"
                  size="sm"
                  variant="secondary"
                  icon="paperplane.fill"
                  loading={busyKey === "notifications.sendTestPush"}
                  onPress={() => {
                    setPushFeedback(null);
                    void onRunRawAction(
                      { type: "notifications.sendTestPush" },
                      "notifications.sendTestPush",
                    )
                      .then((res) => {
                        setPushFeedback({
                          text: res.message ?? "Test push sent!",
                          tone: "info",
                        });
                      })
                      .catch(() => undefined);
                  }}
                />
              </View>
            ) : null}

            {pushFeedback ? (
              <Text style={pushFeedback.tone === "error" ? styles.errorText : styles.feedbackText}>
                {pushFeedback.text}
              </Text>
            ) : null}
          </SectionCard>

          <SectionCard style={styles.cardGap}>
            <Text style={styles.sectionTitle}>Notification preferences</Text>
            <Text style={styles.noteText}>
              Choose which alerts appear in your Notification Center and push notifications.
            </Text>

            <View style={styles.switchRow}>
              <View style={styles.switchTextCol}>
                <Text style={styles.switchLabel}>Expiring &amp; last-call</Text>
                <Text style={styles.metaText}>
                  48-hour credit rescue, expiring offers, and MSR pace checks.
                </Text>
              </View>
              <Switch
                value={notifPrefs.notifyExpiring}
                onValueChange={(notifyExpiring) =>
                  updateNotifPref({ notifyExpiring }, "notifPrefs.expiring")
                }
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.switchRow}>
              <View style={styles.switchTextCol}>
                <Text style={styles.switchLabel}>Monthly resets &amp; recaps</Text>
                <Text style={styles.metaText}>
                  1st-of-month fresh credits, 5% category activations, and Monthly Wrapped.
                </Text>
              </View>
              <Switch
                value={notifPrefs.notifyResets}
                onValueChange={(notifyResets) =>
                  updateNotifPref({ notifyResets }, "notifPrefs.resets")
                }
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.switchRow}>
              <View style={styles.switchTextCol}>
                <Text style={styles.switchLabel}>Group activity &amp; nudges</Text>
                <Text style={styles.metaText}>
                  Friend nudges, leaderboard rank overtakes, and shared offers.
                </Text>
              </View>
              <Switch
                value={notifPrefs.notifyGroup}
                onValueChange={(notifyGroup) =>
                  updateNotifPref({ notifyGroup }, "notifPrefs.group")
                }
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.switchRow}>
              <View style={styles.switchTextCol}>
                <Text style={styles.switchLabel}>Card news &amp; annual fees</Text>
                <Text style={styles.metaText}>
                  Issuer changes for cards you hold and 30-day renewal scorecards.
                </Text>
              </View>
              <Switch
                value={notifPrefs.notifyCardNews}
                onValueChange={(notifyCardNews) =>
                  updateNotifPref({ notifyCardNews }, "notifPrefs.cardNews")
                }
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.scheduleRow}>
              <View style={styles.switchTextCol}>
                <Text style={styles.switchLabel}>Preferred delivery time</Text>
                <Text style={[styles.metaText, NUM_STYLE]}>
                  Daily reminders around {formatHourLabel(notifPrefs.notifyHourEt)} ET
                </Text>
              </View>
              <View style={styles.stepperRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Earlier delivery hour"
                  onPress={() => {
                    tapHaptic();
                    updateNotifPref(
                      { notifyHourEt: stepHour(notifPrefs.notifyHourEt, -1) },
                      "notifPrefs.hour",
                    );
                  }}
                  style={styles.stepperBtn}
                >
                  <Text style={styles.stepperBtnText}>−</Text>
                </Pressable>
                <Text style={[styles.stepperValue, NUM_STYLE]}>
                  {formatHourLabel(notifPrefs.notifyHourEt)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Later delivery hour"
                  onPress={() => {
                    tapHaptic();
                    updateNotifPref(
                      { notifyHourEt: stepHour(notifPrefs.notifyHourEt, 1) },
                      "notifPrefs.hour",
                    );
                  }}
                  style={styles.stepperBtn}
                >
                  <Text style={styles.stepperBtnText}>+</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.scheduleRow}>
              <View style={styles.switchTextCol}>
                <Text style={styles.switchLabel}>Quiet hours start</Text>
                <Text style={[styles.metaText, NUM_STYLE]}>
                  Pause push alerts starting {formatHourLabel(notifPrefs.quietStartHour)} ET
                </Text>
              </View>
              <View style={styles.stepperRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Earlier quiet hours start"
                  onPress={() => {
                    tapHaptic();
                    updateNotifPref(
                      { quietStartHour: stepHour(notifPrefs.quietStartHour, -1) },
                      "notifPrefs.quietStart",
                    );
                  }}
                  style={styles.stepperBtn}
                >
                  <Text style={styles.stepperBtnText}>−</Text>
                </Pressable>
                <Text style={[styles.stepperValue, NUM_STYLE]}>
                  {formatHourLabel(notifPrefs.quietStartHour)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Later quiet hours start"
                  onPress={() => {
                    tapHaptic();
                    updateNotifPref(
                      { quietStartHour: stepHour(notifPrefs.quietStartHour, 1) },
                      "notifPrefs.quietStart",
                    );
                  }}
                  style={styles.stepperBtn}
                >
                  <Text style={styles.stepperBtnText}>+</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.scheduleRow}>
              <View style={styles.switchTextCol}>
                <Text style={styles.switchLabel}>Quiet hours end</Text>
                <Text style={[styles.metaText, NUM_STYLE]}>
                  Resume push alerts at {formatHourLabel(notifPrefs.quietEndHour)} ET
                </Text>
              </View>
              <View style={styles.stepperRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Earlier quiet hours end"
                  onPress={() => {
                    tapHaptic();
                    updateNotifPref(
                      { quietEndHour: stepHour(notifPrefs.quietEndHour, -1) },
                      "notifPrefs.quietEnd",
                    );
                  }}
                  style={styles.stepperBtn}
                >
                  <Text style={styles.stepperBtnText}>−</Text>
                </Pressable>
                <Text style={[styles.stepperValue, NUM_STYLE]}>
                  {formatHourLabel(notifPrefs.quietEndHour)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Later quiet hours end"
                  onPress={() => {
                    tapHaptic();
                    updateNotifPref(
                      { quietEndHour: stepHour(notifPrefs.quietEndHour, 1) },
                      "notifPrefs.quietEnd",
                    );
                  }}
                  style={styles.stepperBtn}
                >
                  <Text style={styles.stepperBtnText}>+</Text>
                </Pressable>
              </View>
            </View>
          </SectionCard>

          <SectionCard style={styles.cardGap}>
            <Text style={styles.sectionTitle}>Email digest</Text>
            <Text style={styles.noteText}>
              Monday morning summary of credits ending soon, active sign-up bonuses, and expiring
              offers.
            </Text>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Send weekly digest</Text>
              <Switch
                value={data.settings.digestEnabled}
                onValueChange={(enabled) => {
                  setDigestFeedback(null);
                  void onRunRawAction(
                    { type: "settings.setDigest", enabled },
                    "settings.setDigest",
                  );
                }}
              />
            </View>

            {data.settings.lastDigestOn ? (
              <Text style={styles.metaText}>
                Last sent {formatDate(data.settings.lastDigestOn, data.today)}.
              </Text>
            ) : null}

            <Button
              label="Send me one now"
              size="sm"
              variant="secondary"
              loading={busyKey === "settings.sendDigestNow"}
              onPress={() => {
                setDigestFeedback(null);
                void onRunRawAction(
                  { type: "settings.sendDigestNow" },
                  "settings.sendDigestNow",
                ).then((res) => {
                  setDigestFeedback(res.message ?? "Sent.");
                });
              }}
            />

            {digestFeedback ? <Text style={styles.feedbackText}>{digestFeedback}</Text> : null}
          </SectionCard>

          <SectionCard style={styles.cardGap}>
            <Text style={styles.sectionTitle}>Group rankings</Text>
            <Text style={styles.noteText}>
              Share card credit totals and rankings on the People tab and card pages. Shared Amex
              and Chase offers still appear either way.
            </Text>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Share my rankings</Text>
              <Switch
                value={data.settings.shareRankings}
                onValueChange={(enabled) => {
                  void onRunRawAction(
                    { type: "settings.setShareRankings", enabled },
                    "settings.setShareRankings",
                  );
                }}
              />
            </View>

            <Text style={styles.metaText}>
              {data.settings.shareRankings
                ? "Currently sharing your credit progress with the group."
                : "Hidden — your credit totals and card breakdown are private."}
            </Text>
          </SectionCard>

          <SectionCard style={styles.cardGap}>
            <Text style={styles.sectionTitle}>Account</Text>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>Name</Text>
              <Text style={styles.kvValue}>{data.user.name}</Text>
            </View>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>Email</Text>
              <Text style={styles.kvValue}>{data.user.email}</Text>
            </View>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>Last active</Text>
              <Text style={styles.kvValue}>{formatLastActive(data.settings.lastActiveAt)}</Text>
            </View>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>Server</Text>
              <Text style={styles.kvValue} numberOfLines={1}>
                {serverUrl}
              </Text>
            </View>

            <Button label="Sign out" variant="danger" onPress={() => void onSignOut()} />
          </SectionCard>

          <SectionCard style={styles.cardGap}>
            <Text style={styles.sectionTitle}>App &amp; OTA Build</Text>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>Version</Text>
              <Text style={styles.kvValue}>
                v{ota.runtimeVersion} ({ota.channel})
              </Text>
            </View>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>OTA bundle</Text>
              <Text style={styles.kvValue}>{formatOtaBundleLabel(ota)}</Text>
            </View>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>Update ID</Text>
              <Text style={styles.kvValue}>{ota.shortUpdateId}</Text>
            </View>
            {otaPublishedLabel ? (
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>Published</Text>
                <Text style={styles.kvValue}>{otaPublishedLabel}</Text>
              </View>
            ) : null}

            <View style={styles.setupActions}>
              {otaReadyToReload ? (
                <Button
                  label="Reload to apply update"
                  size="sm"
                  icon="arrow.triangle.2.circlepath"
                  onPress={() => void reloadForOtaUpdate()}
                />
              ) : (
                <Button
                  label="Check for update"
                  size="sm"
                  variant="secondary"
                  icon="arrow.triangle.2.circlepath"
                  loading={otaChecking}
                  onPress={() => void handleCheckForUpdate()}
                />
              )}
              <Button
                label={copiedDebug ? "Copied" : "Copy build ID"}
                size="sm"
                variant="ghost"
                onPress={() => void handleCopyDebugLine()}
              />
            </View>

            {otaFeedback ? (
              <Text style={otaFeedback.tone === "error" ? styles.errorText : styles.feedbackText}>
                {otaFeedback.text}
              </Text>
            ) : null}
          </SectionCard>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Copy build debug identifier"
            onPress={() => void handleCopyDebugLine()}
            style={styles.debugFooterBtn}
          >
            <Text style={styles.debugFooterText}>
              {copiedDebug ? "Copied build ID to clipboard" : otaDebugLine}
            </Text>
          </Pressable>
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
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
      backgroundColor: COLORS.card,
    },
    title: {
      fontSize: 18,
      fontWeight: "700",
      color: COLORS.ink,
    },
    content: {
      paddingHorizontal: 16,
      paddingTop: 14,
      gap: 14,
    },
    cardGap: {
      gap: 10,
    },
    sectionHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
    },
    faceIdBadge: {
      width: 30,
      height: 30,
      borderRadius: 8,
      backgroundColor: COLORS.primarySoft,
      alignItems: "center",
      justifyContent: "center",
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: COLORS.ink,
    },
    noteText: {
      fontSize: 13,
      lineHeight: 18,
      color: COLORS.muted,
    },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      minHeight: 42,
    },
    switchTextCol: {
      flex: 1,
      gap: 2,
    },
    switchLabel: {
      fontSize: 14,
      fontWeight: "500",
      color: COLORS.ink,
    },
    passwordSetupBox: {
      backgroundColor: COLORS.subtle,
      borderRadius: 12,
      padding: 12,
      gap: 10,
    },
    setupActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    divider: {
      height: 1,
      backgroundColor: COLORS.border,
    },
    metaText: {
      fontSize: 12,
      lineHeight: 16,
      color: COLORS.muted,
    },
    feedbackText: {
      fontSize: 13,
      color: COLORS.greenInk,
      fontWeight: "500",
    },
    errorText: {
      fontSize: 13,
      color: COLORS.redInk,
      fontWeight: "500",
    },
    kvRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    kvLabel: {
      fontSize: 13,
      color: COLORS.muted,
    },
    kvValue: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.ink,
      flexShrink: 1,
    },
    debugFooterBtn: {
      paddingVertical: 8,
      alignItems: "center",
    },
    debugFooterText: {
      fontSize: 11.5,
      color: COLORS.faint,
      textAlign: "center",
    },
    flexOne: {
      flex: 1,
    },
    recoveryBox: {
      backgroundColor: COLORS.redBg,
      borderRadius: 12,
      padding: 12,
      gap: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: COLORS.redBorder,
    },
    scheduleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      minHeight: 44,
    },
    stepperRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    stepperBtn: {
      width: 38,
      height: 38,
      borderRadius: 10,
      backgroundColor: COLORS.subtle,
      alignItems: "center",
      justifyContent: "center",
    },
    stepperBtnText: {
      fontSize: 18,
      fontWeight: "600",
      color: COLORS.ink,
    },
    stepperValue: {
      minWidth: 70,
      textAlign: "center",
      fontSize: 12.5,
      fontWeight: "600",
      color: COLORS.ink,
    },
  });
