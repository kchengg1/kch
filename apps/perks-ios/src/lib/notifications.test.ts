import { describe, expect, it } from "vitest";
import {
  extractQuickActionCredit,
  formatHourLabel,
  formatRelativeNotificationTime,
  isWrappedCollapsed,
  nextWrappedPref,
  parseDeepLinkUrl,
  shouldShowPushOptInBanner,
} from "./notifications-helpers";

describe("parseDeepLinkUrl", () => {
  it("parses web /dashboard/* deep links", () => {
    expect(parseDeepLinkUrl("/dashboard/cards/card_123")).toEqual({
      kind: "card",
      cardId: "card_123",
    });
    expect(parseDeepLinkUrl("/dashboard/offers")).toEqual({ kind: "offers" });
    expect(parseDeepLinkUrl("/dashboard/people")).toEqual({ kind: "people" });
    expect(parseDeepLinkUrl("/dashboard/points")).toEqual({ kind: "points" });
    expect(parseDeepLinkUrl("/dashboard/points/certificates")).toEqual({ kind: "certificates" });
    expect(parseDeepLinkUrl("/dashboard/pick")).toEqual({ kind: "pick" });
    expect(parseDeepLinkUrl("/dashboard/catch-up")).toEqual({ kind: "catchUp" });
    expect(parseDeepLinkUrl("/dashboard/catch-up?cardId=card_9")).toEqual({
      kind: "catchUp",
      cardId: "card_9",
    });
    expect(parseDeepLinkUrl("/dashboard/news")).toEqual({ kind: "news" });
    expect(parseDeepLinkUrl("/dashboard/settings")).toEqual({ kind: "settings" });
    expect(parseDeepLinkUrl("/dashboard/notifications")).toEqual({ kind: "notifications" });
    expect(parseDeepLinkUrl("/dashboard/year-end?tab=jan1")).toEqual({
      kind: "yearEnd",
      tab: "jan1",
    });
    expect(parseDeepLinkUrl("/dashboard")).toEqual({ kind: "tab", tab: "today" });
    expect(parseDeepLinkUrl("/dashboard/insights")).toEqual({ kind: "tab", tab: "insights" });
    expect(parseDeepLinkUrl("/dashboard/wallet")).toEqual({ kind: "tab", tab: "wallet" });
  });

  it("parses native perks:// and full https:// URLs", () => {
    expect(parseDeepLinkUrl("perks://pick")).toEqual({ kind: "pick" });
    expect(parseDeepLinkUrl("perks://cards/amex-plat")).toEqual({
      kind: "card",
      cardId: "amex-plat",
    });
    expect(parseDeepLinkUrl("perks://offers")).toEqual({ kind: "offers" });
    expect(parseDeepLinkUrl("perks://people")).toEqual({ kind: "people" });
    expect(parseDeepLinkUrl("perks://catch-up")).toEqual({ kind: "catchUp" });
    expect(parseDeepLinkUrl("perks://news")).toEqual({ kind: "news" });
    expect(parseDeepLinkUrl("perks://settings")).toEqual({ kind: "settings" });
    expect(parseDeepLinkUrl("perks://")).toEqual({ kind: "tab", tab: "today" });
    expect(
      parseDeepLinkUrl("https://kch-six.vercel.app/dashboard/cards/card_42?from=push"),
    ).toEqual({
      kind: "card",
      cardId: "card_42",
    });
  });

  it("returns null for invalid or unsupported URLs", () => {
    expect(parseDeepLinkUrl(null)).toBeNull();
    expect(parseDeepLinkUrl(undefined)).toBeNull();
    expect(parseDeepLinkUrl("")).toBeNull();
    expect(parseDeepLinkUrl("mailto:test@example.com")).toBeNull();
    expect(parseDeepLinkUrl("/unknown/route")).toBeNull();
  });
});

describe("extractQuickActionCredit", () => {
  it("extracts benefitId, periodKey, and optional amountCents", () => {
    expect(
      extractQuickActionCredit({
        benefitId: "ben_1",
        periodKey: "2026-12",
        amountCents: 1500,
      }),
    ).toEqual({
      benefitId: "ben_1",
      periodKey: "2026-12",
      amountCents: 1500,
    });

    expect(
      extractQuickActionCredit({
        benefitId: "ben_2",
        periodKey: "2026-Q4",
      }),
    ).toEqual({
      benefitId: "ben_2",
      periodKey: "2026-Q4",
    });
  });

  it("returns null when required identifiers are missing", () => {
    expect(extractQuickActionCredit(null)).toBeNull();
    expect(extractQuickActionCredit({ benefitId: "ben_1" })).toBeNull();
    expect(extractQuickActionCredit({ periodKey: "2026-12" })).toBeNull();
  });
});

