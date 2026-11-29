import { describe, expect, it } from "vitest";
import {
  hasCrossedSwipeThreshold,
  resolveSwipeOfferAction,
  shouldClaimHorizontalSwipe,
} from "./offer-swipe";

describe("offer-swipe helpers (iOS)", () => {
  describe("shouldClaimHorizontalSwipe", () => {
    it("claims clear horizontal swipes left or right", () => {
      expect(shouldClaimHorizontalSwipe(18, 4)).toBe(true);
      expect(shouldClaimHorizontalSwipe(-22, 6)).toBe(true);
    });

    it("ignores taps, tiny jitters, and vertical scrolling", () => {
      expect(shouldClaimHorizontalSwipe(0, 0)).toBe(false);
      expect(shouldClaimHorizontalSwipe(8, 0)).toBe(false);
      expect(shouldClaimHorizontalSwipe(14, 14)).toBe(false);
      expect(shouldClaimHorizontalSwipe(15, 35)).toBe(false);
    });
  });

  describe("hasCrossedSwipeThreshold", () => {
    it("detects when drag crosses 30% of row width", () => {
      expect(hasCrossedSwipeThreshold(107, 360)).toBe(false);
      expect(hasCrossedSwipeThreshold(108, 360)).toBe(true);
      expect(hasCrossedSwipeThreshold(-110, 360)).toBe(true);
    });

    it("falls back to 360pt when width has not been measured", () => {
      expect(hasCrossedSwipeThreshold(108, 0)).toBe(true);
      expect(hasCrossedSwipeThreshold(90, 0)).toBe(false);
    });
  });

  describe("resolveSwipeOfferAction", () => {
    it("commits right swipe as used and left swipe as dismissed past distance threshold", () => {
      expect(resolveSwipeOfferAction(120, 0.05, 360)).toBe("used");
      expect(resolveSwipeOfferAction(-120, -0.05, 360)).toBe("dismissed");
    });

    it("commits fast intentional flicks even before full distance threshold", () => {
      expect(resolveSwipeOfferAction(52, 0.8, 360)).toBe("used");
      expect(resolveSwipeOfferAction(-52, -0.8, 360)).toBe("dismissed");
    });

    it("ignores short drags and tiny twitches", () => {
      expect(resolveSwipeOfferAction(0, 0, 360)).toBeNull();
      expect(resolveSwipeOfferAction(60, 0.2, 360)).toBeNull();
      expect(resolveSwipeOfferAction(-60, -0.2, 360)).toBeNull();
      expect(resolveSwipeOfferAction(24, 1.1, 360)).toBeNull();
    });

    it("cancels if the user flicks back toward center mid-swipe", () => {
      expect(resolveSwipeOfferAction(125, -0.9, 360)).toBeNull();
      expect(resolveSwipeOfferAction(-125, 0.9, 360)).toBeNull();
    });
  });
});
