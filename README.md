# fileshift

Selbst gehostetes Werkzeug, das den Umzug von Abteilungs- und Transferlaufwerken einer Synology-NAS nach Microsoft Teams/SharePoint plant, steuert und kontrolliert. Die Daten überträgt Microsoft Migration Manager; fileshift übernimmt Analyse, Planung, Abstimmung mit den Fachbereichen, Teams-Anlage, Export und Nachkontrolle.

Fachliche Grundlage: [`docs/spec.md`](docs/spec.md).

## Stand

Etappe 1 (Grundgerüst): Anmeldung über Entra ID mit Zertifikat, Rollen, Datenbankschema, Worker mit Warteschlange, Docker und CI. Die Funktionen folgen in den Etappen 2–6 (siehe Spezifikation, Abschnitt 16).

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
