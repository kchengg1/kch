CREATE TABLE "perks_certificate" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"card_id" text,
	"title" text NOT NULL,
	"value_cents" integer DEFAULT 0 NOT NULL,
	"expires_on" date,
	"notes" text DEFAULT '' NOT NULL,
	"used_on" date,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "perks_certificate" ADD CONSTRAINT "perks_certificate_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perks_certificate" ADD CONSTRAINT "perks_certificate_card_id_perks_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."perks_card"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "perks_certificate_user_id_idx" ON "perks_certificate" USING btree ("user_id");