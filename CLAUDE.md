# Arbeitsregeln für Claude

Diese Datei gilt für jede Arbeit von Claude (Claude Code, Claude im Chat) an diesem Repository.
Das Repository ist **öffentlich**. Diese Datei und alles andere im Repo enthält daher nur Informationen,
die jeder lesen darf: keine Hostnamen, IP-Adressen, Tenant-IDs, Zugangsdaten, Firmen- oder Personennamen.

## Immer gültige Regeln

1. **Pull Requests nur auf ausdrückliche Aufforderung.** Ohne klare Anweisung wird kein Pull Request erstellt.
2. **Bei Unsicherheit fragen, nicht handeln.** Wenn etwas unklar ist oder eine Entscheidung mehrere sinnvolle Möglichkeiten hat: nachfragen.
3. **Direkt auf `main` arbeiten.** Kleine, in sich geschlossene Commits; vor jedem Push müssen `npm run check`, `npm run lint`, `npm run format:check` und `npm test` grün sein.
4. **Keine Tags und Releases von Hand.** Steigt die Version in `package.json`, legt `release.yml` Tag, Release und Image an.
5. **Keine Secrets und keine internen Informationen.** Niemals Zugangsdaten, Zertifikate mit Schlüssel, Tokens, echte Hostnamen, Domains, Tenant-IDs, Firmen- oder Personennamen in Code, Tests, Beispieldaten, Doku oder Commits. Beispiele nur mit `example.com`, `nas-a`, `firma-a` und erfundenen Namen („Ina Beispiel“).
6. **Keine Rückschlüsse auf Betreiber, Menschen oder Orte.** Auch keine Hausbegriffe, Standorte, Organisationsstruktur oder Verweise auf interne Dokumente.
7. **Nichts Destruktives ohne Rückfrage.** Kein `git push --force`, kein Löschen von Daten oder Migrationen ohne ausdrückliche Zustimmung.

## Grundlagen

- Fachliche Grundlage ist [`docs/spec.md`](docs/spec.md). Weicht eine Anforderung davon ab oder fehlt etwas: fragen und die Spec mit anpassen.
- Oberfläche und Texte auf Deutsch, Anrede immer „du“.
- fileshift schreibt nie auf die NAS, weder in die alten Freigaben noch in die neue Ablage. Verschieben und Rechte dort erledigt ein Skript, das die IT-Verwaltung selbst ausführt.

## Konventionen

- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`, `security:`), Beschreibung auf Deutsch.
- **Versionen:** SemVer. Jede in der Anwendung sichtbare Änderung hebt die Version in `package.json` an (neue Funktion → Minor, Fehlerbehebung → Patch) und bekommt einen Eintrag in `CHANGELOG.md` im Format `## <Version> · <TT.MM.JJJJ> · <kurzer Titel>`. Reine Repo-Änderungen (CI, Tests, Doku) heben die Version nicht an.
- **Imports:** Serverseitiger Code, den auch der Worker nutzt (`src/lib/server`, `src/worker`), importiert nur relativ und mit Endung `.ts` und nutzt nur TypeScript, das Node ohne Übersetzung ausführt (kein `enum`, keine `namespace`). In Routen und Komponenten `#lib/…`.
- **Datenbank:** Schema in `src/lib/server/db/schema.ts`, Migrationen mit `npm run db:generate`; bestehende Migrationen nie ändern.
- **Pakete:** aktuelle stabile Versionen, mindestens 7 Tage alt; vor neuen Abhängigkeiten prüfen, ob es ohne geht. Die 7-Tage-Regel (`min-release-age` in `.npmrc`) greift erst ab npm 11.10: vor `npm install` oder `npm update` die npm-Version prüfen und mit älterem npm das Lockfile nicht ändern.

## Pflichten bei jeder Änderung

- Rechte serverseitig prüfen (`src/lib/server/auth/access.ts`), nicht nur in der Oberfläche ausblenden.
- Eingaben validieren, Ausgaben kodieren, keine HTML-Darstellung von Nutzertexten.
- Änderungen an Mapping, Zuständigkeiten, Entscheidungen, Freigaben und Einstellungen in den Verlauf schreiben (`audit`).
- Barrierefreiheit (WCAG 2.2 AA): echte Bedienelemente, Tastatur, Kontraste.
- **Kein Springen nach Aktionen.** Jedes Formular mit `method="POST"` nutzt den gemeinsamen Baustein (`use:enhance={stay}` aus `src/lib/forms.ts`): Die Seite lädt nicht neu, Scrollposition, Eingaben und aufgeklappte Bereiche bleiben erhalten. Ohne JavaScript muss das Formular weiter funktionieren und denselben Zustand über die Adresse wiederherstellen (zum Beispiel `?bereich=…`). Eingabe-Formulare, die nach Erfolg leer sein sollen, bekommen `data-clear`.
- **Rückmeldung am Ort der Aktion.** Aktionen liefern Erfolg unter `message` (oder `…Message`) und Fehler unter `error` (oder `…Error`); der Baustein blendet beides unten rechts ein. Fehler stehen zusätzlich am Feld (`role="alert"`). Keine Meldung nur am Seitenanfang.
- **Knöpfe zeigen, dass sie arbeiten,** und sind währenddessen gesperrt (erledigt der Baustein).
- Ausnahmen vom Baustein: Anmelden, Abmelden, die Wahl der Darstellung und Downloads.
- **Nur die Seite scrollt.** Keine Bereiche mit eigener senkrechter Scrollleiste innerhalb der Seite (`overflow-y` mit begrenzter Höhe). Was neben langem Inhalt sichtbar bleiben soll, ist kurz und klebt (`position: sticky`); wird es zu lang, wird es eingeklappt oder bekommt eine eigene Seite. Ausnahmen: breite Tabellen dürfen waagerecht scrollen, das Menü darf scrollen, wenn es höher ist als das Fenster, ebenso aufklappende Auswahllisten (Personensuche).
- **Abfragen müssen mit Millionen von Dateien zurechtkommen.** „Alles unter diesem Ordner“ nur über `within()` und `startsWith()` aus `src/lib/server/db/paths.ts`, nie mit `left(path, …)`, `like` oder `starts_with`. Nichts je Bereich oder je Ordner in einer Schleife abfragen, was sich in einer Abfrage oder nur als Zahl holen lässt. Lädt eine Seite spürbar, zeigt der Balken am oberen Rand das an.
- Jede Funktion mit Unit-Tests; Datenbankzugriffe mit Tests gegen `TEST_DATABASE_URL`.
- Betroffene Nachweise in `docs/` aktualisieren (Sicherheit, Betriebsrat), wenn sich etwas ändert.
