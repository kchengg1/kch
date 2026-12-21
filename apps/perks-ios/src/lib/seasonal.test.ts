import { describe, expect, it } from "vitest";
import { buildParticles, getSeasonalTheme } from "./seasonal";

describe("getSeasonalTheme", () => {
  it("returns null outside the holiday window", () => {
    expect(getSeasonalTheme("2026-11-30")).toBeNull();
    expect(getSeasonalTheme("2026-07-04")).toBeNull();
    expect(getSeasonalTheme("2027-01-08")).toBeNull();
    expect(getSeasonalTheme("not-a-date")).toBeNull();
  });

  it("uses the Christmas theme from Dec 1 through Dec 26", () => {
    expect(getSeasonalTheme("2026-12-01")?.kind).toBe("christmas");
    expect(getSeasonalTheme("2026-12-20")?.greeting).toBe("Happy Holidays");
    expect(getSeasonalTheme("2026-12-24")?.greeting).toBe("Merry Christmas Eve");
    expect(getSeasonalTheme("2026-12-25")?.greeting).toBe("Merry Christmas");
    expect(getSeasonalTheme("2026-12-26")?.kind).toBe("christmas");
  });

  it("switches to New Year from Dec 27 through Jan 7 with the upcoming year", () => {
    expect(getSeasonalTheme("2026-12-27")?.kind).toBe("newyear");
    expect(getSeasonalTheme("2026-12-28")?.greeting).toBe("Happy New Year 2027");
    expect(getSeasonalTheme("2026-12-31")?.greeting).toBe("Happy New Year’s Eve");
    expect(getSeasonalTheme("2027-01-01")?.greeting).toBe("Happy New Year 2027");
    expect(getSeasonalTheme("2027-01-07")?.kind).toBe("newyear");
  });
});

describe("buildParticles", () => {
  it("is deterministic and stays within bounds", () => {
    const theme = getSeasonalTheme("2026-12-20");
    expect(theme).not.toBeNull();
    const a = buildParticles(theme!, 12);
    const b = buildParticles(theme!, 12);
    expect(a).toEqual(b);
    expect(a).toHaveLength(12);
    for (const p of a) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1);
      expect(p.opacity).toBeLessThanOrEqual(0.65);
      expect(theme!.particles).toContain(p.glyph);
    }
  });
});

describe("buildParticles appearance", () => {
  it("uses the dark palette when requested", () => {
    const theme = getSeasonalTheme("2026-12-31")!;
    const dark = buildParticles(theme, 4, true).map((p) => p.color);
    expect(dark).toEqual([...theme.particleColors.dark]);
  });
});
