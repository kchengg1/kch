import React from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppIcon,
  Button,
  GroupedCard,
  HairlineDivider,
  ModalSheetHeader,
  NUM_STYLE,
  SectionCard,
  useTheme,
  useThemedStyles,
  type SFSymbol,
  type ThemeColors,
} from "../components/ui";
import { formatRelativeNotificationTime } from "../lib/notifications-helpers";
import { tapHaptic } from "../lib/haptics";
import type {
  MobileActionPayload,
  MobileBootstrap,
  MobileNotification,
  NotificationKind,
} from "../types";

function getNotificationVisual(
  kind: NotificationKind,
  colors: ThemeColors,
): { icon: SFSymbol; bg: string } {
  switch (kind) {
    case "last_call":
      return { icon: "clock.badge.exclamationmark", bg: colors.redFill };
    case "expiring":
      return { icon: "clock.badge.exclamationmark", bg: colors.amberFill };
    case "reset":
      return { icon: "sparkles", bg: colors.greenFill };
    case "rotating_5pct":
      return { icon: "arrow.triangle.2.circlepath", bg: colors.primary };
    case "annual_fee":
      return { icon: "calendar.badge.clock", bg: colors.amberFill };
    case "card_news":
      return { icon: "newspaper.fill", bg: "#5856D6" };
    case "stale_sync":
      return { icon: "tray.and.arrow.down", bg: colors.amberFill };
    case "msr_pace":
      return { icon: "trophy.fill", bg: colors.greenFill };
    case "nudge":
      return { icon: "hand.wave.fill", bg: colors.primary };
    case "rank_change":
      return { icon: "flame.fill", bg: colors.accent };
    case "group_offer":
      return { icon: "tag.fill", bg: colors.greenFill };
    case "monthly_recap":
      return { icon: "sparkles", bg: "#5856D6" };
    case "referral_invite":
      return { icon: "person.badge.plus", bg: colors.greenFill };
    case "winback":
      return { icon: "tray.and.arrow.down", bg: colors.primary };
    default:
      return { icon: "bell.fill", bg: colors.muted };
  }
}

