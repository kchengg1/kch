/**
 * Tables for the StrideCoach health, sleep, workout, and .fit archive pipeline.
 * Canonical workouts live in `stride_workout`; immutable HealthKit segments live in
 * `stride_raw_segment` so stopped/restarted runs can be stitched cleanly without
 * double-counting or mutating Apple Health.
 */
import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const strideDailyMetric = pgTable("stride_daily_metric", {
  /** Local calendar date YYYY-MM-DD. */
  date: date("date", { mode: "string" }).primaryKey(),
  rhrBpm: doublePrecision("rhr_bpm"),
  hrvSdnnMs: doublePrecision("hrv_sdnn_ms"),
  respirationBrpm: doublePrecision("respiration_brpm"),
  spo2Pct: doublePrecision("spo2_pct"),
  wristTempC: doublePrecision("wrist_temp_c"),
  totalSteps: integer("total_steps"),
  runningSteps: integer("running_steps"),
  nonRunSteps: integer("non_run_steps"),
  activeKcal: doublePrecision("active_kcal"),
  exerciseMin: integer("exercise_min"),
  standHours: integer("stand_hours"),
  mindfulMin: integer("mindful_min"),
  weightKg: doublePrecision("weight_kg"),
  vo2Max: doublePrecision("vo2_max"),
  /** stridecoach | healthfit_backfill */
  source: text("source").notNull().default("stridecoach"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const strideSleepNight = pgTable("stride_sleep_night", {
  /** Wake-up calendar date YYYY-MM-DD. */
  date: date("date", { mode: "string" }).primaryKey(),
  /** eight_sleep_native | eight_sleep_hk | apple_watch | healthfit_backfill */
  source: text("source").notNull().default("apple_health"),
  sleepStart: timestamp("sleep_start"),
  sleepEnd: timestamp("sleep_end"),
  inBedSec: integer("in_bed_sec"),
  asleepSec: integer("asleep_sec"),
  remSec: integer("rem_sec"),
  coreSec: integer("core_sec"),
  deepSec: integer("deep_sec"),
  awakeSec: integer("awake_sec"),
  /** 0..1 */
  efficiency: doublePrecision("efficiency"),
  wakeCount: integer("wake_count"),
  wasNormalized: boolean("was_normalized").notNull().default(false),
  /** Native Eight Sleep cloud fields not written to Apple Health. */
  esOvernightHrvMs: doublePrecision("es_overnight_hrv_ms"),
  esSleepFitnessScore: integer("es_sleep_fitness_score"),
  esRespirationBrpm: doublePrecision("es_respiration_brpm"),
  esHeartRateBpm: doublePrecision("es_heart_rate_bpm"),
  esBedTempC: doublePrecision("es_bed_temp_c"),
  esRoomTempC: doublePrecision("es_room_temp_c"),
  esRawJson: jsonb("es_raw_json").$type<Record<string, unknown> | null>(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const strideWorkout = pgTable(
  "stride_workout",
  {
    id: text("id").primaryKey(),
    /** run | strength | mobility | cycle | swim | walk | ski | other */
    sport: text("sport").notNull(),
    title: text("title").notNull(),
    startAt: timestamp("start_at").notNull(),
    endAt: timestamp("end_at").notNull(),
    movingSec: doublePrecision("moving_sec").notNull(),
    elapsedSec: doublePrecision("elapsed_sec").notNull(),
    distanceM: doublePrecision("distance_m").notNull().default(0),
    elevGainM: doublePrecision("elev_gain_m"),
    elevLossM: doublePrecision("elev_loss_m"),
    avgPaceSecPerMi: doublePrecision("avg_pace_sec_per_mi"),
    gapSecPerMi: doublePrecision("gap_sec_per_mi"),
    avgHr: doublePrecision("avg_hr"),
    maxHr: doublePrecision("max_hr"),
    avgCadenceSpm: doublePrecision("avg_cadence_spm"),
    avgPowerW: doublePrecision("avg_power_w"),
    maxPowerW: doublePrecision("max_power_w"),
    gctMs: doublePrecision("gct_ms"),
    verticalOscCm: doublePrecision("vertical_osc_cm"),
    verticalRatioPct: doublePrecision("vertical_ratio_pct"),
    strideLengthIn: doublePrecision("stride_length_in"),
    workoutSteps: integer("workout_steps"),
    activeKcal: doublePrecision("active_kcal"),
    weatherTempC: doublePrecision("weather_temp_c"),
    weatherHumidityPct: integer("weather_humidity_pct"),
    isIndoor: boolean("is_indoor").notNull().default(false),
    hrSource: text("hr_source"),
    isExternalHrStrap: boolean("is_external_hr_strap").notNull().default(false),
    suspectedCadenceLock: boolean("suspected_cadence_lock").notNull().default(false),
    cadenceLockReason: text("cadence_lock_reason"),
    trainingLoad: doublePrecision("training_load"),
    efGap: doublePrecision("ef_gap"),
    efPower: doublePrecision("ef_power"),
    shoeName: text("shoe_name"),
    rpe: integer("rpe"),
    feel: integer("feel"),
    pain: integer("pain"),
    painNotes: text("pain_notes"),
    notes: text("notes"),
    treadmillDistanceM: doublePrecision("treadmill_distance_m"),
    treadmillInclinePct: doublePrecision("treadmill_incline_pct"),
    isStitched: boolean("is_stitched").notNull().default(false),
    sourceSegmentIds: jsonb("source_segment_ids").$type<string[]>().notNull().default([]),
    fitDriveFileId: text("fit_drive_file_id"),
    /** Gzipped base64 fallback when Google Drive OAuth is not configured yet. */
    fitGzipBase64: text("fit_gzip_base64"),
    intervalsActivityId: text("intervals_activity_id"),
    intervalsSyncedAt: timestamp("intervals_synced_at"),
    stravaActivityId: text("strava_activity_id"),
    stravaUploadId: text("strava_upload_id"),
    /** draft | uploading | published | skipped | error */
    stravaPublishStatus: text("strava_publish_status").notNull().default("draft"),
    stravaError: text("strava_error"),
    stravaPublishedAt: timestamp("strava_published_at"),
    /** stridecoach | stitched | healthfit_backfill */
    source: text("source").notNull().default("stridecoach"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("stride_workout_start_at_idx").on(t.startAt),
    index("stride_workout_sport_idx").on(t.sport),
    index("stride_workout_strava_status_idx").on(t.stravaPublishStatus),
  ],
);

export const strideRawSegment = pgTable(
  "stride_raw_segment",
  {
    id: text("id").primaryKey(),
    healthkitUuid: text("healthkit_uuid").notNull().unique(),
    canonicalWorkoutId: text("canonical_workout_id").references(() => strideWorkout.id, {
      onDelete: "set null",
    }),
    sport: text("sport").notNull(),
    title: text("title").notNull(),
    startAt: timestamp("start_at").notNull(),
    endAt: timestamp("end_at").notNull(),
    durationSec: doublePrecision("duration_sec").notNull(),
    distanceM: doublePrecision("distance_m").notNull().default(0),
    fitDriveFileId: text("fit_drive_file_id"),
    fitGzipBase64: text("fit_gzip_base64"),
    rawMetricsJson: jsonb("raw_metrics_json").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("stride_raw_segment_canonical_idx").on(t.canonicalWorkoutId),
    index("stride_raw_segment_start_at_idx").on(t.startAt),
  ],
);

export const strideStrengthLog = pgTable(
  "stride_strength_log",
  {
    id: text("id").primaryKey(),
    workoutId: text("workout_id").references(() => strideWorkout.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    templateName: text("template_name"),
    exercise: text("exercise").notNull(),
    sets: integer("sets"),
    reps: text("reps"),
    weightLb: doublePrecision("weight_lb"),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("stride_strength_log_date_idx").on(t.date),
    index("stride_strength_log_workout_idx").on(t.workoutId),
  ],
);

export const strideOauthToken = pgTable("stride_oauth_token", {
  /** strava | google_drive | eight_sleep */
  provider: text("provider").primaryKey(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  expiresAt: timestamp("expires_at"),
  metaJson: jsonb("meta_json").$type<Record<string, unknown> | null>(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
