ALTER TABLE "copy_baseline" ADD COLUMN "last_scan_id" uuid;--> statement-breakpoint
ALTER TABLE "copy_baseline" ADD COLUMN "last_scanned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "copy_baseline" ADD CONSTRAINT "copy_baseline_last_scan_id_scan_id_fk" FOREIGN KEY ("last_scan_id") REFERENCES "public"."scan"("id") ON DELETE set null ON UPDATE no action;