export const NotificationsModal = React.memo(function NotificationsModal({
  visible,
  data,
  busyKey,
  onClose,
  onAction,
  onNavigateUrl,
  onOpenSettings,
}: {
  visible: boolean;
  data: MobileBootstrap;
  busyKey: string | null;
  onClose: () => void;
  onAction: (payload: MobileActionPayload, key: string) => Promise<void>;
  onNavigateUrl: (url: string) => void;
  onOpenSettings: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { items, unreadCount, mobilePushRegistered } = data.notifications;

  const handlePressNotification = (item: MobileNotification) => {
    tapHaptic();
    if (!item.readAt) {
      void onAction({ type: "notifications.markRead", id: item.id }, `notif.read:${item.id}`);
    }
    onClose();
    if (item.url) {
      onNavigateUrl(item.url);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.root, { paddingTop: Platform.OS === "android" ? insets.top : 0 }]}>
        <ModalSheetHeader
          title="Notifications"
          subtitle={unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
          onClose={onClose}
        />

        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom + 24, 32) },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.toolbarRow}>
            {unreadCount > 0 ? (
              <Button
                label="Mark all read"
                size="sm"
                variant="secondary"
                icon="checkmark.circle"
                loading={busyKey === "notif.markAllRead"}
                onPress={() =>
                  void onAction({ type: "notifications.markRead", all: true }, "notif.markAllRead")
                }
              />
            ) : (
              <View />
            )}

            <Button
              label={mobilePushRegistered ? "Alert settings" : "Enable push"}
              size="sm"
              variant="ghost"
              icon={mobilePushRegistered ? "gearshape" : "bell.badge"}
              onPress={() => {
                onClose();
                onOpenSettings();
              }}
            />
          </View>

          {items.length === 0 ? (
            <SectionCard style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <AppIcon name="bell" size={24} color={colors.muted} />
              </View>
              <Text style={styles.emptyTitle}>You’re all caught up</Text>
              <Text style={styles.emptySub}>
                Expiring credit rescues, 1st-of-month resets, group nudges, and card news will
                appear here.
              </Text>
            </SectionCard>
          ) : (
            <GroupedCard>
              {items.map((item, idx) => {
                const unread = !item.readAt;
                const visual = getNotificationVisual(item.kind, colors);
                const timeLabel = formatRelativeNotificationTime(item.createdAt);
                const dismissing = busyKey === `notif.dismiss:${item.id}`;

                return (
                  <React.Fragment key={item.id}>
                    {idx > 0 ? <HairlineDivider inset={60} /> : null}
                    <View style={[styles.rowWrap, unread && styles.rowUnread]}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${item.title}. ${item.body}`}
                        onPress={() => handlePressNotification(item)}
                        style={({ pressed }) => [styles.rowMain, pressed && styles.rowPressed]}
                      >
                        <View style={[styles.iconBox, { backgroundColor: visual.bg }]}>
                          <AppIcon name={visual.icon} size={15} color="#FFFFFF" weight="semibold" />
                        </View>
                        <View style={styles.textCol}>
                          <View style={styles.titleLine}>
                            {unread ? <View style={styles.unreadDot} /> : null}
                            <Text
                              style={[styles.rowTitle, unread && styles.rowTitleUnread]}
                              numberOfLines={2}
                            >
                              {item.title}
                            </Text>
                          </View>
                          <Text style={styles.rowBody} numberOfLines={3}>
                            {item.body}
                          </Text>
                          {timeLabel ? (
                            <Text style={[styles.rowTime, NUM_STYLE]}>{timeLabel}</Text>
                          ) : null}
                        </View>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Dismiss ${item.title}`}
                        disabled={dismissing}
                        onPress={() => {
                          tapHaptic();
                          void onAction(
                            { type: "notifications.dismiss", id: item.id },
                            `notif.dismiss:${item.id}`,
                          );
                        }}
                        style={({ pressed }) => [
                          styles.dismissBtn,
                          (pressed || dismissing) && styles.rowPressed,
                        ]}
                      >
                        <AppIcon name="xmark" size={13} color={colors.muted} weight="bold" />
                      </Pressable>
                    </View>
                  </React.Fragment>
                );
              })}
            </GroupedCard>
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
    content: {
      paddingHorizontal: 16,
      paddingTop: 12,
      gap: 12,
    },
    toolbarRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    emptyCard: {
      alignItems: "center",
      paddingVertical: 32,
      paddingHorizontal: 20,
      gap: 8,
    },
    emptyIconWrap: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: COLORS.subtle,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 4,
    },
    emptyTitle: {
      fontSize: 17,
      fontWeight: "700",
      color: COLORS.ink,
    },
    emptySub: {
      fontSize: 13.5,
      lineHeight: 19,
      color: COLORS.muted,
      textAlign: "center",
    },
    rowWrap: {
      flexDirection: "row",
      alignItems: "flex-start",
    },
    rowUnread: {
      backgroundColor: COLORS.primarySoft,
    },
    rowMain: {
      flex: 1,
      flexDirection: "row",
      alignItems: "flex-start",
      paddingLeft: 14,
      paddingVertical: 13,
      gap: 12,
      minHeight: 64,
    },
    rowPressed: {
      opacity: 0.65,
    },
    iconBox: {
      width: 34,
      height: 34,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 1,
      flexShrink: 0,
    },
    textCol: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    titleLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    unreadDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: COLORS.primary,
      flexShrink: 0,
    },
    rowTitle: {
      flex: 1,
      fontSize: 15,
      fontWeight: "600",
      color: COLORS.ink,
      letterSpacing: -0.2,
    },
    rowTitleUnread: {
      fontWeight: "700",
    },
    rowBody: {
      fontSize: 13.5,
      lineHeight: 18,
      color: COLORS.muted,
    },
    rowTime: {
      fontSize: 12,
      color: COLORS.faint,
      marginTop: 2,
    },
    dismissBtn: {
      width: 42,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 4,
      marginRight: 2,
    },
  });
