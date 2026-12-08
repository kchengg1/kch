CREATE TABLE "perks_retention_offer" (
	"id" text PRIMARY KEY NOT NULL,
	"card_id" text NOT NULL,
	"user_id" text NOT NULL,
	"received_on" date NOT NULL,
	"value_cents" integer DEFAULT 0 NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "perks_retention_offer" ADD CONSTRAINT "perks_retention_offer_card_id_perks_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."perks_card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perks_retention_offer" ADD CONSTRAINT "perks_retention_offer_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "perks_retention_offer_user_id_idx" ON "perks_retention_offer" USING btree ("user_id");