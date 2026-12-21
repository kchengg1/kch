import { describe, expect, it } from "vitest";
import {
  areOverlappingDuplicateRuns,
  findDuplicateRunGroups,
  pickCanonicalWorkout,
  scoreWorkoutRichness,
  type DeduplicableWorkout,
} from "./dedup";

function makeRun(overrides: Partial<DeduplicableWorkout> = {}): DeduplicableWorkout {
  return {
    id: "hk_default",
    sport: "run",
    startAt: new Date("2026-12-17T20:12:12.000Z"),
    endAt: new Date("2026-12-17T21:14:07.000Z"),
    movingSec: 3630.59,
    distanceM: 10700.02,
    isStitched: false,
    avgHr: 146,
    avgPowerW: 243,
    gctMs: 226,
    verticalOscCm: 9.38,
    strideLengthIn: 43.76,
    weatherTempC: 5.4,
    rpe: null,
    feel: null,
    pain: null,
    notes: null,
    stravaActivityId: null,
    intervalsActivityId: null,
    hasFit: true,
    createdAt: new Date("2026-12-18T04:22:59.000Z"),
    ...overrides,
  };
}

describe("Stride overlapping-run deduplication", () => {
  it("detects the Dec 17 Strava HealthKit writeback duplicating the stitched 6.65 mi run and keeps the stitched row", () => {
    const stitched = makeRun({
      id: "stitch_793211e0-07a",
      isStitched: true,
      startAt: new Date("2026-12-17T20:12:12.000Z"),
      endAt: new Date("2026-12-17T21:14:07.000Z"),
      movingSec: 3630.59,
      distanceM: 10700.02,
      intervalsActivityId: "i224283848",
    });

    const stravaWriteback = makeRun({
      id: "hk_2D23A6C6-84B3-4241-AE08-C3BA038BB6CE",
      isStitched: false,
      startAt: new Date("2026-12-17T20:12:12.000Z"),
      endAt: new Date("2026-12-17T21:14:06.000Z"),
      movingSec: 3714,
      distanceM: 10701.4,
      avgHr: null,
      avgPowerW: null,
      gctMs: null,
      verticalOscCm: null,
      strideLengthIn: null,
      weatherTempC: null,
      intervalsActivityId: "i224208428",
      createdAt: new Date("2026-12-18T15:33:58.000Z"),
    });

    expect(areOverlappingDuplicateRuns(stitched, stravaWriteback)).toBe(true);
    expect(scoreWorkoutRichness(stitched)).toBeGreaterThan(scoreWorkoutRichness(stravaWriteback));

    const { winner, loser } = pickCanonicalWorkout(stravaWriteback, stitched);
    expect(winner.id).toBe(stitched.id);
    expect(loser.id).toBe(stravaWriteback.id);

    const groups = findDuplicateRunGroups([stravaWriteback, stitched]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.winner.id).toBe(stitched.id);
    expect(groups[0]!.losers.map((l) => l.id)).toEqual([stravaWriteback.id]);
  });

  it("does NOT deduplicate consecutive separate run segments (warmup + main set) that should remain stitchable", () => {
    const seg1 = makeRun({
      id: "hk_seg1",
      startAt: new Date("2026-12-17T20:12:12.273Z"),
      endAt: new Date("2026-12-17T20:25:03.248Z"),
      movingSec: 747.4,
      distanceM: 2067.48,
    });
    const seg2 = makeRun({
      id: "hk_seg2",
      startAt: new Date("2026-12-17T20:26:03.535Z"),
      endAt: new Date("2026-12-17T21:14:06.705Z"),
      movingSec: 2883.2,
      distanceM: 8632.54,
    });

    expect(areOverlappingDuplicateRuns(seg1, seg2)).toBe(false);
    expect(findDuplicateRunGroups([seg1, seg2])).toHaveLength(0);
  });

  it("does NOT deduplicate morning and evening double runs on the same day", () => {
    const amRun = makeRun({
      id: "hk_am",
      startAt: new Date("2026-12-19T12:00:00Z"),
      endAt: new Date("2026-12-19T12:45:00Z"),
      movingSec: 2700,
      distanceM: 8046,
    });
    const pmRun = makeRun({
      id: "hk_pm",
      startAt: new Date("2026-12-19T22:00:00Z"),
      endAt: new Date("2026-12-19T22:45:00Z"),
      movingSec: 2700,
      distanceM: 8046,
    });

    expect(areOverlappingDuplicateRuns(amRun, pmRun)).toBe(false);
  });

  it("catches a stray raw segment overlapping inside an already-stitched run", () => {
    const stitched = makeRun({
      id: "stitch_abc",
      isStitched: true,
      startAt: new Date("2026-12-17T20:12:12.000Z"),
      endAt: new Date("2026-12-17T21:14:07.000Z"),
      distanceM: 10700.02,
    });
    const rawSeg2 = makeRun({
      id: "hk_seg2",
      isStitched: false,
      startAt: new Date("2026-12-17T20:26:03.535Z"),
      endAt: new Date("2026-12-17T21:14:06.705Z"),
      distanceM: 8632.54,
    });

    expect(areOverlappingDuplicateRuns(stitched, rawSeg2)).toBe(true);
    expect(pickCanonicalWorkout(stitched, rawSeg2).winner.id).toBe(stitched.id);
  });

  it("prefers a native Apple Watch run over an unstitched Strava writeback regardless of arrival order", () => {
    const watchRun = makeRun({
      id: "hk_watch",
      startAt: new Date("2026-12-20T15:34:00Z"),
      endAt: new Date("2026-12-20T16:04:16Z"),
      movingSec: 1758,
      distanceM: 5137,
    });
    const stravaRun = makeRun({
      id: "hk_strava",
      startAt: new Date("2026-12-20T15:34:02Z"),
      endAt: new Date("2026-12-20T16:04:16Z"),
      movingSec: 1814,
      distanceM: 5140,
      avgHr: null,
      avgPowerW: null,
      gctMs: null,
      verticalOscCm: null,
      strideLengthIn: null,
      weatherTempC: null,
    });

    expect(areOverlappingDuplicateRuns(watchRun, stravaRun)).toBe(true);
    expect(pickCanonicalWorkout(stravaRun, watchRun).winner.id).toBe(watchRun.id);
  });

  it("ignores non-run sports", () => {
    const s1 = makeRun({ id: "hk_s1", sport: "strength", distanceM: 0 });
    const s2 = makeRun({ id: "hk_s2", sport: "strength", distanceM: 0 });
    expect(areOverlappingDuplicateRuns(s1, s2)).toBe(false);
  });
});
