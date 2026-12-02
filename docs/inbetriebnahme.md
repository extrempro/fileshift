# Inbetriebnahme

Alle Werte in dieser Anleitung sind Beispiele (`example.com`, Platzhalter-GUIDs).

## 1. App-Registrierung in Entra

1. **Neue App-Registrierung** „fileshift“, nur Konten dieses Verzeichnisses.
2. **Umleitungs-URI (Web):** `https://fileshift.example.com/auth/callback`
3. **Zertifikat** hochladen (Zertifikate & Geheimnisse → Zertifikate). Kein Client-Secret anlegen.
   Beispiel für ein selbst signiertes Zertifikat (2 Jahre):
   ```bash
   openssl req -x509 -newkey rsa:3072 -sha256 -days 730 -nodes \
     -keyout entra.key -out entra.crt -subj "/CN=fileshift"
   ```
   `entra.crt` in Entra hochladen. Beide Dateien nach `./secrets/` auf dem Docker-Host legen
   (`chmod 600`, gehören nicht ins Repo). Der Schlüssel muss PKCS#8 sein (Kopfzeile `BEGIN PRIVATE KEY`).
4. **App-Rollen** anlegen (App-Rollen → Rolle erstellen, zulässige Mitglieder: Benutzer/Gruppen):
   | Anzeigename   | Wert            |
   | ------------- | --------------- |
   | IT-Verwaltung | `IT.Verwaltung` |
   | IT-Lesen      | `IT.Lesen`      |
5. **Unternehmensanwendung** → Benutzer und Gruppen: IT-Personen bzw. eine Gruppe den Rollen zuweisen.
   „Zuweisung erforderlich“ bleibt **aus**: Verantwortliche der Bereiche haben keine App-Rolle,
   fileshift entscheidet selbst, wer etwas zu tun hat.
6. **Token-Konfiguration:** nichts nötig; die Rollen stehen automatisch im ID-Token.

7. **API-Berechtigungen** (Microsoft Graph, Typ „Anwendung“), danach „Administratorzustimmung erteilen“:
   | Berechtigung           | Wofür                                                  |
   | ---------------------- | ------------------------------------------------------ |
   | `User.Read.All`        | Personen zu den Kennungen aus den Ordnerrechten finden |
   | `GroupMember.Read.All` | Gruppen und ihre Mitglieder finden                     |

Weitere Graph-Berechtigungen (Abschnitt 13 der Spezifikation) kommen mit den späteren Etappen dazu.

## 2. Docker-Host

```bash
mkdir fileshift && cd fileshift
# docker-compose.yml und .env.example aus dem Repo holen
cp .env.example .env    # Werte setzen
mkdir secrets && cp /pfad/entra.crt /pfad/entra.key secrets/
# Der Container läuft als Benutzer 1000 und muss beide Dateien lesen können
sudo chown 1000:1000 secrets/* && chmod 600 secrets/*
docker compose up -d
```

- `BIND` und `PORT` legen fest, auf welcher Adresse des Hosts fileshift lauscht (Standard `127.0.0.1:3000`).
- `ORIGIN` muss die Adresse sein, unter der fileshift im Browser aufgerufen wird.
- Migrationen spielt die Anwendung beim Start ein.
- Zustand: `GET /health` antwortet `{"status":"ok"}`, wenn Anwendung und Datenbank erreichbar sind.

## 3. Freigaben der NAS und erster Scan

1. In `.env` die Freigaben und die Dienstkonten eintragen (Abschnitt „Nur mit docker-compose.nas.yml“).
2. Mit beiden Dateien starten: `docker compose -f docker-compose.yml -f docker-compose.nas.yml up -d`.
   Die Quellen werden nur lesend eingebunden (`ro`), die Sonderdaten-Freigabe lesend und schreibend.
   Weitere Quellen nach dem Muster von `quelle-1` in `docker-compose.nas.yml` ergänzen.
3. In fileshift unter **Quellen** jede Freigabe eintragen: Name, UNC-Pfad (so, wie ihn später der
   Migrations-Agent sieht) und Pfad im Container (z. B. `/mnt/quellen/quelle-1`).
   Erlaubt sind nur Pfade unter `/mnt/quellen/`.
4. Im **Prüfbericht** „Scan starten“. Danach läuft der Scan täglich um 2 Uhr (Zeitzone `TZ`).

Der Scan liest auch die Berechtigungen der Ordner (`smbcacls`, mit `NAS_READ_USER`) und ordnet Gruppen und
Personen über Microsoft Graph zu. Fehlt eines von beiden, läuft der Scan trotzdem; die Ansicht
**Berechtigungen** zeigt dann einen Hinweis mit dem Grund.

Dienstkonten und Rechte: Spezifikation, Abschnitt 4. Meldet der Prüfbericht „Nicht lesbar“, fehlen dem
Lese-Dienstkonto an dieser Stelle Rechte.
