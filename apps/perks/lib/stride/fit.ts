/**
 * Pure TypeScript Garmin FIT binary parser, encoder, and multi-segment stitcher.
 * Implements the FIT Protocol v2.0 (14-byte header, CRC-16/FIT, definition/data
 * messages, compressed timestamps, developer fields skip) so StrideCoach and the
 * kch backend can parse, stitch, and emit standard `.fit` files accepted by
 * Intervals.icu and Strava without external binary dependencies.
 */

export const FIT_EPOCH_UNIX_SEC = 631_065_600; // 1989-12-31T00:00:00Z
const SEMICIRCLES_PER_DEGREE = 2_147_483_648 / 180;

const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401,
  0x5000, 0x9c01, 0x8801, 0x4400,
] as const;

export function fitCrc16(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0;
  for (let i = start; i < end; i++) {
    const byte = bytes[i]!;
    let tmp = CRC_TABLE[crc & 0x0f]!;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[byte & 0x0f]!;

    tmp = CRC_TABLE[crc & 0x0f]!;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[(byte >> 4) & 0x0f]!;
  }
  return crc & 0xffff;
}

export function unixMsToFitTimestamp(unixMs: number): number {
  return Math.max(0, Math.round(unixMs / 1000) - FIT_EPOCH_UNIX_SEC);
}

export function fitTimestampToUnixMs(fitSec: number): number {
  return (fitSec + FIT_EPOCH_UNIX_SEC) * 1000;
}

export type FitSportCode = {
  sport: number;
  subSport: number;
};

export function mapSportToFit(sport: string, isIndoor = false): FitSportCode {
  switch (sport.toLowerCase()) {
    case "run":
    case "running":
      return { sport: 1, subSport: isIndoor ? 1 : 0 };
    case "cycle":
    case "cycling":
      return { sport: 2, subSport: isIndoor ? 6 : 0 };
    case "swim":
    case "swimming":
      return { sport: 5, subSport: isIndoor ? 17 : 18 };
    case "strength":
    case "weighttraining":
      return { sport: 10, subSport: 20 };
    case "mobility":
    case "yoga":
    case "flexibility":
      return { sport: 10, subSport: 43 };
    case "walk":
    case "walking":
      return { sport: 11, subSport: 0 };
    case "ski":
    case "downhill_skiing":
      return { sport: 13, subSport: 0 };
    default:
      return { sport: 0, subSport: 0 };
  }
}

export function mapFitToSport(sportCode: number, subSportCode = 0): string {
  switch (sportCode) {
    case 1:
      return "run";
    case 2:
      return "cycle";
    case 5:
      return "swim";
    case 10:
      return subSportCode === 43 ? "mobility" : "strength";
    case 11:
      return "walk";
    case 13:
      return "ski";
    default:
      return "other";
  }
}

export interface FitRecordSample {
  /** Unix epoch milliseconds */
  timestampMs: number;
  latitudeDeg?: number;
  longitudeDeg?: number;
  altitudeM?: number;
  distanceM?: number;
  speedMps?: number;
  heartRateBpm?: number;
  /** Full steps-per-minute (SPM) for running, or RPM for cycling. */
  cadenceSpm?: number;
  powerWatts?: number;
  /** Milliseconds (GCT). */
  stanceTimeMs?: number;
  /** Centimeters (vertical oscillation). */
  verticalOscillationCm?: number;
  /** Millimeters (step/stride length). */
  stepLengthMm?: number;
}

export interface FitLapSummary {
  startTimeMs: number;
  endTimeMs: number;
  elapsedSec: number;
  timerSec: number;
  distanceM: number;
  avgSpeedMps?: number;
  maxSpeedMps?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  avgCadenceSpm?: number;
  avgPowerWatts?: number;
  maxPowerWatts?: number;
  totalAscentM?: number;
  totalDescentM?: number;
  totalCalories?: number;
}

export interface FitEventSample {
  timestampMs: number;
  /** 0 = timer */
  event: number;
  /** 0 = start, 1 = stop, 4 = stop_all */
  eventType: number;
}

export interface FitWorkoutData {
  sport: string;
  isIndoor?: boolean;
  startTimeMs: number;
  endTimeMs: number;
  totalElapsedSec: number;
  totalTimerSec: number;
  totalDistanceM: number;
  totalCalories?: number;
  totalAscentM?: number;
  totalDescentM?: number;
  avgSpeedMps?: number;
  maxSpeedMps?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  avgCadenceSpm?: number;
  avgPowerWatts?: number;
  maxPowerWatts?: number;
  avgStanceTimeMs?: number;
  avgVerticalOscillationCm?: number;
  avgStepLengthMm?: number;
  records: FitRecordSample[];
  laps: FitLapSummary[];
  events: FitEventSample[];
}

// ---------- Binary Writer ----------

class ByteWriter {
  private chunks: number[] = [];

  u8(v: number) {
    this.chunks.push(v & 0xff);
  }

