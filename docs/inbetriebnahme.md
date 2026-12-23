# Inbetriebnahme

Alle Werte in dieser Anleitung sind Beispiele (`example.com`, Platzhalter-GUIDs).

Was vor dem ersten echten Umzug an einem Testbereich zu prüfen ist, steht in
[`testanleitung.md`](testanleitung.md).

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

Für das Anlegen von Teams kommen weitere Berechtigungen dazu; sie stehen in Abschnitt 4.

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

**Gruppen aus den Ordnerrechten:** Über Microsoft Graph findet fileshift nur Gruppen, die nach Entra
synchronisiert sind. Gibt es die Gruppen nur im lokalen AD, richte den Abschnitt „Lokales Active
Directory“ weiter unten ein. Sonst erscheinen sie in der Ansicht **Berechtigungen** nur mit ihrer
Kennung (SID).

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

### Lokales Active Directory (LDAPS)

Nötig, wenn die Gruppen aus den Ordnerrechten nicht nach Entra synchronisiert werden.

1. **Erreichbarkeit:** Der Docker-Host muss einen Domain Controller auf TCP 636 erreichen
   (`nc -zv dc.example.com 636`).
2. **Zertifikat:** das Zertifikat der Zertifizierungsstelle, die das LDAPS-Zertifikat des Domain
   Controllers ausgestellt hat, als `./secrets/ldap-ca.crt` ablegen (PEM, für Benutzer 1000 lesbar).
3. **`.env`:** `LDAP_URL=ldaps://dc.example.com`. Der Name muss im Zertifikat des Domain Controllers
   stehen; eine IP-Adresse funktioniert nur, wenn das Zertifikat sie enthält.
4. **Konto:** Ohne weitere Angaben meldet sich fileshift mit dem Lesekonto der Freigabe an
   (`NAS_DOMAIN\NAS_READ_USER`). Ein normales Domänenkonto darf das Verzeichnis lesen. Für ein eigenes
   Konto `LDAP_BIND_USER` und `LDAP_BIND_PASSWORD` setzen.
