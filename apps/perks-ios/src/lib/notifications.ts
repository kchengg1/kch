import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import type * as DeviceModule from "expo-device";
import type * as NotificationsModule from "expo-notifications";
import appConfig from "../../app.json";
import { CREDIT_EXPIRING_CATEGORY_ID, MARK_CREDIT_USED_ACTION_ID } from "./notifications-helpers";
import { getStoredExpoPushToken, setStoredExpoPushToken } from "./storage";

export * from "./notifications-helpers";

export type PushPermissionStatus = "granted" | "denied" | "undetermined" | "unavailable";

export type PushTokenRegistrationResult =
  | {
      ok: true;
      token: string;
      platform: "ios" | "android";
      deviceName: string | null;
    }
  | {
      ok: false;
      status: PushPermissionStatus;
      message: string;
    };

let cachedDevice: typeof DeviceModule | null | undefined;
let cachedNotifications: typeof NotificationsModule | null | undefined;

/**
 * Safely loads `expo-device` only when the native `ExpoDevice` module is compiled into
 * the running binary. Prevents OTA launch crashes on older TestFlight binaries built
 * before `expo-device` was added.
 */
function getDeviceModule(): typeof DeviceModule | null {
  if (cachedDevice !== undefined) return cachedDevice;
  if (Platform.OS === "web") {
    cachedDevice = null;
    return null;
  }
  try {
    if (!requireOptionalNativeModule("ExpoDevice")) {
      cachedDevice = null;
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedDevice = require("expo-device") as typeof DeviceModule;
  } catch {
    cachedDevice = null;
  }
  return cachedDevice;
}

/**
 * Safely loads `expo-notifications` only when the required native notification modules
 * are compiled into the running binary. Prevents OTA launch crashes and rollbacks on
 * older TestFlight binaries built before `expo-notifications` was added.
 */
function getNotificationsModule(): typeof NotificationsModule | null {
  if (cachedNotifications !== undefined) return cachedNotifications;
  if (Platform.OS === "web") {
    cachedNotifications = null;
    return null;
  }
  try {
    const hasEmitter = Boolean(requireOptionalNativeModule("ExpoNotificationsEmitter"));
    const hasPerms = Boolean(requireOptionalNativeModule("ExpoNotificationPermissionsModule"));
    if (!hasEmitter || !hasPerms) {
      cachedNotifications = null;
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedNotifications = require("expo-notifications") as typeof NotificationsModule;
  } catch {
    cachedNotifications = null;
  }
  return cachedNotifications;
}

let notificationPresentationConfigured = false;

/**
 * Configures foreground notification behavior, Android channel, and iOS
 * Lock-Screen quick action categories (`credit_expiring` -> `MARK_CREDIT_USED`).
 */
export async function configureNotificationPresentation(): Promise<void> {
  if (Platform.OS === "web") return;
  const Notifications = getNotificationsModule();
  if (!Notifications) return;

  if (!notificationPresentationConfigured) {
    notificationPresentationConfigured = true;
    try {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
        }),
      });
    } catch {
      // Non-fatal in unsupported runtimes
    }
  }

  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Perks Alerts",
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 200, 150, 200],
        lightColor: "#257de0",
      });
    }

    await Notifications.setNotificationCategoryAsync(CREDIT_EXPIRING_CATEGORY_ID, [
      {
        identifier: MARK_CREDIT_USED_ACTION_ID,
        buttonTitle: "Mark used",
        options: {
          opensAppToForeground: false,
        },
      },
    ]);
  } catch {
    // Non-fatal in Expo Go or unsupported runtimes
  }
}

export async function getPushPermissionStatus(): Promise<PushPermissionStatus> {
  if (Platform.OS === "web") return "unavailable";
  const Notifications = getNotificationsModule();
  if (!Notifications) return "unavailable";
  try {
    const perms = await Notifications.getPermissionsAsync();
    if (perms.status === "granted") return "granted";
    if (perms.status === "denied") return "denied";
    return "undetermined";
  } catch {
    return "unavailable";
  }
}

function getEasProjectId(): string | undefined {
  const projectId = appConfig.expo?.extra?.eas?.projectId;
  return typeof projectId === "string" && projectId.trim().length > 0
    ? projectId.trim()
    : undefined;
}

function getCurrentDeviceName(): string | null {
  const Device = getDeviceModule();
  const parts = [Device?.deviceName, Device?.modelName].filter(
    (s): s is string => typeof s === "string" && s.trim().length > 0,
  );
  if (parts.length === 0) return Platform.OS === "ios" ? "iPhone" : "Android";
  return parts[0]!.trim().slice(0, 80);
}

/**
 * Requests OS push permission (if not already granted) and obtains an Expo Push Token
 * tied to this project's EAS projectId.
 */