  u16(v: number) {
    this.chunks.push(v & 0xff, (v >> 8) & 0xff);
  }

  u32(v: number) {
    this.chunks.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff);
  }

  s32(v: number) {
    const clamped = Math.trunc(v);
    this.u32(clamped >>> 0);
  }

  bytes(arr: Uint8Array | number[]) {
    for (let i = 0; i < arr.length; i++) {
      this.chunks.push(arr[i]! & 0xff);
    }
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.chunks);
  }
}

interface FieldDef {
  num: number;
  size: number;
  baseType: number;
}

function writeDefinition(w: ByteWriter, localNum: number, globalNum: number, fields: FieldDef[]) {
  w.u8(0x40 | (localNum & 0x0f)); // definition header
  w.u8(0); // reserved
  w.u8(0); // architecture: little-endian
  w.u16(globalNum);
  w.u8(fields.length);
  for (const f of fields) {
    w.u8(f.num);
    w.u8(f.size);
    w.u8(f.baseType);
  }
}

function clampU8(v: number | undefined, invalid = 0xff): number {
  if (v === undefined || !Number.isFinite(v)) return invalid;
  return Math.max(0, Math.min(254, Math.round(v)));
}

function clampU16(v: number | undefined, scale = 1, offset = 0, invalid = 0xffff): number {
  if (v === undefined || !Number.isFinite(v)) return invalid;
  return Math.max(0, Math.min(0xfffe, Math.round((v + offset) * scale)));
}

function clampU32(v: number | undefined, scale = 1, offset = 0, invalid = 0xffffffff): number {
  if (v === undefined || !Number.isFinite(v)) return invalid;
  return Math.max(0, Math.min(0xfffffffe, Math.round((v + offset) * scale)));
}

function degToSemicircles(deg: number | undefined): number {
  if (deg === undefined || !Number.isFinite(deg)) return 0x7fffffff;
  return Math.round(deg * SEMICIRCLES_PER_DEGREE);
}

/**
 * Encodes a `FitWorkoutData` structure into a spec-compliant Garmin FIT v2.0 file.
 */
