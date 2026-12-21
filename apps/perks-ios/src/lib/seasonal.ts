/**
 * Lightweight, date-driven holiday theming for the Overview screen.
 *
 * Pure (no React Native imports) so it can be unit tested with Vitest.
 * Driven by the server's `today` (YYYY-MM-DD) so the season matches the
 * rest of the dashboard rather than the device clock.
 */

export type SeasonKind = "christmas" | "newyear";

export type SeasonalTheme = {
  kind: SeasonKind;
  /** Short festive greeting shown in the Overview pill. */
  greeting: string;
  /** Leading emoji for the greeting pill. */
  emoji: string;
  /** Glyphs the particle layer cycles through. */
  particles: readonly string[];
  /** Particle colors (cycled) per appearance; low-opacity glyph tints keep it subtle. */
  particleColors: { light: readonly string[]; dark: readonly string[] };
  /** Pill tint pair for light / dark appearance. */
  pill: {
    light: { bg: string; ink: string; border: string };
    dark: { bg: string; ink: string; border: string };
  };
};

const CHRISTMAS_PARTICLES = ["❄", "❅", "❆", "·"] as const;
const NEW_YEAR_PARTICLES = ["✦", "✧", "•", "★"] as const;

function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

/**
 * Christmas season: Dec 1 – Dec 26.
 * New Year season: Dec 27 – Jan 7.
 * Returns `null` for the rest of the year.
 */
export function getSeasonalTheme(isoDate: string): SeasonalTheme | null {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return null;
  const { year, month, day } = parsed;

  if (month === 12 && day <= 26) {
    const greeting =
      day === 24 ? "Merry Christmas Eve" : day === 25 ? "Merry Christmas" : "Happy Holidays";
    return {
      kind: "christmas",
      greeting,
      emoji: day === 24 || day === 25 ? "🎄" : "❄️",
      particles: CHRISTMAS_PARTICLES,
      particleColors: {
        light: ["#7FB2E8", "#A7C9EE", "#D9505E", "#3FA866"],
        dark: ["#FFFFFF", "#CFE6FF", "#9CC9FF", "#FF8A80"],
      },
      pill: {
        light: { bg: "rgba(52, 199, 89, 0.12)", ink: "#1B7A36", border: "rgba(215, 0, 21, 0.22)" },
        dark: { bg: "rgba(48, 209, 88, 0.16)", ink: "#7EE2A0", border: "rgba(255, 105, 97, 0.32)" },
      },
    };
  }

  if ((month === 12 && day >= 27) || (month === 1 && day <= 7)) {
    const nextYear = month === 12 ? year + 1 : year;
    const greeting =
      month === 12 && day === 31 ? "Happy New Year’s Eve" : `Happy New Year ${nextYear}`;
    return {
      kind: "newyear",
      greeting,
      emoji: month === 12 && day === 31 ? "🥂" : "🎉",
      particles: NEW_YEAR_PARTICLES,
      particleColors: {
        light: ["#E0A800", "#FF9500", "#AF52DE", "#32ADE6"],
        dark: ["#FFD60A", "#FF9F0A", "#BF5AF2", "#64D2FF"],
      },
      pill: {
        light: {
          bg: "rgba(255, 214, 10, 0.16)",
          ink: "#8A6A00",
          border: "rgba(255, 159, 10, 0.32)",
        },
        dark: {
          bg: "rgba(255, 214, 10, 0.14)",
          ink: "#FFD60A",
          border: "rgba(255, 214, 10, 0.30)",
        },
      },
    };
  }

  return null;
}

export type ParticleSpec = {
  glyph: string;
  color: string;
  /** Horizontal start position as a 0–1 fraction of the container width. */
  x: number;
  size: number;
  /** Full fall duration in ms. */
  duration: number;
  /** Initial delay in ms so particles don't fall in lockstep. */
  delay: number;
  /** Horizontal sway amplitude in pt. */
  sway: number;
  opacity: number;
};

/** Deterministic pseudo-random layout so particles look scattered but never jump between renders. */
export function buildParticles(
  theme: SeasonalTheme,
  count: number,
  isDark = false,
): ParticleSpec[] {
  const colors = isDark ? theme.particleColors.dark : theme.particleColors.light;
  let seed = theme.kind === "christmas" ? 1225 : 2027;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  return Array.from({ length: Math.max(0, count) }, (_, i) => ({
    glyph: theme.particles[i % theme.particles.length],
    color: colors[i % colors.length],
    x: (i + 0.15 + rand() * 0.7) / count,
    size: 9 + Math.round(rand() * 6),
    duration: 7000 + Math.round(rand() * 5000),
    delay: Math.round(rand() * 6000),
    sway: 4 + Math.round(rand() * 8),
    opacity: 0.35 + rand() * 0.3,
  }));
}
