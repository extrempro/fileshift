-- Bereiche, die schon „abgeschlossen“ sind: Die sechs Monate bis zum Löschen der alten Ordner
-- zählen ab der letzten Änderung des Bereichs (das genaue Datum wurde bisher nicht gespeichert).
UPDATE "area" SET "done_at" = "updated_at" WHERE "phase" = 'done' AND "done_at" IS NULL;