export function encodeFitFile(workout: FitWorkoutData): Uint8Array {
  const body = new ByteWriter();
  const { sport, subSport } = mapSportToFit(workout.sport, workout.isIndoor);
  const isRunning = sport === 1;
  const startFit = unixMsToFitTimestamp(workout.startTimeMs);
  const endFit = unixMsToFitTimestamp(workout.endTimeMs);

  // 1. file_id (global 0, local 0)
  writeDefinition(body, 0, 0, [
    { num: 0, size: 1, baseType: 0x00 }, // type (4 = activity)
    { num: 1, size: 2, baseType: 0x84 }, // manufacturer (255 = dev)
    { num: 2, size: 2, baseType: 0x84 }, // product
    { num: 3, size: 4, baseType: 0x8c }, // serial_number
    { num: 4, size: 4, baseType: 0x86 }, // time_created
  ]);
  body.u8(0x00); // data local 0
  body.u8(4);
  body.u16(255);
  body.u16(1);
  body.u32(1);
  body.u32(startFit);

  // 2. event (global 21, local 1)
  writeDefinition(body, 1, 21, [
    { num: 253, size: 4, baseType: 0x86 }, // timestamp
    { num: 0, size: 1, baseType: 0x00 }, // event (0 = timer)
    { num: 1, size: 1, baseType: 0x00 }, // event_type (0=start, 1=stop, 4=stop_all)
    { num: 4, size: 1, baseType: 0x02 }, // event_group
  ]);

  // 3. record (global 20, local 2)
  writeDefinition(body, 2, 20, [
    { num: 253, size: 4, baseType: 0x86 }, // timestamp
    { num: 0, size: 4, baseType: 0x85 }, // position_lat
    { num: 1, size: 4, baseType: 0x85 }, // position_long
    { num: 2, size: 2, baseType: 0x84 }, // altitude
    { num: 3, size: 1, baseType: 0x02 }, // heart_rate
    { num: 4, size: 1, baseType: 0x02 }, // cadence
    { num: 5, size: 4, baseType: 0x86 }, // distance
    { num: 6, size: 2, baseType: 0x84 }, // speed
    { num: 7, size: 2, baseType: 0x84 }, // power
    { num: 39, size: 2, baseType: 0x84 }, // vertical_oscillation (mm * 10)
    { num: 41, size: 2, baseType: 0x84 }, // stance_time (ms * 10)
    { num: 85, size: 2, baseType: 0x84 }, // step_length (mm * 10)
  ]);

  // Emit interleaved timer events and records chronologically
  const events: FitEventSample[] =
    workout.events.length > 0
      ? [...workout.events].sort((a, b) => a.timestampMs - b.timestampMs)
      : [
          { timestampMs: workout.startTimeMs, event: 0, eventType: 0 },
          { timestampMs: workout.endTimeMs, event: 0, eventType: 4 },
        ];
  const records = [...workout.records].sort((a, b) => a.timestampMs - b.timestampMs);

  let evIdx = 0;
  const emitEvent = (ev: FitEventSample) => {
    body.u8(0x01); // data local 1
    body.u32(unixMsToFitTimestamp(ev.timestampMs));
    body.u8(ev.event);
    body.u8(ev.eventType);
    body.u8(0);
  };

  for (const rec of records) {
    while (evIdx < events.length && events[evIdx]!.timestampMs <= rec.timestampMs) {
      emitEvent(events[evIdx]!);
      evIdx++;
    }
    body.u8(0x02); // data local 2
    body.u32(unixMsToFitTimestamp(rec.timestampMs));
    body.s32(degToSemicircles(rec.latitudeDeg));
    body.s32(degToSemicircles(rec.longitudeDeg));
    body.u16(clampU16(rec.altitudeM, 5, 500));
    body.u8(clampU8(rec.heartRateBpm));
    body.u8(
      clampU8(
        rec.cadenceSpm !== undefined
          ? isRunning
            ? rec.cadenceSpm / 2
            : rec.cadenceSpm
          : undefined,
      ),
    );
    body.u32(clampU32(rec.distanceM, 100));
    body.u16(clampU16(rec.speedMps, 1000));
    body.u16(clampU16(rec.powerWatts, 1));
    body.u16(
      clampU16(
        rec.verticalOscillationCm !== undefined ? rec.verticalOscillationCm * 10 : undefined,
        10,
      ),
    );
    body.u16(clampU16(rec.stanceTimeMs, 10));
    body.u16(clampU16(rec.stepLengthMm, 10));
  }
  while (evIdx < events.length) {
    emitEvent(events[evIdx]!);
    evIdx++;
  }

  // 4. lap (global 19, local 3)
  const laps: FitLapSummary[] =
    workout.laps.length > 0
      ? workout.laps
      : [
          {
            startTimeMs: workout.startTimeMs,
            endTimeMs: workout.endTimeMs,
            elapsedSec: workout.totalElapsedSec,
            timerSec: workout.totalTimerSec,
            distanceM: workout.totalDistanceM,
            avgSpeedMps: workout.avgSpeedMps,
            maxSpeedMps: workout.maxSpeedMps,
            avgHeartRate: workout.avgHeartRate,
            maxHeartRate: workout.maxHeartRate,
            avgCadenceSpm: workout.avgCadenceSpm,
            avgPowerWatts: workout.avgPowerWatts,
            maxPowerWatts: workout.maxPowerWatts,
            totalAscentM: workout.totalAscentM,
            totalDescentM: workout.totalDescentM,
            totalCalories: workout.totalCalories,
          },
        ];

  writeDefinition(body, 3, 19, [
    { num: 254, size: 2, baseType: 0x84 }, // message_index
    { num: 253, size: 4, baseType: 0x86 }, // timestamp
    { num: 2, size: 4, baseType: 0x86 }, // start_time
    { num: 7, size: 4, baseType: 0x86 }, // total_elapsed_time
    { num: 8, size: 4, baseType: 0x86 }, // total_timer_time
    { num: 9, size: 4, baseType: 0x86 }, // total_distance
    { num: 11, size: 2, baseType: 0x84 }, // total_calories
    { num: 13, size: 2, baseType: 0x84 }, // avg_speed
    { num: 14, size: 2, baseType: 0x84 }, // max_speed
    { num: 15, size: 1, baseType: 0x02 }, // avg_heart_rate
    { num: 16, size: 1, baseType: 0x02 }, // max_heart_rate
    { num: 17, size: 1, baseType: 0x02 }, // avg_cadence
    { num: 19, size: 2, baseType: 0x84 }, // avg_power
    { num: 20, size: 2, baseType: 0x84 }, // max_power
    { num: 21, size: 2, baseType: 0x84 }, // total_ascent
    { num: 22, size: 2, baseType: 0x84 }, // total_descent
    { num: 24, size: 1, baseType: 0x00 }, // lap_trigger
    { num: 25, size: 1, baseType: 0x00 }, // sport
  ]);

  laps.forEach((lap, idx) => {
    body.u8(0x03); // data local 3
    body.u16(idx);
    body.u32(unixMsToFitTimestamp(lap.endTimeMs));
    body.u32(unixMsToFitTimestamp(lap.startTimeMs));
    body.u32(clampU32(lap.elapsedSec, 1000));
    body.u32(clampU32(lap.timerSec, 1000));
    body.u32(clampU32(lap.distanceM, 100));
    body.u16(clampU16(lap.totalCalories, 1));
    body.u16(clampU16(lap.avgSpeedMps, 1000));
    body.u16(clampU16(lap.maxSpeedMps, 1000));
    body.u8(clampU8(lap.avgHeartRate));
    body.u8(clampU8(lap.maxHeartRate));
    body.u8(
      clampU8(
        lap.avgCadenceSpm !== undefined
          ? isRunning
            ? lap.avgCadenceSpm / 2
            : lap.avgCadenceSpm
          : undefined,
      ),
    );
    body.u16(clampU16(lap.avgPowerWatts, 1));
    body.u16(clampU16(lap.maxPowerWatts, 1));
    body.u16(clampU16(lap.totalAscentM, 1));
    body.u16(clampU16(lap.totalDescentM, 1));
    body.u8(idx === laps.length - 1 ? 7 : 0);
    body.u8(sport);
  });

  // 5. session (global 18, local 4)
  writeDefinition(body, 4, 18, [
    { num: 254, size: 2, baseType: 0x84 }, // message_index
    { num: 253, size: 4, baseType: 0x86 }, // timestamp
    { num: 2, size: 4, baseType: 0x86 }, // start_time
    { num: 5, size: 1, baseType: 0x00 }, // sport
    { num: 6, size: 1, baseType: 0x00 }, // sub_sport
    { num: 7, size: 4, baseType: 0x86 }, // total_elapsed_time
    { num: 8, size: 4, baseType: 0x86 }, // total_timer_time
    { num: 9, size: 4, baseType: 0x86 }, // total_distance
    { num: 11, size: 2, baseType: 0x84 }, // total_calories
    { num: 14, size: 2, baseType: 0x84 }, // avg_speed
    { num: 15, size: 2, baseType: 0x84 }, // max_speed
    { num: 16, size: 1, baseType: 0x02 }, // avg_heart_rate
    { num: 17, size: 1, baseType: 0x02 }, // max_heart_rate
    { num: 18, size: 1, baseType: 0x02 }, // avg_cadence
    { num: 20, size: 2, baseType: 0x84 }, // avg_power
    { num: 21, size: 2, baseType: 0x84 }, // max_power
    { num: 22, size: 2, baseType: 0x84 }, // total_ascent
    { num: 23, size: 2, baseType: 0x84 }, // total_descent
    { num: 25, size: 2, baseType: 0x84 }, // first_lap_index
    { num: 26, size: 2, baseType: 0x84 }, // num_laps
    { num: 89, size: 2, baseType: 0x84 }, // avg_vertical_oscillation
    { num: 91, size: 2, baseType: 0x84 }, // avg_stance_time
    { num: 134, size: 2, baseType: 0x84 }, // avg_step_length
  ]);
  body.u8(0x04);
  body.u16(0);
  body.u32(endFit);
  body.u32(startFit);
  body.u8(sport);
  body.u8(subSport);
  body.u32(clampU32(workout.totalElapsedSec, 1000));
  body.u32(clampU32(workout.totalTimerSec, 1000));
  body.u32(clampU32(workout.totalDistanceM, 100));
  body.u16(clampU16(workout.totalCalories, 1));
  body.u16(clampU16(workout.avgSpeedMps, 1000));
  body.u16(clampU16(workout.maxSpeedMps, 1000));
  body.u8(clampU8(workout.avgHeartRate));
  body.u8(clampU8(workout.maxHeartRate));
  body.u8(
    clampU8(
      workout.avgCadenceSpm !== undefined
        ? isRunning
          ? workout.avgCadenceSpm / 2
          : workout.avgCadenceSpm
        : undefined,
    ),
  );
  body.u16(clampU16(workout.avgPowerWatts, 1));
  body.u16(clampU16(workout.maxPowerWatts, 1));
  body.u16(clampU16(workout.totalAscentM, 1));
  body.u16(clampU16(workout.totalDescentM, 1));
  body.u16(0);
  body.u16(laps.length);
  body.u16(
    clampU16(
      workout.avgVerticalOscillationCm !== undefined
        ? workout.avgVerticalOscillationCm * 10
        : undefined,
      10,
    ),
  );
  body.u16(clampU16(workout.avgStanceTimeMs, 10));
  body.u16(clampU16(workout.avgStepLengthMm, 10));

  // 6. activity (global 34, local 5)
  writeDefinition(body, 5, 34, [
    { num: 253, size: 4, baseType: 0x86 }, // timestamp
    { num: 0, size: 4, baseType: 0x86 }, // total_timer_time
    { num: 1, size: 2, baseType: 0x84 }, // num_sessions
    { num: 2, size: 1, baseType: 0x00 }, // type (0 = manual)
    { num: 3, size: 1, baseType: 0x00 }, // event (26 = activity)
    { num: 4, size: 1, baseType: 0x00 }, // event_type (1 = stop)
    { num: 5, size: 4, baseType: 0x86 }, // local_timestamp
  ]);
  body.u8(0x05);
  body.u32(endFit);
  body.u32(clampU32(workout.totalTimerSec, 1000));
  body.u16(1);
  body.u8(0);
  body.u8(26);
  body.u8(1);
  body.u32(endFit);

  const dataBytes = body.toUint8Array();

  // 14-byte FIT file header
  const header = new ByteWriter();
  header.u8(14);
  header.u8(0x20); // protocol 2.0
  header.u16(2140); // profile 21.40
  header.u32(dataBytes.length);
  header.bytes([0x2e, 0x46, 0x49, 0x54]); // ".FIT"
  const headerPrefix = header.toUint8Array();
  const headerCrc = fitCrc16(headerPrefix);
  header.u16(headerCrc);
  const fullHeader = header.toUint8Array();

  const out = new Uint8Array(fullHeader.length + dataBytes.length + 2);
  out.set(fullHeader, 0);
  out.set(dataBytes, fullHeader.length);
  const fileCrc = fitCrc16(out, 0, fullHeader.length + dataBytes.length);
  out[out.length - 2] = fileCrc & 0xff;
  out[out.length - 1] = (fileCrc >> 8) & 0xff;
  return out;
}