5. **Starten** mit der zusätzlichen Datei:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.nas.yml -f docker-compose.ldap.yml up -d
   ```
6. Einen neuen Scan starten. In der Ansicht **Berechtigungen** steht dann „Gruppen aus dem lokalen AD“.

Die Graph-Berechtigung `User.Read.All` bleibt nötig: Darüber ordnet fileshift die Personen den
Entra-Konten zu. Scheitert die Verbindung zum Verzeichnis, zeigt die Ansicht den Grund.

### Neue Ablage außerhalb von Teams (ab Version 0.32.0)

Dateien, die nicht nach Teams umziehen, kommen in eine eigene Freigabe auf der NAS, auf demselben
Volume wie die Quellen. fileshift braucht darauf **keinen Zugriff**: Es schreibt ein Skript, das du
per SSH auf der NAS ausführst. Die Seite „Neue Ablage – Schritt für Schritt“ (auf der Seite des Bereichs) führt
dich durch.

Einmalig vorzubereiten:

1. In DSM eine Freigabe für die neue Ablage anlegen, zum Beispiel `sonderdaten`. Alle, die einen
   Bereich darin erreichen sollen, brauchen auf der Freigabe mindestens „Nur lesen“ (zum Beispiel die
   Domänen-Benutzer), damit sie bis zum Ordner ihres Bereichs kommen. Mehr als Lesen gibt die Freigabe
   niemandem außer der Verwaltung: DSM schreibt die Berechtigung als vererbbaren Eintrag an den obersten
   Ordner. Die Ordner der Bereiche erben davon nichts; das Skript schaltet die Vererbung dort ab.
   Empfohlen: „Unterordner und Dateien vor Benutzern ohne Berechtigungen ausblenden“ einschalten.
2. SSH in DSM einschalten (Systemsteuerung › Terminal & SNMP); anmelden kann sich nur, wer zur
   Gruppe der Administratoren gehört.
3. Auf der NAS nachsehen, wie Konten der Domäne geschrieben werden:
   `sudo synoacltool -get "/volume1/abteilungen/ein-ordner"` – entweder `FIRMA-A\ina.beispiel`
   oder `ina.beispiel@example.com`.
4. In fileshift unter Einstellungen › „Neue Ablage auf der NAS“ eintragen: Volume (`/volume1`),
   Name der Freigabe, Schreibweise der Konten, Name der Domäne, das Muster für die Gruppennamen und
   die weiteren Einträge an jedem Bereichsordner. Mindestens ein Eintrag mit „voll“ ist nötig, zum
   Beispiel `group:administrators voll` und `group:FIRMA-A\Domain Admins voll`; ein Konto für die
   Sicherung bekäme `user:FIRMA-A\svc-sicherung lesen`.
5. Je Bereich: die Gruppen im AD anlegen, die die Schritt-für-Schritt-Seite nennt (zwei je Bereich).

Verschobene Ordner bringen eigene Einträge aus der alten Freigabe mit. Das Skript entfernt sie, sodass
alles nur noch vom Ordner des Bereichs erbt; der Kontrolllauf meldet, wenn irgendwo eigene Rechte
übrig sind. Bei vielen Dateien dauert dieser Teil, weil jeder Pfad einzeln behandelt wird.

Noch ungeprüft an einer echten NAS: der ganze Lauf mit echten Daten. Zuerst einen kleinen Testbereich
verschieben und die Rechte danach in DSM ansehen.

### Schreibschutz der alten Ordner am Tag des Umzugs (ab Version 0.45.0)

Am Tag des Umzugs darf in den alten Ordnern eines Bereichs niemand mehr schreiben. Auch dafür schreibt
fileshift ein Skript, das du per SSH ausführst; die Seite „Schreibschutz – Schritt für Schritt“ (auf der
Seite des Bereichs) führt dich durch. Ohne gesetzten und geprüften Schreibschutz lässt sich der Stand
„Tag des Umzugs“ nicht setzen.

1. Einmalig in den Einstellungen › „Neue Ablage auf der NAS“ eintragen, wem das Schreiben verweigert
   wird: die Gruppe, in der alle Konten sind, zum Beispiel `group:FIRMA-A\Domain Users`.
2. Dass der Schutz auch in Unterordnern mit eigenen Schreibrechten greift, ist an einer NAS mit DSM 7
   bestätigt. Nach einem größeren DSM-Update lohnt sich der Test erneut: Schutz an einem Testordner
   setzen, dann mit einem normalen Konto in einem Unterordner mit eigenen Schreibrechten eine Datei
   anlegen, ändern und löschen. Alles drei muss abgelehnt werden.
3. Das Skript nach dem Setzen auf der NAS behalten: Mit `unlock` hebt es den Schutz wieder auf.

## 4. Teams anlegen (ab Version 0.17.0)

fileshift legt Teams und Kanäle erst an, wenn du es je Team auslöst. Dafür braucht die
App-Registrierung zusätzliche **Anwendungsberechtigungen** für Microsoft Graph, jeweils mit
Admin-Zustimmung:

| Berechtigung               | Wofür                                                                    |
| -------------------------- | ------------------------------------------------------------------------ |
| `Team.Create`              | Team anlegen                                                             |
| `TeamMember.ReadWrite.All` | weitere Besitzer eintragen, am Stichtag die Mitglieder                   |
| `Channel.Create`           | Kanäle anlegen                                                           |
| `Channel.ReadBasic.All`    | den ersten Kanal des Teams und schon vorhandene Kanäle finden            |
| `Files.Read.All`           | **optional:** Adressen der Dateiordner lesen (liest alle Dateien, s. u.) |

`Group.ReadWrite.All` ist dafür nicht nötig.

**Archive (ab Version 0.21.0):** Ein Archiv ist eine Microsoft-365-Gruppe mit Site, ohne Team. Dafür
braucht die App zusätzlich `Group.Create`. Diese Berechtigung erlaubt nur das Anlegen von Gruppen,
nicht das Ändern fremder Gruppen. Angelegt wird das Archiv privat und mit den Verantwortlichen des
Bereichs als Besitzern; die Kurzadresse der Gruppe bildet fileshift aus dem Namen. Die Adresse der
Bibliothek liest fileshift mit `Files.Read.All`, sonst trägst du sie von Hand ein (Site öffnen,
„Dokumente“, Adresse bis einschließlich der Bibliothek).

**Zu `Files.Read.All`:** Diese Berechtigung erlaubt der App, alle Dateien in allen Sites zu lesen.
fileshift nutzt sie nur, um je Kanal die Adresse des Dateiordners abzufragen. Ohne sie funktioniert
das Anlegen genauso; du trägst die Adressen dann auf der Seite „Teams“ von Hand ein (in Teams im
Kanal unter „Dateien“ → „In SharePoint öffnen“, die Adresse aus der Adresszeile bis einschließlich
des Kanalordners).

**Mitglieder am Stichtag (ab Version 0.23.0):** Zum Freischalten braucht die App zusätzlich
`ChannelMember.ReadWrite.All` (private und geteilte Kanäle) und, falls es Archive gibt,
`GroupMember.ReadWrite.All`. `GroupMember.ReadWrite.All` erlaubt das Ändern der Mitglieder aller
Gruppen; du kannst sie erst kurz vor dem Stichtag vergeben und danach wieder entziehen. Der Knopf
„Mitglieder freischalten“ erscheint je Team, sobald der Stand des Bereichs auf „Tag des Umzugs“ steht.
Ab Version 0.70.0 wartet es außerdem auf die Nacharbeit am Ziel; die Seite nennt den Grund. Muss es
schneller gehen, kann die IT-Verwaltung das mit Häkchen und Grund übergehen (steht im Verlauf).

Ablauf:

1. Seite „Teams“ öffnen, „Gegen Microsoft 365 prüfen“.
2. Bei einem Team mit „würde angelegt“ das Häkchen setzen und „Team anlegen“ wählen.
3. Microsoft 365 braucht einige Minuten. Mit „Fortsetzen“ macht fileshift weiter: weitere Besitzer,
   Kanäle, Adressen. Der Knopf legt nichts doppelt an.
4. Steht das Team auf „angelegt“, wechseln seine Mapping-Zeilen auf „bereitgestellt“.

Beginne mit einem einzelnen Testteam.

### Ordner in ein vorhandenes Team (ab Version 0.72.0)

Soll ein Ordner in ein Team ziehen, das es schon gibt, legt fileshift nichts an, sondern übernimmt es:

1. In „Bereiche einrichten“ dem Ordner die Rolle „Ordner in einem Kanal“ geben: Team mit genau dem
   Namen des vorhandenen Teams, Kanal leer (das ist „Allgemein“) oder ein gewöhnlicher Kanal, den es
   dort schon gibt, und ein Zielordner, den es dort noch nicht gibt.
2. Den Bereich wie gewohnt abstimmen und freigeben lassen.
3. Seite **Teams** › „Gegen Microsoft 365 prüfen“. Das Team steht auf „existiert schon“.
4. Häkchen setzen und „Team übernehmen“. fileshift liest Kanäle und Adressen und stellt die Zeilen
   bereit. Ohne `Files.Read.All` die Adresse des Kanalordners von Hand eintragen.

Zu beachten: Wer heute Mitglied des Teams ist, sieht die Daten ab der ersten Kopie. Besitzer und
Mitglieder ändert fileshift dort nicht, „Mitglieder freischalten“ entfällt. Am Ziel entfernt
fileshift später nur etwas innerhalb der Zielordner. Soll die Nacharbeit mit `Sites.Selected`
laufen, braucht auch die Site dieses Teams das Recht „Schreiben“ (Abschnitt 6).

## 5. Export für Migration Manager (ab Version 0.20.0)

1. Unter **Quellen** muss der UNC-Pfad jeder Quelle so eingetragen sein, wie ihn der Rechner mit dem Migrations-Agenten sieht (z. B. `\\nas-a\abteilungen`).
2. Auf der Seite des Bereichs unter **Liste für Migration Manager** den Namen der Bibliothek prüfen: so, wie die Dokumentbibliothek in SharePoint angezeigt wird („Documents“ oder „Dokumente“).
3. **Vorher scannen (ab Version 0.68.0):** Beim ersten Herunterladen hält fileshift die Dateiliste des Bereichs fest („Dateiliste von der ersten Kopie“). Der letzte Scan darf dafür höchstens einen Tag alt sein, sonst sperrt die Seite den Download und verweist auf den Prüfbericht. Aus dem Vergleich dieser Liste mit dem Scan am Tag des Umzugs entsteht der Teil der Nacharbeit, den der Bereich seit der ersten Kopie gelöscht, umbenannt oder verschoben hat (Abschnitt 6). Ab Version 0.70.0 ergänzt jeder weitere Export die Liste aus dem letzten Scan; mit „Dateiliste mit dem letzten Scan ergänzen“ geht das auch von Hand. Am besten unmittelbar vor dem Start der ersten Kopie scannen und ergänzen: Liegen zwischen Scan und erstem Bericht mehr als zwei Tage, weist die Seite darauf hin.
4. Sind alle Zeilen bereit, die Datei herunterladen und in Migration Manager unter „Massen-Upload“ hochladen.
5. In den Einstellungen von Migration Manager die Übernahme der Berechtigungen der Dateifreigabe ausschalten und festlegen, dass versteckte Dateien und Systemdateien nicht kopiert werden.
6. **Zuerst nur eine Zeile testen** (Scan-Lauf in Migration Manager): Microsoft beschreibt nicht, ob Unterordner mit Komma im Namen in Anführungszeichen stehen dürfen und ob fehlende Zielordner angelegt werden.
7. Die Liste **Nacharbeit am Ziel** herunterladen: Sie nennt, was mitkopiert wird und am Ziel wieder entfernt werden muss, bevor die Mitglieder Zugriff bekommen. Ab Version 0.68.0 steht darin auch, was seit der ersten Kopie in der Quelle gelöscht, umbenannt oder verschoben wurde, ab Version 0.70.0 außerdem Kopien an früheren Zielen, wenn sich das Ziel einer Zeile nach einem Export geändert hat.

## 6. Nacharbeit am Ziel entfernen (ab Version 0.24.0)

Auf der Export-Seite des Bereichs kann fileshift die Einträge der Liste „Nacharbeit am Ziel“ in
SharePoint suchen („Am Ziel nachsehen“) und nach deiner Bestätigung entfernen. Entferntes liegt
danach im Papierkorb der Site. Ab Version 0.68.0 gehört dazu auch, was der Bereich seit der ersten
Kopie in der Quelle gelöscht, umbenannt oder verschoben hat: Der letzte Lauf bringt den neuen Stand
nach Teams, die alten Kopien entfernt fileshift. Reihenfolge am Tag des Umzugs: Schreibschutz,
neuer Scan, letzter Lauf, Nacharbeit entfernen, dann Mitglieder freischalten.

Dafür braucht die App Schreibzugriff auf die betroffenen Sites. Zwei Wege:

1. **`Sites.Selected` (zuerst erproben):** Die App bekommt die Anwendungsberechtigung
   `Sites.Selected` und danach je Site das Recht „Schreiben“. Das Recht je Site vergibt ein
   SharePoint-Administrator, zum Beispiel mit PnP PowerShell
   (`Grant-PnPEntraIDAppSitePermission` mit der App-ID, der Adresse der Site und `-Permissions Write`;
   in älteren Versionen von PnP PowerShell heißt der Befehl `Grant-PnPAzureADAppSitePermission`).
   Das Recht braucht jede Site, die fileshift neu anlegt: jedes Team, jeder private Kanal (er hat
   eine eigene Site) und jedes Archiv.
   Microsoft nennt `Sites.Selected` in der Beschreibung des Löschens nicht; ob es reicht, zeigt nur
   der Versuch. Teste es an einer Test-Site: „Am Ziel nachsehen“ muss Einträge finden, „Entfernen“
   darf nicht mit „Zugriff abgelehnt“ enden.
2. **`Files.ReadWrite.All`:** Funktioniert laut Microsoft sicher, erlaubt der App aber, Dateien in
   allen Sites zu ändern und zu löschen. Vergib die Berechtigung dann nur für die Zeit der
   Nacharbeit und entzieh sie danach wieder.

fileshift entfernt nur in Sites, die es selbst angelegt hat, und nie dort, wo auch das Ziel einer
anderen Zeile liegt. Ab Version 0.70.0 erst am Tag des Umzugs, wenn Scan nach dem Schreibschutz,
letzter Lauf und neue Ablage erledigt sind (vorher ab der Ruhephase). Für einen reinen Test der
Berechtigung an einer Test-Site muss der Testbereich deshalb so weit sein.

## 7. Speicher in SharePoint (ab Version 0.25.0)

1. Unter **Einstellungen → Speicher in SharePoint** das Gesamtkontingent in GB eintragen. Es steht
   im SharePoint Admin Center auf der Seite „Aktive Websites“.
2. Für den belegten Speicher entweder der App die Berechtigung `Reports.Read.All` geben (der Worker
   liest den Wert dann einmal am Tag) oder den Wert von Hand eintragen.
3. **Einmal vergleichen:** Stimmt der Wert in fileshift ungefähr mit dem im Admin Center überein?
   Der Bericht von Microsoft hinkt einige Tage nach. Weicht er stark ab, schalte das Lesen aus und
   trag den Wert von Hand ein.

Liegt freier Platz minus Bedarf eines Bereichs unter der Sicherheitsreserve, sperrt fileshift den
Export dieses Bereichs und sagt, wie viel fehlt.

## 8. Berichte und Abgleich (ab Version 0.27.0)

Nach einem Lauf in Migration Manager auf der Seite des Bereichs unter **Berichte und Abgleich**:

1. In Migration Manager die Aufgaben des Bereichs markieren und den Zusammenfassungsbericht
   herunterladen („Aggregate Summary Report.csv“), dann in fileshift hochladen.
2. Für Aufgaben mit Fehlern den Aufgabenbericht herunterladen und daraus „ItemFailureReport.csv“
   hochladen, je Aufgabe einzeln.
3. fileshift zeigt je Ordner, ob alles umgezogen ist, und ordnet die Fehler ein. „Unklar“ heißt:
   Die Meldung kennt fileshift nicht. Prüfe sie selbst; die Stichwörter für die Einordnung stehen
   in `src/lib/migration-reports.ts` und lassen sich ergänzen.

Die Berichte sind in Migration Manager 90 Tage abrufbar.
