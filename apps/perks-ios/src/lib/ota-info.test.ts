import { describe, expect, it, vi } from "vitest";

vi.mock("expo-updates", () => ({
  isEnabled: true,
  runtimeVersion: "0.3.0",
  channel: "production",
  updateId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  isEmbeddedLaunch: false,
  createdAt: new Date("2026-12-13T19:30:00Z"),
  checkForUpdateAsync: vi.fn(),
  fetchUpdateAsync: vi.fn(),
  reloadAsync: vi.fn(),
}));

import {
  formatOtaBundleLabel,
  formatOtaDebugLine,
  formatOtaTimestamp,
  formatShortUpdateId,
} from "./ota-info";

describe("ota-info helpers", () => {
  it("shortens update UUIDs cleanly", () => {
    expect(formatShortUpdateId("a1b2c3d4-e5f6-7890-abcd-ef1234567890")).toBe("a1b2c3d4");
    expect(formatShortUpdateId(null)).toBe("embedded");
  });

  it("formats readable OTA bundle labels and debug lines", () => {
    const snapshot = {
      appVersion: "0.3.0",
      runtimeVersion: "0.3.0",
      channel: "production",
      otaBuild: "#42 (28d1e62)",
      updateId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
      shortUpdateId: "a1b2c3d4",
      isEmbeddedLaunch: false,
      isEnabled: true,
      createdAt: new Date("2026-12-13T19:30:00Z"),
    };

    expect(formatOtaBundleLabel(snapshot)).toBe("#42 (28d1e62)");
    expect(formatOtaDebugLine(snapshot)).toBe("v0.3.0 · OTA #42 (28d1e62) · a1b2c3d4 · production");
    expect(
      formatOtaBundleLabel({
        otaBuild: null,
        isEmbeddedLaunch: true,
        shortUpdateId: "embedded",
        isEnabled: true,
      }),
    ).toBe("Embedded binary");
    expect(formatOtaTimestamp(snapshot.createdAt)).toMatch(/Dec 13/);
    expect(formatOtaTimestamp(null)).toBeNull();
  });
});