// ---------- Binary Parser ----------

interface LocalMsgDef {
  globalNum: number;
  bigEndian: boolean;
  fields: FieldDef[];
  devFields: Array<{ size: number }>;
}

function readNumericField(
  view: DataView,
  offset: number,
  size: number,
  baseType: number,
  littleEndian: boolean,
): number | undefined {
  const base = baseType & 0x1f;
  if (size === 1) {
    if (base === 1) {
      const v = view.getInt8(offset);
      return v === 0x7f ? undefined : v;
    }
    const v = view.getUint8(offset);
    if (base === 10) return v === 0 ? undefined : v; // uint8z
    return v === 0xff ? undefined : v;
  }
  if (size === 2) {
    if (base === 3) {
      const v = view.getInt16(offset, littleEndian);
      return v === 0x7fff ? undefined : v;
    }
    const v = view.getUint16(offset, littleEndian);
    if (base === 11) return v === 0 ? undefined : v; // uint16z
    return v === 0xffff ? undefined : v;
  }
  if (size === 4) {
    if (base === 5) {
      const v = view.getInt32(offset, littleEndian);
      return v === 0x7fffffff ? undefined : v;
    }
    if (base === 8) {
      const v = view.getFloat32(offset, littleEndian);
      return Number.isFinite(v) ? v : undefined;
    }
    const v = view.getUint32(offset, littleEndian);
    if (base === 12) return v === 0 ? undefined : v; // uint32z
    return v === 0xffffffff ? undefined : v;
  }
  return undefined;
}

