ALTER TABLE "request" ADD COLUMN "answered_by" uuid;--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "answered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_answered_by_account_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "request_area_idx" ON "request" USING btree ("area_id");