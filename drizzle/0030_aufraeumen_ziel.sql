CREATE TABLE "baseline_entry" (
	"area_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"path" text NOT NULL,
	"is_folder" boolean NOT NULL,
	"inode" bigint
);
--> statement-breakpoint
CREATE TABLE "copy_baseline" (
	"area_id" uuid PRIMARY KEY NOT NULL,
	"scan_id" uuid,
	"scanned_at" timestamp with time zone,
	"entries" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "baseline_entry" ADD CONSTRAINT "baseline_entry_area_id_area_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."area"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baseline_entry" ADD CONSTRAINT "baseline_entry_source_id_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."source"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "copy_baseline" ADD CONSTRAINT "copy_baseline_area_id_area_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."area"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "copy_baseline" ADD CONSTRAINT "copy_baseline_scan_id_scan_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."scan"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "baseline_entry_path_idx" ON "baseline_entry" USING btree ("area_id","source_id","path");--> statement-breakpoint
CREATE INDEX "baseline_entry_inode_idx" ON "baseline_entry" USING btree ("area_id","source_id","inode");--> statement-breakpoint
CREATE INDEX "file_scan_pathc_idx" ON "file" USING btree ("scan_id","source_id","path" collate "C");