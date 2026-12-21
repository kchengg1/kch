CREATE TABLE "perks_mobile_push_token" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token" text NOT NULL,
	"platform" text NOT NULL,
	"device_name" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "perks_mobile_push_token_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "perks_notification" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"url" text DEFAULT '/dashboard' NOT NULL,
	"actor_user_id" text,
	"dedupe_key" text,
	"meta_json" text DEFAULT '{}' NOT NULL,
	"read_at" timestamp,
	"dismissed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "perks_settings" ADD COLUMN "notify_expiring" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "perks_settings" ADD COLUMN "notify_resets" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "perks_settings" ADD COLUMN "notify_group" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "perks_settings" ADD COLUMN "notify_card_news" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "perks_settings" ADD COLUMN "notify_hour_et" integer DEFAULT 9 NOT NULL;--> statement-breakpoint
ALTER TABLE "perks_settings" ADD COLUMN "quiet_start_hour" integer DEFAULT 22 NOT NULL;--> statement-breakpoint
ALTER TABLE "perks_settings" ADD COLUMN "quiet_end_hour" integer DEFAULT 8 NOT NULL;--> statement-breakpoint
ALTER TABLE "perks_settings" ADD COLUMN "last_auto_push_on" date;--> statement-breakpoint
ALTER TABLE "perks_settings" ADD COLUMN "last_winback_on" date;--> statement-breakpoint
ALTER TABLE "perks_settings" ADD COLUMN "last_monthly_recap_on" date;--> statement-breakpoint
ALTER TABLE "perks_usage" ADD COLUMN "skipped" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "perks_mobile_push_token" ADD CONSTRAINT "perks_mobile_push_token_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perks_notification" ADD CONSTRAINT "perks_notification_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perks_notification" ADD CONSTRAINT "perks_notification_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "perks_mobile_push_token_user_id_idx" ON "perks_mobile_push_token" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "perks_notification_user_created_idx" ON "perks_notification" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "perks_notification_user_dedupe_idx" ON "perks_notification" USING btree ("user_id","dedupe_key");