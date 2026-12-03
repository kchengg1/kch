import { describe, expect, it } from "vitest";
import {
  buildInviteShareText,
  buildInviteUrl,
  normalizeInviteEmail,
  normalizeInviteName,
  normalizeTestflightUrl,
} from "./invites";

describe("invites helpers", () => {
  it("normalises and validates invite emails", () => {
    expect(normalizeInviteEmail("  Nick.Pan@Example.COM ")).toBe("nick.pan@example.com");
    expect(normalizeInviteEmail("")).toBeNull();
    expect(normalizeInviteEmail("not-an-email")).toBeNull();
    expect(normalizeInviteEmail("nick@localhost")).toBeNull();
    expect(normalizeInviteEmail("nick pan@example.com")).toBeNull();
  });

  it("normalises optional friend names", () => {
    expect(normalizeInviteName("  Nick   Pan  ")).toBe("Nick Pan");
    expect(normalizeInviteName("   ")).toBe("");
    expect(normalizeInviteName("A".repeat(120)).length).toBe(80);
  });

  it("builds invite sign-up URLs cleanly", () => {
    expect(buildInviteUrl("https://kch-six.vercel.app/", "tok_123")).toBe(
      "https://kch-six.vercel.app/signup?invite=tok_123",
    );
    expect(buildInviteUrl("https://kch-six.vercel.app", "a+b/c")).toBe(
      "https://kch-six.vercel.app/signup?invite=a%2Bb%2Fc",
    );
  });

  it("validates optional TestFlight URLs", () => {
    expect(normalizeTestflightUrl("https://testflight.apple.com/join/abc123")).toBe(
      "https://testflight.apple.com/join/abc123",
    );
    expect(normalizeTestflightUrl("http://insecure.example.com")).toBeNull();
    expect(normalizeTestflightUrl("   ")).toBeNull();
    expect(normalizeTestflightUrl(undefined)).toBeNull();
  });

  it("builds share text with optional name and TestFlight link", () => {
    expect(
      buildInviteShareText({
        appName: "Perks",
        inviteeName: "Nick Pan",
        signupUrl: "https://kch-six.vercel.app/signup?invite=tok",
      }),
    ).toBe(
      "Hey Nick, join me on Perks to track credit card perks and offers: https://kch-six.vercel.app/signup?invite=tok",
    );

    expect(
      buildInviteShareText({
        appName: "Perks",
        signupUrl: "https://kch-six.vercel.app/signup?invite=tok",
        testflightUrl: "https://testflight.apple.com/join/abc",
      }),
    ).toContain("iPhone app (TestFlight): https://testflight.apple.com/join/abc");
  });
});
