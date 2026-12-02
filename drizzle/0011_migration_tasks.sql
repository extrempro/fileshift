CREATE TABLE "migration_task" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mapping_id" uuid NOT NULL,
	"status" text NOT NULL,
	"to_migrate" integer,
	"migrated" integer,
	"not_migrated" integer,
	"migrated_bytes" bigint,
	"failure_reason" text,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"imported_by" uuid
);
--> statement-breakpoint
ALTER TABLE "migration_report" DROP CONSTRAINT "migration_report_mapping_id_mapping_id_fk";
--> statement-breakpoint
ALTER TABLE "migration_report" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "migration_report" ADD COLUMN "error_code" text;--> statement-breakpoint
ALTER TABLE "migration_task" ADD CONSTRAINT "migration_task_mapping_id_mapping_id_fk" FOREIGN KEY ("mapping_id") REFERENCES "public"."mapping"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "migration_task" ADD CONSTRAINT "migration_task_imported_by_account_id_fk" FOREIGN KEY ("imported_by") REFERENCES "public"."account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "migration_task_mapping_idx" ON "migration_task" USING btree ("mapping_id");--> statement-breakpoint
ALTER TABLE "migration_report" ADD CONSTRAINT "migration_report_mapping_id_mapping_id_fk" FOREIGN KEY ("mapping_id") REFERENCES "public"."mapping"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "migration_report_mapping_idx" ON "migration_report" USING btree ("mapping_id");