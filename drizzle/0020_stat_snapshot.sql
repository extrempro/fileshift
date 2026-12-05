CREATE TABLE "stat_snapshot" (
	"day" text PRIMARY KEY NOT NULL,
	"bytes_total" bigint NOT NULL,
	"bytes_assigned" bigint NOT NULL,
	"bytes_done" bigint NOT NULL,
	"areas" integer NOT NULL,
	"areas_done" integer NOT NULL,
	"blockers_open" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
