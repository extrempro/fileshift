-- Die Gruppe „Alter Ordner“ gibt es in der Bereichsansicht nicht mehr (0.51.0).
-- Entscheidungen dazu hängen an keiner Gruppe mehr und entfallen; die Ordner ziehen normal um.
DELETE FROM "special_decision" WHERE "group_key" LIKE 'old:%';