export async function requestAndGetExpoPushToken(): Promise<PushTokenRegistrationResult> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") {
    return {
      ok: false,
      status: "unavailable",
      message: "Push notifications are only available on iPhone and Android devices.",
    };
  }

  const Notifications = getNotificationsModule();
  const Device = getDeviceModule();
  if (!Notifications || !Device) {
    return {
      ok: false,
      status: "unavailable",
      message: "Push notifications require updating to the latest TestFlight build.",
    };
  }

  if (!Device.isDevice) {
    return {
      ok: false,
      status: "unavailable",
      message: "Push notifications require a physical device (not a simulator).",
    };
  }

  await configureNotificationPresentation();

  try {
    const existing = await Notifications.getPermissionsAsync();
    let finalStatus = existing.status;

    if (finalStatus !== "granted") {
      const requested = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });
      finalStatus = requested.status;
    }

    if (finalStatus !== "granted") {
      return {
        ok: false,
        status: finalStatus === "denied" ? "denied" : "undetermined",
        message:
          finalStatus === "denied"
            ? "Notifications are turned off in device Settings. Open Settings → Perks → Notifications to enable them."
            : "Notification permission was not granted.",
      };
    }

    const projectId = getEasProjectId();
    const tokenRes = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    const token = tokenRes.data?.trim();
    if (!token) {
      return {
        ok: false,
        status: "unavailable",
        message: "Could not obtain a push token from Expo right now.",
      };
    }

    await setStoredExpoPushToken(token);
    return {
      ok: true,
      token,
      platform: Platform.OS,
      deviceName: getCurrentDeviceName(),
    };
  } catch (err) {
    return {
      ok: false,
      status: "unavailable",
      message: err instanceof Error ? err.message : "Could not enable push notifications.",
    };
  }
}

/**
 * Silently retrieves the current Expo Push Token ONLY when OS permission is already granted
 * (never prompts the user cold).
 */
export async function getExistingExpoPushTokenIfGranted(): Promise<{
  token: string;
  platform: "ios" | "android";
  deviceName: string | null;
} | null> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return null;
  const Notifications = getNotificationsModule();
  const Device = getDeviceModule();
  if (!Notifications || !Device || !Device.isDevice) return null;

  try {
    const perms = await Notifications.getPermissionsAsync();
    if (perms.status !== "granted") return null;
    await configureNotificationPresentation();
    const projectId = getEasProjectId();
    const tokenRes = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    const token = tokenRes.data?.trim();
    if (!token) return null;
    await setStoredExpoPushToken(token);
    return {
      token,
      platform: Platform.OS,
      deviceName: getCurrentDeviceName(),
    };
  } catch {
    return null;
  }
}

export async function clearStoredPushToken(): Promise<string | null> {
  const prev = await getStoredExpoPushToken();
  await setStoredExpoPushToken(null);
  return prev;
}

export async function syncAppBadgeCount(unreadCount: number): Promise<void> {
  if (Platform.OS === "web") return;
  const Notifications = getNotificationsModule();
  if (!Notifications) return;
  try {
    const safeCount = Number.isFinite(unreadCount) ? Math.max(0, Math.round(unreadCount)) : 0;
    await Notifications.setBadgeCountAsync(safeCount);
  } catch {
    // Ignore on platforms where badge count is unsupported
  }
}

export type NotificationResponsePayload = {
  actionIdentifier: string;
  data: Record<string, unknown>;
};

/**
 * Subscribes to notification taps and Lock-Screen quick action responses,
 * including the cold-start response that launched the app.
 */
export function subscribeToNotificationResponses(
  handler: (payload: NotificationResponsePayload) => void,
): () => void {
  if (Platform.OS === "web") return () => undefined;
  const Notifications = getNotificationsModule();
  if (!Notifications) return () => undefined;

  let active = true;
  const handledIds = new Set<string>();

  const dispatch = (response: NotificationsModule.NotificationResponse | null | undefined) => {
    if (!active || !response) return;
    const reqId = response.notification?.request?.identifier ?? "";
    const dedupeKey = `${reqId}:${response.actionIdentifier}`;
    if (reqId && handledIds.has(dedupeKey)) return;
    if (reqId) handledIds.add(dedupeKey);

    const rawData = response.notification?.request?.content?.data;
    const data = rawData && typeof rawData === "object" ? (rawData as Record<string, unknown>) : {};
    handler({
      actionIdentifier: response.actionIdentifier || Notifications.DEFAULT_ACTION_IDENTIFIER,
      data,
    });
  };

  try {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      dispatch(response);
    });

    void Notifications.getLastNotificationResponseAsync()
      .then((last) => {
        if (last) dispatch(last);
      })
      .catch(() => undefined);

    return () => {
      active = false;
      sub.remove();
    };
  } catch {
    return () => undefined;
  }
}
