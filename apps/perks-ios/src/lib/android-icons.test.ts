import { describe, expect, it } from "vitest";
import ioniconsGlyphMap from "@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json";
import {
  getAndroidIconRotation,
  getAndroidIoniconName,
  SF_SYMBOL_TO_IONICON,
} from "./android-icons";

describe("Android SF Symbol -> Ionicons mapping", () => {
  it("maps every entry to a valid Ionicons glyph", () => {
    const glyphs = ioniconsGlyphMap as Record<string, number>;
    const entries = Object.entries(SF_SYMBOL_TO_IONICON);
    expect(entries.length).toBeGreaterThanOrEqual(35);

    for (const [sfSymbol, ionicon] of entries) {
      expect(
        glyphs[ionicon],
        `Invalid Ionicon "${ionicon}" for SF Symbol "${sfSymbol}"`,
      ).toBeTypeOf("number");
    }
  });

  it("covers all tab bar, navigation, and biometric symbols", () => {
    const required = [
      "house",
      "house.fill",
      "creditcard",
      "creditcard.fill",
      "tag",
      "tag.fill",
      "sparkles",
      "person.2",
      "person.2.fill",
      "faceid",
      "gearshape",
      "magnifyingglass",
      "plus",
      "xmark",
      "chevron.right",
      "checkmark.circle.fill",
    ];
    for (const sym of required) {
      expect(
        getAndroidIoniconName(sym),
        `Missing Android icon mapping for "${sym}"`,
      ).not.toBeNull();
    }
    expect(getAndroidIoniconName("faceid")).toBe("finger-print");
    expect(getAndroidIconRotation("wave.3.right")).toBe("90deg");
    expect(getAndroidIconRotation("house")).toBeNull();
    expect(getAndroidIoniconName("nonexistent.symbol.name")).toBeNull();
  });
});