describe("shouldShowPushOptInBanner", () => {
  const now = new Date("2026-12-20T15:00:00Z");

  it("shows when user has cards, no registered device, undetermined permission, and not recently dismissed", () => {
    expect(
      shouldShowPushOptInBanner({
        openCardCount: 2,
        hasRegisteredDevice: false,
        permissionStatus: "undetermined",
        dismissedAtIso: null,
        now,
      }),
    ).toBe(true);
  });

  it("hides when user has 0 cards, already registered, denied, or recently dismissed", () => {
    expect(
      shouldShowPushOptInBanner({
        openCardCount: 0,
        hasRegisteredDevice: false,
        permissionStatus: "undetermined",
        dismissedAtIso: null,
        now,
      }),
    ).toBe(false);

    expect(
      shouldShowPushOptInBanner({
        openCardCount: 3,
        hasRegisteredDevice: true,
        permissionStatus: "granted",
        dismissedAtIso: null,
        now,
      }),
    ).toBe(false);

    expect(
      shouldShowPushOptInBanner({
        openCardCount: 3,
        hasRegisteredDevice: false,
        permissionStatus: "denied",
        dismissedAtIso: null,
        now,
      }),
    ).toBe(false);

    expect(
      shouldShowPushOptInBanner({
        openCardCount: 3,
        hasRegisteredDevice: false,
        permissionStatus: "undetermined",
        dismissedAtIso: "2026-12-15T15:00:00Z", // 5 days ago (< 14 day cooldown)
        now,
      }),
    ).toBe(false);
  });

  it("shows again after the 14-day cooldown expires", () => {
    expect(
      shouldShowPushOptInBanner({
        openCardCount: 1,
        hasRegisteredDevice: false,
        permissionStatus: "undetermined",
        dismissedAtIso: "2026-12-01T15:00:00Z", // 19 days ago
        now,
      }),
    ).toBe(true);
  });
});

describe("notification formatting helpers", () => {
  it("formats relative notification timestamps", () => {
    const now = new Date("2026-12-20T15:00:00Z");
    expect(formatRelativeNotificationTime("2026-12-20T14:59:45Z", now)).toBe("Just now");
    expect(formatRelativeNotificationTime("2026-12-20T14:48:00Z", now)).toBe("12m ago");
    expect(formatRelativeNotificationTime("2026-12-20T12:00:00Z", now)).toBe("3h ago");
    expect(formatRelativeNotificationTime("2026-12-18T15:00:00Z", now)).toBe("2d ago");
    expect(formatRelativeNotificationTime("2026-11-15T12:00:00Z", now)).toBe("Nov 15");
  });

  it("formats 24h hours as readable 12h labels", () => {
    expect(formatHourLabel(0)).toBe("12:00 AM");
    expect(formatHourLabel(9)).toBe("9:00 AM");
    expect(formatHourLabel(12)).toBe("12:00 PM");
    expect(formatHourLabel(22)).toBe("10:00 PM");
  });
});

describe("Monthly Wrapped collapse window", () => {
  it("defaults to expanded on days 1-7 and collapsed on days 8-31", () => {
    expect(isWrappedCollapsed("2026-12-01", "2026-11", null)).toBe(false);
    expect(isWrappedCollapsed("2026-12-07", "2026-11", null)).toBe(false);
    expect(isWrappedCollapsed("2026-12-08", "2026-11", null)).toBe(true);
    expect(isWrappedCollapsed("2026-12-27", "2026-11", null)).toBe(true);
  });

  it("honors explicit open/closed overrides for the matching month only", () => {
    expect(isWrappedCollapsed("2026-12-03", "2026-11", "closed:2026-11")).toBe(true);
    expect(isWrappedCollapsed("2026-12-20", "2026-11", "open:2026-11")).toBe(false);
    // Stale override from an earlier month falls back to the current date window
    expect(isWrappedCollapsed("2027-01-02", "2026-12", "closed:2026-11")).toBe(false);
    expect(isWrappedCollapsed("2027-01-15", "2026-12", "open:2026-11")).toBe(true);

    expect(nextWrappedPref("2026-11", true)).toBe("open:2026-11");
    expect(nextWrappedPref("2026-11", false)).toBe("closed:2026-11");
  });
});