/**
 * Parses a standard FIT binary (Garmin, HealthFit, or StrideCoach) into `FitWorkoutData`.
 */
export function parseFitFile(bytes: Uint8Array): FitWorkoutData {
  if (bytes.length < 16) throw new Error("FIT file too short");
  const headerSize = bytes[0]!;
  if (headerSize < 12 || headerSize > bytes.length - 2) {
    throw new Error(`Invalid FIT header size: ${headerSize}`);
  }
  const magic = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!);
  if (magic !== ".FIT") {
    throw new Error(`Invalid FIT magic header: ${magic}`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dataSize = view.getUint32(4, true);
  const dataEnd = Math.min(bytes.length - 2, headerSize + dataSize);

  const defs = new Map<number, LocalMsgDef>();
  const records: FitRecordSample[] = [];
  const laps: FitLapSummary[] = [];
  const events: FitEventSample[] = [];
  let sessionFields: Map<number, number> | null = null;
  let lastTimestamp = 0;

  let pos = headerSize;
  while (pos < dataEnd) {
    const header = bytes[pos++]!;
    if ((header & 0x80) !== 0) {
      // Compressed timestamp data message
      const localNum = (header >> 5) & 0x03;
      const timeOffset = header & 0x1f;
      const def = defs.get(localNum);
      if (!def) throw new Error(`Missing FIT definition for local message ${localNum}`);
      const base = lastTimestamp & ~0x1f;
      const ts = timeOffset >= (lastTimestamp & 0x1f) ? base + timeOffset : base + 32 + timeOffset;
      lastTimestamp = ts;

      const parsed = new Map<number, number>();
      parsed.set(253, ts);
      for (const f of def.fields) {
        if (pos + f.size > dataEnd) break;
        const val = readNumericField(view, pos, f.size, f.baseType, !def.bigEndian);
        if (val !== undefined) parsed.set(f.num, val);
        pos += f.size;
      }
      for (const df of def.devFields) pos += df.size;
      collectMessage(def.globalNum, parsed, records, laps, events, (s) => {
        sessionFields = s;
      });
      continue;
    }

    const isDefinition = (header & 0x40) !== 0;
    const hasDevData = (header & 0x20) !== 0;
    const localNum = header & 0x0f;

    if (isDefinition) {
      pos += 1; // reserved
      const arch = bytes[pos++]!;
      const bigEndian = arch === 1;
      const globalNum = view.getUint16(pos, !bigEndian);
      pos += 2;
      const numFields = bytes[pos++]!;
      const fields: FieldDef[] = [];
      for (let i = 0; i < numFields; i++) {
        fields.push({
          num: bytes[pos++]!,
          size: bytes[pos++]!,
          baseType: bytes[pos++]!,
        });
      }
      const devFields: Array<{ size: number }> = [];
      if (hasDevData) {
        const numDev = bytes[pos++]!;
        for (let i = 0; i < numDev; i++) {
          pos += 1; // field_num
          const size = bytes[pos++]!;
          pos += 1; // dev_data_index
          devFields.push({ size });
        }
      }
      defs.set(localNum, { globalNum, bigEndian, fields, devFields });
    } else {
      const def = defs.get(localNum);
      if (!def) throw new Error(`Missing FIT definition for local message ${localNum}`);
      const parsed = new Map<number, number>();
      for (const f of def.fields) {
        if (pos + f.size > dataEnd) break;
        const val = readNumericField(view, pos, f.size, f.baseType, !def.bigEndian);
        if (val !== undefined) parsed.set(f.num, val);
        pos += f.size;
      }
      for (const df of def.devFields) pos += df.size;
      const ts = parsed.get(253);
      if (ts !== undefined) lastTimestamp = ts;
      collectMessage(def.globalNum, parsed, records, laps, events, (s) => {
        sessionFields = s;
      });
    }
  }

  const sf = sessionFields as Map<number, number> | null;
  const sportCode = sf?.get(5) ?? 1;
  const subSportCode = sf?.get(6) ?? 0;
  const sport = mapFitToSport(sportCode, subSportCode);
  const isRunning = sportCode === 1;

  // Adjust running cadence (FIT stores half-SPM in running files)
  if (isRunning) {
    for (const r of records) {
      if (r.cadenceSpm !== undefined && r.cadenceSpm < 130) {
        r.cadenceSpm = r.cadenceSpm * 2;
      }
    }
    for (const l of laps) {
      if (l.avgCadenceSpm !== undefined && l.avgCadenceSpm < 130) {
        l.avgCadenceSpm = l.avgCadenceSpm * 2;
      }
    }
  }

  const firstRecTs = records[0]?.timestampMs;
  const lastRecTs = records[records.length - 1]?.timestampMs;
  const startTimeMs =
    sf?.get(2) !== undefined ? fitTimestampToUnixMs(sf.get(2)!) : (firstRecTs ?? Date.now());
  const endTimeMs =
    sf?.get(253) !== undefined ? fitTimestampToUnixMs(sf.get(253)!) : (lastRecTs ?? startTimeMs);

  const totalElapsedSec =
    sf?.get(7) !== undefined ? sf.get(7)! / 1000 : Math.max(0, (endTimeMs - startTimeMs) / 1000);
  const totalTimerSec = sf?.get(8) !== undefined ? sf.get(8)! / 1000 : totalElapsedSec;
  const totalDistanceM =
    sf?.get(9) !== undefined ? sf.get(9)! / 100 : (records[records.length - 1]?.distanceM ?? 0);

  const sessionCadence = sf?.get(18);
  const avgCadenceSpm =
    sessionCadence !== undefined
      ? isRunning && sessionCadence < 130
        ? sessionCadence * 2
        : sessionCadence
      : undefined;

  return {
    sport,
    isIndoor: subSportCode === 1 || subSportCode === 6 || subSportCode === 17,
    startTimeMs,
    endTimeMs,
    totalElapsedSec,
    totalTimerSec,
    totalDistanceM,
    totalCalories: sf?.get(11),
    totalAscentM: sf?.get(22),
    totalDescentM: sf?.get(23),
    avgSpeedMps: sf?.get(14) !== undefined ? sf.get(14)! / 1000 : undefined,
    maxSpeedMps: sf?.get(15) !== undefined ? sf.get(15)! / 1000 : undefined,
    avgHeartRate: sf?.get(16),
    maxHeartRate: sf?.get(17),
    avgCadenceSpm,
    avgPowerWatts: sf?.get(20),
    maxPowerWatts: sf?.get(21),
    avgVerticalOscillationCm: sf?.get(89) !== undefined ? sf.get(89)! / 100 : undefined,
    avgStanceTimeMs: sf?.get(91) !== undefined ? sf.get(91)! / 10 : undefined,
    avgStepLengthMm: sf?.get(134) !== undefined ? sf.get(134)! / 10 : undefined,
    records,
    laps,
    events,
  };
}

function collectMessage(
  globalNum: number,
  f: Map<number, number>,
  records: FitRecordSample[],
  laps: FitLapSummary[],
  events: FitEventSample[],
  onSession: (s: Map<number, number>) => void,
) {
  if (globalNum === 20) {
    const ts = f.get(253);
    if (ts === undefined) return;
    const altRaw = f.get(78) ?? f.get(2);
    const speedRaw = f.get(73) ?? f.get(6);
    const latRaw = f.get(0);
    const lonRaw = f.get(1);
    const voRaw = f.get(39);
    const gctRaw = f.get(41);
    const stepRaw = f.get(85);
    const distRaw = f.get(5);
    records.push({
      timestampMs: fitTimestampToUnixMs(ts),
      latitudeDeg: latRaw !== undefined ? latRaw / SEMICIRCLES_PER_DEGREE : undefined,
      longitudeDeg: lonRaw !== undefined ? lonRaw / SEMICIRCLES_PER_DEGREE : undefined,
      altitudeM: altRaw !== undefined ? altRaw / 5 - 500 : undefined,
      distanceM: distRaw !== undefined ? distRaw / 100 : undefined,
      speedMps: speedRaw !== undefined ? speedRaw / 1000 : undefined,
      heartRateBpm: f.get(3),
      cadenceSpm: f.get(4),
      powerWatts: f.get(7),
      verticalOscillationCm: voRaw !== undefined ? voRaw / 100 : undefined,
      stanceTimeMs: gctRaw !== undefined ? gctRaw / 10 : undefined,
      stepLengthMm: stepRaw !== undefined ? stepRaw / 10 : undefined,
    });
  } else if (globalNum === 19) {
    const startRaw = f.get(2);
    const endRaw = f.get(253);
    if (startRaw === undefined || endRaw === undefined) return;
    const elapsedSec = f.get(7) !== undefined ? f.get(7)! / 1000 : Math.max(0, endRaw - startRaw);
    laps.push({
      startTimeMs: fitTimestampToUnixMs(startRaw),
      endTimeMs: fitTimestampToUnixMs(endRaw),
      elapsedSec,
      timerSec: f.get(8) !== undefined ? f.get(8)! / 1000 : elapsedSec,
      distanceM: f.get(9) !== undefined ? f.get(9)! / 100 : 0,
      totalCalories: f.get(11),
      avgSpeedMps: f.get(13) !== undefined ? f.get(13)! / 1000 : undefined,
      maxSpeedMps: f.get(14) !== undefined ? f.get(14)! / 1000 : undefined,
      avgHeartRate: f.get(15),
      maxHeartRate: f.get(16),
      avgCadenceSpm: f.get(17),
      avgPowerWatts: f.get(19),
      maxPowerWatts: f.get(20),
      totalAscentM: f.get(21),
      totalDescentM: f.get(22),
    });
  } else if (globalNum === 21) {
    const ts = f.get(253);
    const ev = f.get(0);
    const evType = f.get(1);
    if (ts !== undefined && ev !== undefined && evType !== undefined) {
      events.push({ timestampMs: fitTimestampToUnixMs(ts), event: ev, eventType: evType });
    }
  } else if (globalNum === 18) {
    onSession(f);
  }
}

// ---------- Multi-Segment Stitcher ----------

function averageDefined(values: Array<number | undefined>): number | undefined {
  const valid = values.filter((v): v is number => v !== undefined && Number.isFinite(v));
  if (valid.length === 0) return undefined;
  return valid.reduce((sum, v) => sum + v, 0) / valid.length;
}

function maxDefined(values: Array<number | undefined>): number | undefined {
  const valid = values.filter((v): v is number => v !== undefined && Number.isFinite(v));
  if (valid.length === 0) return undefined;
  return Math.max(...valid);
}

function weightedAverage(
  parts: Array<{ value: number | undefined; weight: number }>,
): number | undefined {
  let num = 0;
  let den = 0;
  for (const p of parts) {
    if (p.value !== undefined && Number.isFinite(p.value) && p.weight > 0) {
      num += p.value * p.weight;
      den += p.weight;
    }
  }
  return den > 0 ? num / den : undefined;
}

export interface StitchResult {
  workout: FitWorkoutData;
  fitBytes: Uint8Array;
}

/**
 * Stitches 2+ chronologically ordered `.fit` segments into one continuous `.fit`
 * workout. Inserts timer stop/start events across pause gaps, offsets cumulative
 * distance cleanly, preserves per-segment laps, and recalculates session metrics.
 */
export function stitchFitFiles(fitBuffers: Uint8Array[]): StitchResult {
  if (fitBuffers.length < 2) {
    throw new Error("At least 2 FIT files are required to stitch.");
  }
  const segments = fitBuffers.map(parseFitFile).sort((a, b) => a.startTimeMs - b.startTimeMs);

  const mergedRecords: FitRecordSample[] = [];
  const mergedLaps: FitLapSummary[] = [];
  const mergedEvents: FitEventSample[] = [];

  let cumulativeDistanceOffset = 0;
  let totalTimerSec = 0;
  let totalCalories = 0;
  let hasCalories = false;
  let totalAscentM = 0;
  let hasAscent = false;
  let totalDescentM = 0;
  let hasDescent = false;

  segments.forEach((seg, segIndex) => {
    const segStartMs = seg.startTimeMs;
    const segEndMs = seg.endTimeMs;

    // Timer start for this segment
    mergedEvents.push({ timestampMs: segStartMs, event: 0, eventType: 0 });

    let maxSegDist = 0;
    for (const rec of seg.records) {
      const dist = rec.distanceM ?? 0;
      if (dist > maxSegDist) maxSegDist = dist;
      mergedRecords.push({
        ...rec,
        distanceM:
          rec.distanceM !== undefined ? rec.distanceM + cumulativeDistanceOffset : undefined,
      });
    }

    const segDist = Math.max(seg.totalDistanceM, maxSegDist);
    cumulativeDistanceOffset += segDist;
    totalTimerSec += seg.totalTimerSec;

    if (seg.totalCalories !== undefined) {
      totalCalories += seg.totalCalories;
      hasCalories = true;
    }
    if (seg.totalAscentM !== undefined) {
      totalAscentM += seg.totalAscentM;
      hasAscent = true;
    }
    if (seg.totalDescentM !== undefined) {
      totalDescentM += seg.totalDescentM;
      hasDescent = true;
    }

    if (seg.laps.length > 0) {
      mergedLaps.push(...seg.laps);
    } else {
      mergedLaps.push({
        startTimeMs: segStartMs,
        endTimeMs: segEndMs,
        elapsedSec: seg.totalElapsedSec,
        timerSec: seg.totalTimerSec,
        distanceM: segDist,
        avgSpeedMps: seg.avgSpeedMps,
        maxSpeedMps: seg.maxSpeedMps,
        avgHeartRate: seg.avgHeartRate,
        maxHeartRate: seg.maxHeartRate,
        avgCadenceSpm: seg.avgCadenceSpm,
        avgPowerWatts: seg.avgPowerWatts,
        maxPowerWatts: seg.maxPowerWatts,
        totalAscentM: seg.totalAscentM,
        totalDescentM: seg.totalDescentM,
        totalCalories: seg.totalCalories,
      });
    }

    // Timer stop (1 = pause stop between parts, 4 = stop_all at final end)
    mergedEvents.push({
      timestampMs: segEndMs,
      event: 0,
      eventType: segIndex === segments.length - 1 ? 4 : 1,
    });
  });

  const first = segments[0]!;
  const last = segments[segments.length - 1]!;
  const totalElapsedSec = Math.max(totalTimerSec, (last.endTimeMs - first.startTimeMs) / 1000);
  const totalDistanceM = cumulativeDistanceOffset;
  const avgSpeedMps =
    totalTimerSec > 0 && totalDistanceM > 0 ? totalDistanceM / totalTimerSec : undefined;

  const stitched: FitWorkoutData = {
    sport: first.sport,
    isIndoor: segments.every((s) => Boolean(s.isIndoor)),
    startTimeMs: first.startTimeMs,
    endTimeMs: last.endTimeMs,
    totalElapsedSec,
    totalTimerSec,
    totalDistanceM,
    totalCalories: hasCalories ? totalCalories : undefined,
    totalAscentM: hasAscent ? totalAscentM : undefined,
    totalDescentM: hasDescent ? totalDescentM : undefined,
    avgSpeedMps,
    maxSpeedMps: maxDefined([
      ...segments.map((s) => s.maxSpeedMps),
      ...mergedRecords.map((r) => r.speedMps),
    ]),
    avgHeartRate:
      averageDefined(mergedRecords.map((r) => r.heartRateBpm)) ??
      weightedAverage(segments.map((s) => ({ value: s.avgHeartRate, weight: s.totalTimerSec }))),
    maxHeartRate: maxDefined([
      ...segments.map((s) => s.maxHeartRate),
      ...mergedRecords.map((r) => r.heartRateBpm),
    ]),
    avgCadenceSpm:
      averageDefined(mergedRecords.map((r) => r.cadenceSpm)) ??
      weightedAverage(segments.map((s) => ({ value: s.avgCadenceSpm, weight: s.totalTimerSec }))),
    avgPowerWatts:
      averageDefined(mergedRecords.map((r) => r.powerWatts)) ??
      weightedAverage(segments.map((s) => ({ value: s.avgPowerWatts, weight: s.totalTimerSec }))),
    maxPowerWatts: maxDefined([
      ...segments.map((s) => s.maxPowerWatts),
      ...mergedRecords.map((r) => r.powerWatts),
    ]),
    avgStanceTimeMs:
      averageDefined(mergedRecords.map((r) => r.stanceTimeMs)) ??
      weightedAverage(segments.map((s) => ({ value: s.avgStanceTimeMs, weight: s.totalTimerSec }))),
    avgVerticalOscillationCm:
      averageDefined(mergedRecords.map((r) => r.verticalOscillationCm)) ??
      weightedAverage(
        segments.map((s) => ({ value: s.avgVerticalOscillationCm, weight: s.totalTimerSec })),
      ),
    avgStepLengthMm:
      averageDefined(mergedRecords.map((r) => r.stepLengthMm)) ??
      weightedAverage(segments.map((s) => ({ value: s.avgStepLengthMm, weight: s.totalTimerSec }))),
    records: mergedRecords,
    laps: mergedLaps,
    events: mergedEvents,
  };

  return {
    workout: stitched,
    fitBytes: encodeFitFile(stitched),
  };
}
