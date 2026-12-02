CREATE TABLE "provisioned_channel" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"type" text NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"channel_id" text,
	"folder_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provisioned_team" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"group_id" text NOT NULL,
	"status" text DEFAULT 'creating' NOT NULL,
	"owners_added" text[] DEFAULT '{}'::text[] NOT NULL,
	"error" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "provisioned_channel" ADD CONSTRAINT "provisioned_channel_team_id_provisioned_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."provisioned_team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provisioned_team" ADD CONSTRAINT "provisioned_team_created_by_account_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "provisioned_channel_idx" ON "provisioned_channel" USING btree ("team_id","name_key");--> statement-breakpoint
CREATE UNIQUE INDEX "provisioned_team_name_idx" ON "provisioned_team" USING btree ("name_key");