# fileshift

Selbst gehostetes Werkzeug, das den Umzug von Abteilungs- und Transferlaufwerken einer Synology-NAS nach Microsoft Teams/SharePoint plant, steuert und kontrolliert. Die Daten überträgt Microsoft Migration Manager; fileshift übernimmt Analyse, Planung, Abstimmung mit den Fachbereichen, Teams-Anlage, Export und Nachkontrolle.

Fachliche Grundlage: [`docs/spec.md`](docs/spec.md). Aufbau und Bausteine der Oberfläche: [`docs/gestaltung.md`](docs/gestaltung.md).

## Stand

- Etappe 1 (Grundgerüst): Anmeldung über Entra ID mit Zertifikat, Rollen, Datenbankschema, Worker, Docker und CI.
- Etappe 2: Quellen, Scanner mit Prüfregeln, Prüfbericht mit Filtern, Ausnahmen und CSV-Export, Berechtigungen der Ordner mit Zuordnung über das lokale AD (LDAPS) und Microsoft Graph, Excel-Verknüpfungen, Einstellungen.
- Etappe 3 (ohne Einladungen): Bereiche mit Verantwortlichen und Vertretung, Mapping der Ordner auf Teams, Kanäle oder Archiv mit Anzeige des längsten Zielpfads, Vorschläge für Teams, private Kanäle und Verantwortliche aus den Rechten. Einladungen folgen.
- Etappe 4 (ohne Einladungen): Bereichsansicht für Verantwortliche und Vertretung mit den Schritten „Struktur prüfen“, „Dateien bereinigen“, „Zugriff bestätigen“, „Sonderfälle“ und „Freigeben“, Einführung „So läuft der Umzug“, Stand aller Bereiche in der Übersicht, Rückfragen an die IT.
- Etappe 5: Jeder Bereich zieht für sich um, mit Frist (verlängerbar), Tag des Umzugs, Stand und geschätztem Speicherbedarf; Teams-Anlage je Team mit Vorschau, Namensmuster und Abgleich gegen Microsoft 365; Archive, Freischalten der Mitglieder, Export für Migration Manager (auch für mehrere Bereiche), Berichte und Abgleich.
- Etappe 6 (erster Teil): neue Ablage außerhalb von Teams mit Skript für die NAS und Schritt-für-Schritt-Seite; Schreibschutz der alten Ordner und Löschen nach sechs Monaten (je mit Skript); Umzugs-Checkliste je Bereich; Nacharbeit am Ziel über Microsoft Graph, auch für das, was seit der ersten Kopie gelöscht, umbenannt oder verschoben wurde.

Die weiteren Etappen stehen in der Spezifikation, Abschnitt 16.

## Technik

- SvelteKit 3 und Svelte 5 (TypeScript), Node.js 26
- PostgreSQL 17, Drizzle ORM
- Worker als eigener Prozess aus demselben Image (`node src/worker/index.ts`)
- Docker Compose: `app`, `worker`, `db`; Freigaben der NAS per CIFS (`docker-compose.nas.yml`)

## Entwicklung

```bash
npm ci
cp .env.example .env            # DATABASE_URL anpassen
npm run dev                     # Anwendung
npm run worker                  # Worker
npm run check && npm run lint && npm test
```

Tests gegen eine echte Datenbank laufen, wenn `TEST_DATABASE_URL` gesetzt ist (die Datenbank wird dabei geleert).

## Betrieb

Siehe [`docs/inbetriebnahme.md`](docs/inbetriebnahme.md).

## Lizenz

MIT, siehe [`LICENSE`](LICENSE).
