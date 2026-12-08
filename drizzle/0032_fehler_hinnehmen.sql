CREATE TABLE "migration_acceptance" (
	"mapping_id" uuid PRIMARY KEY NOT NULL,
	"not_migrated" integer NOT NULL,
	"reason" text NOT NULL,
	"accepted_by" uuid,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "migration_acceptance" ADD CONSTRAINT "migration_acceptance_mapping_id_mapping_id_fk" FOREIGN KEY ("mapping_id") REFERENCES "public"."mapping"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "migration_acceptance" ADD CONSTRAINT "migration_acceptance_accepted_by_account_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."account"("id") ON DELETE set null ON UPDATE no action;