import type { ComponentProps } from "react";
import type Ionicons from "@expo/vector-icons/Ionicons";

export type IoniconName = ComponentProps<typeof Ionicons>["name"];

/**
 * Maps Apple SF Symbol names used in Perks to crisp Ionicons equivalents
 * rendered on Android (and non-iOS platforms).
 */
export const SF_SYMBOL_TO_IONICON: Record<string, IoniconName> = {
  "arrow.down.right.and.arrow.up.left": "contract-outline",
  "arrow.right": "arrow-forward",
  "arrow.triangle.2.circlepath": "sync-outline",
  "arrow.up.left.and.arrow.down.right": "expand-outline",
  "arrow.up.right": "trending-up",
  "arrow.uturn.backward": "return-up-back",
  bell: "notifications-outline",
  "bell.badge": "notifications-outline",
  "bell.badge.fill": "notifications",
  "bell.fill": "notifications",
  "bell.slash": "notifications-off-outline",
  "calendar.badge.clock": "calendar-outline",
  "chart.line.uptrend.xyaxis": "trending-up",
  "chart.xyaxis.line": "stats-chart-outline",
  checkmark: "checkmark",
  "checkmark.circle": "checkmark-circle-outline",
  "checkmark.circle.fill": "checkmark-circle",
  "checkmark.shield.fill": "shield-checkmark",
  "chevron.down": "chevron-down",
  "chevron.left": "chevron-back",
  "chevron.right": "chevron-forward",
  "chevron.up": "chevron-up",
  clock: "time-outline",
  "clock.badge.exclamationmark": "time-outline",
  creditcard: "card-outline",
  "creditcard.fill": "card",
  "doc.on.clipboard": "clipboard-outline",
  "doc.text.magnifyingglass": "scan-outline",
  "envelope.badge.fill": "mail",
  "exclamationmark.circle.fill": "alert-circle",
  "exclamationmark.triangle.fill": "warning",
  faceid: "finger-print",
  "flame.fill": "flame",
  gearshape: "settings-outline",
  "gift.fill": "gift",
  globe: "globe-outline",
  "hand.wave.fill": "hand-right",
  house: "home-outline",
  "house.fill": "home",
  link: "link-outline",
  "list.bullet": "list",
  "lock.shield.fill": "shield-checkmark",
  magnifyingglass: "search",
  "megaphone.fill": "megaphone",
  "moon.fill": "moon",
  "newspaper.fill": "newspaper",
  "paperplane.fill": "paper-plane",
  "person.2": "people-outline",
  "person.2.fill": "people",
  "person.badge.plus": "person-add",
  plus: "add",
  "plus.circle": "add-circle-outline",
  "rectangle.stack": "albums-outline",
  "rectangle.stack.fill": "albums",
  rosette: "ribbon-outline",
  sparkles: "sparkles",
  "square.and.arrow.up": "share-outline",
  "sun.max": "today-outline",
  "sun.max.fill": "today",
  tag: "pricetag-outline",
  "tag.fill": "pricetag",
  "ticket.fill": "ticket",
  trash: "trash-outline",
  "tray.and.arrow.down": "download-outline",
  "trophy.fill": "trophy",
  "wave.3.right": "wifi",
  xmark: "close",
  "xmark.circle.fill": "close-circle",
};

export const SF_SYMBOL_ROTATION: Readonly<Record<string, string>> = {
  // Ionicons `wifi` points upward; rotating 90deg clockwise renders sideways NFC/contactless waves.
  "wave.3.right": "90deg",
};

export function getAndroidIoniconName(sfSymbol: string): IoniconName | null {
  return SF_SYMBOL_TO_IONICON[sfSymbol] ?? null;
}

export function getAndroidIconRotation(sfSymbol: string): string | null {
  return SF_SYMBOL_ROTATION[sfSymbol] ?? null;
}
