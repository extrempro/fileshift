CREATE TABLE "split_folder" (
	"source_id" uuid NOT NULL,
	"path" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "split_folder_source_id_path_pk" PRIMARY KEY("source_id","path")
);
--> statement-breakpoint
ALTER TABLE "split_folder" ADD CONSTRAINT "split_folder_source_id_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."source"("id") ON DELETE cascade ON UPDATE no action;