CREATE TABLE "share_move" (
	"wave_id" uuid PRIMARY KEY NOT NULL,
	"snapshot_at" timestamp with time zone,
	"script" text,
	"token" text,
	"item_count" integer,
	"right_count" integer,
	"probe_at" timestamp with time zone,
	"run_at" timestamp with time zone,
	"check_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "share_move" ADD CONSTRAINT "share_move_wave_id_wave_id_fk" FOREIGN KEY ("wave_id") REFERENCES "public"."wave"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_move" ADD CONSTRAINT "share_move_updated_by_account_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."account"("id") ON DELETE set null ON UPDATE no action;