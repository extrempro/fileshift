CREATE TABLE "move_confirmation" (
	"area_id" uuid NOT NULL,
	"task" text NOT NULL,
	"confirmed_by" uuid,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "move_confirmation_area_id_task_pk" PRIMARY KEY("area_id","task")
);
--> statement-breakpoint
ALTER TABLE "move_confirmation" ADD CONSTRAINT "move_confirmation_area_id_area_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."area"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "move_confirmation" ADD CONSTRAINT "move_confirmation_confirmed_by_account_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."account"("id") ON DELETE set null ON UPDATE no action;