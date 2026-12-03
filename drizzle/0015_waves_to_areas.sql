-- Wellen entfallen: Jeder Bereich zieht für sich um und trägt Termine und Stand selbst.
-- Die Angaben der Welle gehen auf ihre Bereiche über.
UPDATE "area" a
SET "phase" = CASE WHEN w."phase" = 'planning' THEN 'preparation' ELSE w."phase" END,
	"cutover_date" = w."cutover_date",
	"due_date" = w."due_date",
	"due_first" = w."due_date"
FROM "wave" w
WHERE w."id" = a."wave_id";--> statement-breakpoint
-- Stand von „Neue Ablage – Schritt für Schritt“: geht an den Bereich, wenn die Welle genau einen hatte
-- oder schon verschoben wurde (dann an den ersten Bereich nach Namen, damit der Nachweis bleibt).
UPDATE "share_move" m
SET "area_id" = (
	SELECT a."id" FROM "area" a WHERE a."wave_id" = m."wave_id" ORDER BY a."name", a."id" LIMIT 1
)
WHERE m."run_at" IS NOT NULL
	OR (SELECT count(*) FROM "area" a WHERE a."wave_id" = m."wave_id") = 1;--> statement-breakpoint
-- Übrig bleiben nur vorbereitete, noch nicht ausgeführte Stände von Wellen mit mehreren Bereichen:
-- Das Skript galt für alle zusammen und wird je Bereich neu erzeugt.
DELETE FROM "share_move" WHERE "area_id" IS NULL;
