CREATE TABLE "stride_daily_metric" (
	"date" date PRIMARY KEY NOT NULL,
	"rhr_bpm" double precision,
	"hrv_sdnn_ms" double precision,
	"respiration_brpm" double precision,
	"spo2_pct" double precision,
	"wrist_temp_c" double precision,
	"total_steps" integer,
	"running_steps" integer,
	"non_run_steps" integer,
	"active_kcal" double precision,
	"exercise_min" integer,
	"stand_hours" integer,
	"mindful_min" integer,
	"weight_kg" double precision,
	"vo2_max" double precision,
	"source" text DEFAULT 'stridecoach' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stride_oauth_token" (
	"provider" text PRIMARY KEY NOT NULL,
	"access_token" text NOT NULL,
	"refresh_token" text,
	"expires_at" timestamp,
	"meta_json" jsonb,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stride_raw_segment" (
	"id" text PRIMARY KEY NOT NULL,
	"healthkit_uuid" text NOT NULL,
	"canonical_workout_id" text,
	"sport" text NOT NULL,
	"title" text NOT NULL,
	"start_at" timestamp NOT NULL,
	"end_at" timestamp NOT NULL,
	"duration_sec" double precision NOT NULL,
	"distance_m" double precision DEFAULT 0 NOT NULL,
	"fit_drive_file_id" text,
	"fit_gzip_base64" text,
	"raw_metrics_json" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "stride_raw_segment_healthkit_uuid_unique" UNIQUE("healthkit_uuid")
);
--> statement-breakpoint
CREATE TABLE "stride_sleep_night" (
	"date" date PRIMARY KEY NOT NULL,
	"source" text DEFAULT 'apple_health' NOT NULL,
	"sleep_start" timestamp,
	"sleep_end" timestamp,
	"in_bed_sec" integer,
	"asleep_sec" integer,
	"rem_sec" integer,
	"core_sec" integer,
	"deep_sec" integer,
	"awake_sec" integer,
	"efficiency" double precision,
	"wake_count" integer,
	"was_normalized" boolean DEFAULT false NOT NULL,
	"es_overnight_hrv_ms" double precision,
	"es_sleep_fitness_score" integer,
	"es_respiration_brpm" double precision,
	"es_heart_rate_bpm" double precision,
	"es_bed_temp_c" double precision,
	"es_room_temp_c" double precision,
	"es_raw_json" jsonb,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stride_strength_log" (
	"id" text PRIMARY KEY NOT NULL,
	"workout_id" text,
	"date" date NOT NULL,
	"template_name" text,
	"exercise" text NOT NULL,
	"sets" integer,
	"reps" text,
	"weight_lb" double precision,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stride_workout" (
	"id" text PRIMARY KEY NOT NULL,
	"sport" text NOT NULL,
	"title" text NOT NULL,
	"start_at" timestamp NOT NULL,
	"end_at" timestamp NOT NULL,
	"moving_sec" double precision NOT NULL,
	"elapsed_sec" double precision NOT NULL,
	"distance_m" double precision DEFAULT 0 NOT NULL,
	"elev_gain_m" double precision,
	"elev_loss_m" double precision,
	"avg_pace_sec_per_mi" double precision,
	"gap_sec_per_mi" double precision,
	"avg_hr" double precision,
	"max_hr" double precision,
	"avg_cadence_spm" double precision,
	"avg_power_w" double precision,
	"max_power_w" double precision,
	"gct_ms" double precision,
	"vertical_osc_cm" double precision,
	"vertical_ratio_pct" double precision,
	"stride_length_in" double precision,
	"workout_steps" integer,
	"active_kcal" double precision,
	"weather_temp_c" double precision,
	"weather_humidity_pct" integer,
	"is_indoor" boolean DEFAULT false NOT NULL,
	"hr_source" text,
	"is_external_hr_strap" boolean DEFAULT false NOT NULL,
	"suspected_cadence_lock" boolean DEFAULT false NOT NULL,
	"cadence_lock_reason" text,
	"training_load" double precision,
	"ef_gap" double precision,
	"ef_power" double precision,
	"shoe_name" text,
	"rpe" integer,
	"feel" integer,
	"pain" integer,
	"pain_notes" text,
	"notes" text,
	"treadmill_distance_m" double precision,
	"treadmill_incline_pct" double precision,
	"is_stitched" boolean DEFAULT false NOT NULL,
	"source_segment_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"fit_drive_file_id" text,
	"fit_gzip_base64" text,
	"intervals_activity_id" text,
	"intervals_synced_at" timestamp,
	"strava_activity_id" text,
	"strava_upload_id" text,
	"strava_publish_status" text DEFAULT 'draft' NOT NULL,
	"strava_error" text,
	"strava_published_at" timestamp,
	"source" text DEFAULT 'stridecoach' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stride_raw_segment" ADD CONSTRAINT "stride_raw_segment_canonical_workout_id_stride_workout_id_fk" FOREIGN KEY ("canonical_workout_id") REFERENCES "public"."stride_workout"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stride_strength_log" ADD CONSTRAINT "stride_strength_log_workout_id_stride_workout_id_fk" FOREIGN KEY ("workout_id") REFERENCES "public"."stride_workout"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stride_raw_segment_canonical_idx" ON "stride_raw_segment" USING btree ("canonical_workout_id");--> statement-breakpoint
CREATE INDEX "stride_raw_segment_start_at_idx" ON "stride_raw_segment" USING btree ("start_at");--> statement-breakpoint
CREATE INDEX "stride_strength_log_date_idx" ON "stride_strength_log" USING btree ("date");--> statement-breakpoint
CREATE INDEX "stride_strength_log_workout_idx" ON "stride_strength_log" USING btree ("workout_id");--> statement-breakpoint
CREATE INDEX "stride_workout_start_at_idx" ON "stride_workout" USING btree ("start_at");--> statement-breakpoint
CREATE INDEX "stride_workout_sport_idx" ON "stride_workout" USING btree ("sport");--> statement-breakpoint
CREATE INDEX "stride_workout_strava_status_idx" ON "stride_workout" USING btree ("strava_publish_status");