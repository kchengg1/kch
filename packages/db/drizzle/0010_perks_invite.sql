CREATE TABLE "perks_invite" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"token" text NOT NULL,
	"invited_by_user_id" text NOT NULL,
	"accepted_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "perks_invite_email_unique" UNIQUE("email"),
	CONSTRAINT "perks_invite_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "perks_invite" ADD CONSTRAINT "perks_invite_invited_by_user_id_user_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "perks_invite_invited_by_idx" ON "perks_invite" USING btree ("invited_by_user_id");