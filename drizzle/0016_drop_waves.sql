ALTER TABLE "area" DROP CONSTRAINT "area_wave_id_wave_id_fk";--> statement-breakpoint
ALTER TABLE "mapping" DROP CONSTRAINT "mapping_wave_id_wave_id_fk";--> statement-breakpoint
ALTER TABLE "share_move" DROP CONSTRAINT "share_move_wave_id_wave_id_fk";--> statement-breakpoint
ALTER TABLE "share_move" DROP COLUMN "wave_id";--> statement-breakpoint
ALTER TABLE "share_move" ALTER COLUMN "area_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "share_move" ADD PRIMARY KEY ("area_id");--> statement-breakpoint
ALTER TABLE "area" DROP COLUMN "wave_id";--> statement-breakpoint
ALTER TABLE "mapping" DROP COLUMN "wave_id";--> statement-breakpoint
DROP TABLE "wave";
