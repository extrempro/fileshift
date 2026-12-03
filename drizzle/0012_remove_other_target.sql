-- „Kommt woanders hin“ entfällt als Entscheidung in Schritt 4: Was nicht nach Teams umzieht,
-- kommt in die neue Ablage außerhalb von Teams.
-- Bereiche mit solchen Entscheidungen müssen neu entscheiden: Ihre Freigaben werden aufgehoben.
UPDATE "area_role" SET "released_at" = NULL
WHERE "area_id" IN (SELECT "area_id" FROM "special_decision" WHERE "decision" = 'other_target');--> statement-breakpoint
UPDATE "mapping" SET "status" = 'agreed'
WHERE "status" = 'released'
AND "area_id" IN (SELECT "area_id" FROM "special_decision" WHERE "decision" = 'other_target');--> statement-breakpoint
UPDATE "area" SET "release_status" = 'open'
WHERE "id" IN (SELECT "area_id" FROM "special_decision" WHERE "decision" = 'other_target');--> statement-breakpoint
UPDATE "special_decision" SET "decision" = 'pending', "decided_by" = NULL, "decided_at" = NULL
WHERE "decision" = 'other_target';
