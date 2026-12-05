-- Die Entscheidung „Wird nicht mehr gebraucht“ gibt es bei den Sonderfällen nicht mehr (0.56.0).
-- Gruppen, die so entschieden waren, sind wieder offen: Der Bereich wählt neu.
UPDATE "special_decision" SET "decision" = 'pending', "decided_by" = NULL, "decided_at" = NULL
WHERE "decision" = 'delete';
