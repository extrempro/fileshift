ALTER TABLE "area" ADD COLUMN "done_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "write_lock" ADD COLUMN "purge_script" text;--> statement-breakpoint
ALTER TABLE "write_lock" ADD COLUMN "purge_token" text;--> statement-breakpoint
ALTER TABLE "write_lock" ADD COLUMN "purge_probe_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "write_lock" ADD COLUMN "purged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "write_lock" ADD COLUMN "purge_checked_at" timestamp with time zone;