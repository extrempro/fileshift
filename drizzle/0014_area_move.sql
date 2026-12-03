ALTER TABLE "area" ADD COLUMN "phase" text DEFAULT 'preparation' NOT NULL;--> statement-breakpoint
ALTER TABLE "area" ADD COLUMN "cutover_date" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "area" ADD COLUMN "due_date" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "area" ADD COLUMN "due_first" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "area" ADD COLUMN "due_note" text;--> statement-breakpoint
ALTER TABLE "share_move" ADD COLUMN "area_id" uuid;--> statement-breakpoint
ALTER TABLE "share_move" ADD CONSTRAINT "share_move_area_id_area_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."area"("id") ON DELETE cascade ON UPDATE no action;