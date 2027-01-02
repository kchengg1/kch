import { describe, expect, it } from "vitest";
import {
  buildSafeIntervalsUploadUrl,
  isPastIntervalsGraceWindow,
  isStravaPublishEnabled,
  matchIntervalsActivityCandidate,
  sanitizeIntervalsActivityPatch,
  validateStitchSegments,
} from "./guardrails";

describe("Stride Cloud backend guardrails", () => {
  it("disables direct Strava publishing by default and only enables on exact 'true'", () => {
    expect(isStravaPublishEnabled({})).toBe(false);
    expect(isStravaPublishEnabled({ STRIDE_ENABLE_STRAVA_PUBLISH: "false" })).toBe(false);
    expect(isStravaPublishEnabled({ STRIDE_ENABLE_STRAVA_PUBLISH: "1" })).toBe(false);
    expect(isStravaPublishEnabled({ STRIDE_ENABLE_STRAVA_PUBLISH: "true" })).toBe(true);
    expect(isStravaPublishEnabled({ STRIDE_ENABLE_STRAVA_PUBLISH: " TRUE " })).toBe(true);
  });

  it("never serializes description on Intervals.icu upload URLs or activity PUT payloads", () => {
    const url = buildSafeIntervalsUploadUrl({
      athleteId: "i12345",
      name: "Morning Run · 6.2 mi",
      externalId: "hk_abc",
    });
    expect(url.searchParams.get("name")).toBe("Morning Run · 6.2 mi");
    expect(url.searchParams.get("external_id")).toBe("hk_abc");
    expect(url.searchParams.has("description")).toBe(false);

    const sanitized = sanitizeIntervalsActivityPatch({
      name: "Threshold Cruise",
      description: "--- StrideCoach Check-In --- SECRET",
      icu_rpe: 7,
      feel: 2,
    });
    expect(sanitized).toEqual({
      name: "Threshold Cruise",
      icu_rpe: 7,
      feel: 2,
    });
    expect("description" in sanitized).toBe(false);
  });

  it("validates stitch segments: allows same-sport contiguous segments and blocks mixed sports or large gaps", () => {
    const valid = validateStitchSegments([
      {
        id: "seg_1",
        sport: "run",
        startAt: new Date("2026-12-20T12:00:00Z"),
        endAt: new Date("2026-12-20T12:20:00Z"),
      },
      {
        id: "seg_2",
        sport: "run",
        startAt: new Date("2026-12-20T12:25:00Z"),
        endAt: new Date("2026-12-20T13:05:00Z"),
      },
    ]);
    expect(valid).toEqual({ ok: true });

    const mixedSport = validateStitchSegments([
      {
        id: "seg_1",
        sport: "run",
        startAt: new Date("2026-12-20T12:00:00Z"),
        endAt: new Date("2026-12-20T12:30:00Z"),
      },
      {
        id: "seg_2",
        sport: "strength",
        startAt: new Date("2026-12-20T12:40:00Z"),
        endAt: new Date("2026-12-20T13:15:00Z"),
      },
    ]);
    expect(mixedSport.ok).toBe(false);

    const multiDayGap = validateStitchSegments([
      {
        id: "seg_1",
        sport: "run",
        startAt: new Date("2026-12-20T12:00:00Z"),
        endAt: new Date("2026-12-20T12:40:00Z"),
      },
      {
        id: "seg_2",
        sport: "run",
        startAt: new Date("2026-12-22T12:00:00Z"),
        endAt: new Date("2026-12-22T12:40:00Z"),
      },
    ]);
    expect(multiDayGap.ok).toBe(false);

    const amPmDouble = validateStitchSegments([
      {
        id: "seg_am",
        sport: "run",
        startAt: new Date("2026-12-20T12:00:00Z"),
        endAt: new Date("2026-12-20T12:45:00Z"),
      },
      {
        id: "seg_pm",
        sport: "run",
        startAt: new Date("2026-12-20T22:00:00Z"),
        endAt: new Date("2026-12-20T22:45:00Z"),
      },
    ]);
    expect(amPmDouble.ok).toBe(false);
  });

  it("enforces the 15-minute grace window and matches existing Intervals.icu runs to avoid duplicate uploads", () => {
    const now = new Date("2026-12-20T13:00:00Z");
    expect(isPastIntervalsGraceWindow(new Date("2026-12-20T12:52:00Z"), now)).toBe(false);
    expect(isPastIntervalsGraceWindow(new Date("2026-12-20T12:44:00Z"), now)).toBe(true);

    const matched = matchIntervalsActivityCandidate(
      {
        sport: "run",
        startAt: new Date("2026-12-20T12:00:00Z"),
        movingSec: 2400,
        distanceM: 8046,
      },
      [
        {
          id: "i-yoga",
          type: "Yoga",
          start_date: "2026-12-20T12:00:00Z",
          moving_time: 2400,
          distance: 0,
        },
        {
          id: "i-strava-run",
          type: "Run",
          start_date: "2026-12-20T12:01:00Z",
          moving_time: 2410,
          distance: 8090,
          strava_id: "99887766",
        },
      ],
    );
    expect(matched?.id).toBe("i-strava-run");

    const noDistanceMatch = matchIntervalsActivityCandidate(
      {
        sport: "run",
        startAt: new Date("2026-12-20T12:00:00Z"),
        movingSec: 2400,
        distanceM: 16093,
      },
      [
        {
          id: "i-short-run",
          type: "Run",
          start_date: "2026-12-20T12:00:30Z",
          moving_time: 2400,
          distance: 8090,
        },
      ],
    );
    expect(noDistanceMatch).toBeNull();
  });
});
