CREATE TABLE "write_lock" (
	"area_id" uuid PRIMARY KEY NOT NULL,
	"script" text,
	"token" text,
	"folder_count" integer,
	"probe_at" timestamp with time zone,
	"locked_at" timestamp with time zone,
	"checked_at" timestamp with time zone,
	"unlocked_at" timestamp with time zone,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "write_lock" ADD CONSTRAINT "write_lock_area_id_area_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."area"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "write_lock" ADD CONSTRAINT "write_lock_updated_by_account_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."account"("id") ON DELETE set null ON UPDATE no action;