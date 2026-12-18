import { describe, expect, it } from "vitest";
import { encodeFitFile, fitCrc16, parseFitFile, stitchFitFiles, type FitWorkoutData } from "./fit";

function makeSegment(params: {
  startIso: string;
  durationSec: number;
  distanceM: number;
  avgHr: number;
  avgPower: number;
  cadenceSpm: number;
}): FitWorkoutData {
  const startMs = new Date(params.startIso).getTime();
  const steps = Math.max(2, Math.floor(params.durationSec / 60));
  const records = Array.from({ length: steps + 1 }, (_, i) => {
    const frac = i / steps;
    return {
      timestampMs: startMs + Math.round(frac * params.durationSec * 1000),
      latitudeDeg: 40.7128 + frac * 0.01,
      longitudeDeg: -73.957 + frac * 0.01,
      altitudeM: 12 + i,
      distanceM: frac * params.distanceM,
      speedMps: params.distanceM / params.durationSec,
      heartRateBpm: params.avgHr + (i % 3),
      cadenceSpm: params.cadenceSpm,
      powerWatts: params.avgPower,
      stanceTimeMs: 245,
      verticalOscillationCm: 8.4,
      stepLengthMm: 1120,
    };
  });

  return {
    sport: "run",
    isIndoor: false,
    startTimeMs: startMs,
    endTimeMs: startMs + params.durationSec * 1000,
    totalElapsedSec: params.durationSec,
    totalTimerSec: params.durationSec,
    totalDistanceM: params.distanceM,
    totalCalories: Math.round(params.distanceM * 0.065),
    totalAscentM: 25,
    totalDescentM: 20,
    avgSpeedMps: params.distanceM / params.durationSec,
    maxSpeedMps: (params.distanceM / params.durationSec) * 1.1,
    avgHeartRate: params.avgHr,
    maxHeartRate: params.avgHr + 5,
    avgCadenceSpm: params.cadenceSpm,
    avgPowerWatts: params.avgPower,
    maxPowerWatts: params.avgPower + 30,
    avgStanceTimeMs: 245,
    avgVerticalOscillationCm: 8.4,
    avgStepLengthMm: 1120,
    records,
    laps: [
      {
        startTimeMs: startMs,
        endTimeMs: startMs + params.durationSec * 1000,
        elapsedSec: params.durationSec,
        timerSec: params.durationSec,
        distanceM: params.distanceM,
        avgSpeedMps: params.distanceM / params.durationSec,
        avgHeartRate: params.avgHr,
        maxHeartRate: params.avgHr + 5,
        avgCadenceSpm: params.cadenceSpm,
        avgPowerWatts: params.avgPower,
      },
    ],
    events: [
      { timestampMs: startMs, event: 0, eventType: 0 },
      { timestampMs: startMs + params.durationSec * 1000, event: 0, eventType: 4 },
    ],
  };
}

describe("FIT encoder, parser, and multi-segment stitcher", () => {
  it("encodes a valid FIT v2.0 binary with valid header & file CRC and round-trips cleanly", () => {
    const seg = makeSegment({
      startIso: "2026-12-17T12:00:00Z",
      durationSec: 1800,
      distanceM: 5000,
      avgHr: 142,
      avgPower: 290,
      cadenceSpm: 176,
    });
    const bytes = encodeFitFile(seg);

    // Header magic and CRCs
    expect(bytes[0]).toBe(14);
    expect(String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!)).toBe(".FIT");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint16(12, true)).toBe(fitCrc16(bytes, 0, 12));
    expect(view.getUint16(bytes.length - 2, true)).toBe(fitCrc16(bytes, 0, bytes.length - 2));

    const parsed = parseFitFile(bytes);
    expect(parsed.sport).toBe("run");
    expect(parsed.totalDistanceM).toBeCloseTo(5000, 1);
    expect(parsed.totalTimerSec).toBeCloseTo(1800, 1);
    expect(parsed.avgHeartRate).toBe(142);
    expect(parsed.avgCadenceSpm).toBe(176);
    expect(parsed.avgPowerWatts).toBe(290);
    expect(parsed.avgStanceTimeMs).toBeCloseTo(245, 1);
    expect(parsed.avgVerticalOscillationCm).toBeCloseTo(8.4, 1);
    expect(parsed.records.length).toBe(seg.records.length);
    expect(parsed.records[0]!.latitudeDeg).toBeCloseTo(40.7128, 4);
  });

  it("stitches two stopped/restarted segments with pause gap, cumulative distance offset, and valid CRC", () => {
    // Part 1: 12:00 - 12:20 (20 min, 3200m), 5-min stop gap, Part 2: 12:25 - 12:55 (30 min, 4800m)
    const part1 = encodeFitFile(
      makeSegment({
        startIso: "2026-12-17T12:00:00Z",
        durationSec: 1200,
        distanceM: 3200,
        avgHr: 138,
        avgPower: 280,
        cadenceSpm: 174,
      }),
    );
    const part2 = encodeFitFile(
      makeSegment({
        startIso: "2026-12-17T12:25:00Z",
        durationSec: 1800,
        distanceM: 4800,
        avgHr: 152,
        avgPower: 310,
        cadenceSpm: 180,
      }),
    );

    // Deliberately pass out of order to verify chronological sorting
    const { workout, fitBytes } = stitchFitFiles([part2, part1]);
    const reparsed = parseFitFile(fitBytes);

    expect(workout.totalDistanceM).toBeCloseTo(8000, 1);
    expect(workout.totalTimerSec).toBeCloseTo(3000, 1); // 20 + 30 min moving
    expect(workout.totalElapsedSec).toBeCloseTo(3300, 1); // 55 min elapsed (5 min pause)
    expect(reparsed.totalDistanceM).toBeCloseTo(8000, 1);
    expect(reparsed.totalTimerSec).toBeCloseTo(3000, 1);
    expect(reparsed.totalElapsedSec).toBeCloseTo(3300, 1);
    expect(reparsed.laps.length).toBe(2);

    // Verify timer events contain start -> pause stop -> resume start -> stop_all
    expect(reparsed.events.map((e) => e.eventType)).toEqual([0, 1, 0, 4]);

    // Verify Part 2's first record starts at >= 3200m and final record ends at 8000m
    const lastRec = reparsed.records[reparsed.records.length - 1]!;
    expect(lastRec.distanceM).toBeCloseTo(8000, 1);
    const part2FirstRec = reparsed.records.find(
      (r) => r.timestampMs >= new Date("2026-12-17T12:25:00Z").getTime(),
    );
    expect(part2FirstRec?.distanceM).toBeCloseTo(3200, 1);
  });
});
