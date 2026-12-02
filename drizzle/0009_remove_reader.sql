-- „Nur lesen“ gibt es in Teams nicht und entfällt als Entscheidung (Schritt 3).
-- Bereiche mit solchen Entscheidungen müssen neu entscheiden: Ihre Freigaben werden aufgehoben.
UPDATE "area_role" SET "released_at" = NULL
WHERE "area_id" IN (SELECT "area_id" FROM "access_decision" WHERE "role" = 'reader' AND "decision" = 'accept');--> statement-breakpoint
UPDATE "mapping" SET "status" = 'agreed'
WHERE "status" = 'released'
AND "area_id" IN (SELECT "area_id" FROM "access_decision" WHERE "role" = 'reader' AND "decision" = 'accept');--> statement-breakpoint
UPDATE "area" SET "release_status" = 'open'
WHERE "id" IN (SELECT "area_id" FROM "access_decision" WHERE "role" = 'reader' AND "decision" = 'accept');--> statement-breakpoint
UPDATE "access_decision" SET "role" = 'member', "decision" = 'pending', "decided_by" = NULL, "decided_at" = NULL
WHERE "role" = 'reader';
