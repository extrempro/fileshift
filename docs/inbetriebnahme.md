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

1. **Dienstkonto:** im AD ein Konto zum Lesen anlegen (z. B. `svc-fileshift-read`). Kennwort ohne Komma,
   weil Docker die Mount-Optionen mit Kommas trennt.
2. **Rechte auf der NAS:** dem Konto in DSM die Freigabe-Berechtigung „Nur Lesen“ geben. Ordner mit
   unterbrochener Vererbung meldet der Prüfbericht später als „Nicht lesbar“; dort gezielt Leserechte ergänzen.
3. **`.env`:** `QUELLE_1_UNC` (als `//server/freigabe`), `NAS_DOMAIN` (kurzer Domänenname),
   `NAS_READ_USER` (ohne Domäne) und `NAS_READ_PASSWORD` eintragen.
4. **Starten** mit beiden Dateien und prüfen, ob die Freigabe eingehängt ist:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.nas.yml up -d
   docker compose -f docker-compose.yml -f docker-compose.nas.yml exec worker ls /mnt/quellen/quelle-1
   ```
   Die Quellen werden nur lesend eingebunden (`ro`). Weitere Quellen nach dem Muster von `quelle-1`
   in `docker-compose.nas.yml` ergänzen.
5. In fileshift unter **Quellen** jede Freigabe eintragen: Name, UNC-Pfad (so, wie ihn Windows und später
   der Migrations-Agent sehen, z. B. `\\nas.example.com\abteilungen`) und Pfad im Container
   (z. B. `/mnt/quellen/quelle-1`). Erlaubt sind nur Pfade unter `/mnt/quellen/`.
6. Im **Prüfbericht** „Scan starten“. Danach läuft der Scan täglich (Uhrzeit unter **Einstellungen**, Zeitzone `TZ`).

**Voraussetzung für die Zuordnung:** Die Gruppen und Personen aus den Ordnerrechten müssen aus dem
lokalen AD nach Entra synchronisiert sein. Gruppen, die es nur im lokalen AD gibt, findet fileshift
nicht; sie erscheinen in der Ansicht **Berechtigungen** nur mit ihrer Kennung (SID) und in der Liste
„Nicht zugeordnete Kennungen“. Nach einer Änderung an der Synchronisation genügt ein neuer Scan.

Der Scan liest auch die Berechtigungen der Ordner (`smbcacls`, mit `NAS_READ_USER`) und ordnet Gruppen und
Personen über Microsoft Graph zu. Fehlt eines von beiden, läuft der Scan trotzdem; die Ansicht
**Berechtigungen** zeigt dann einen Hinweis mit dem Grund.

### Wenn das Einhängen scheitert

| Meldung                         | Ursache und Abhilfe                                                                                                                                                                                                                                                          |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Servername wird nicht aufgelöst | in `docker-compose.nas.yml` in der Zeile `o:` vorne `addr=<IP der NAS>,` ergänzen                                                                                                                                                                                            |
| `permission denied`             | Konto, Kennwort oder Domäne stimmen nicht, oder die Freigabe-Berechtigung fehlt                                                                                                                                                                                              |
| `no such device`                | dem Docker-Host fehlt CIFS: `sudo modprobe cifs`, ggf. `cifs-utils` installieren                                                                                                                                                                                             |
| `host is down`                  | Port 445 nicht erreichbar (Firewall), oder die SMB-Version passt nicht: Die NAS nimmt die angefragte Version nicht an. `NAS_SMB_VERSION` in `.env` ändern (Standard `3.1.1`, sonst `3.0` oder `2.1`) und die Einstellung der NAS unter Dateidienste → SMB → Erweitert prüfen |

Docker merkt sich die Mount-Einstellungen im Volume. Nach einer Änderung an `.env` oder den Optionen das
Volume neu anlegen lassen (die Datenbank liegt in einem anderen Volume und bleibt erhalten):

```bash
docker compose -f docker-compose.yml -f docker-compose.nas.yml down
docker volume ls            # Name des Volumes, endet auf _quelle-1
docker volume rm <name>_quelle-1
docker compose -f docker-compose.yml -f docker-compose.nas.yml up -d
```

### Sonderdaten-Freigabe (später)

Die Freigabe für Dateien, die nicht nach Teams umziehen, wird erst in einer späteren Etappe gebraucht.
Sie steht in `docker-compose.sonderdaten.yml` und braucht `SONDERDATEN_UNC`, `NAS_SHARE_USER` und
`NAS_SHARE_PASSWORD` in `.env`.

Dienstkonten und Rechte: Spezifikation, Abschnitt 4.
