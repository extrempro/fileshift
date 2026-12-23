# fileshift – Spezifikation

Stand: 07.12.2026 · Status: Entwurf zur Durchsicht

fileshift ist eine selbst gehostete Web-Anwendung, die die Migration von Abteilungs- und Transferlaufwerken einer Synology-NAS nach Microsoft Teams/SharePoint plant, steuert und kontrolliert. Die eigentliche Datenübertragung übernimmt Microsoft Migration Manager; fileshift liefert Analyse, Planung, Abstimmung mit den Fachbereichen, Teams-Anlage, Export und Nachkontrolle.

Alle Namen, Pfade und Adressen in diesem Dokument sind Platzhalter (z. B. `nas-a`, `firma-a`, `example.com`).

---

## 1. Ziele und Abgrenzung

### Ziele

1. Die Struktur der Laufwerke analysieren: Umfang, Aktivität, Berechtigungen, Problemfälle.
2. Aus der Analyse Vorschläge für Teams, Kanäle und Archiv ableiten.
3. Die Zielstruktur gemeinsam mit den verantwortlichen Personen der Fachbereiche abstimmen.
4. Teams und Kanäle automatisiert anlegen.
5. Die Migration je Bereich über Migration Manager steuern (Export der Aufgaben, Import der Berichte).
6. Sicherstellen, dass jede Datei am Ende einen eindeutigen Zustand hat: **migriert**, **bewusst ausgeschlossen** (mit Grund und Entscheidung) oder **offen**.
7. Dateien, die nicht nach Teams umziehen, geordnet in eine eigene Sonderdaten-Freigabe auf der NAS überführen.

### Nicht-Ziele

- fileshift überträgt keine Dateien nach SharePoint. Das macht Migration Manager.
- fileshift übernimmt keine Datei- oder Ordnerberechtigungen nach SharePoint. Rechte werden neu und nur auf Ebene Team bzw. Kanal vergeben.
- fileshift verändert die alten Freigaben nicht. Sie sind nur lesend eingebunden.
- Keine dauerhafte Synchronisation zwischen NAS und SharePoint.

---

## 2. Begriffe

| Begriff                    | Bedeutung                                                                                                                                                                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Quelle**                 | eine Freigabe auf der NAS, z. B. `\\nas-a\abteilungen`                                                                                                                                                                                                   |
| **Scan**                   | vollständiger Lauf über alle Quellen; Ergebnis ist ein Schnappschuss mit Datum                                                                                                                                                                           |
| **Fund**                   | Ergebnis einer Prüfregel für eine Datei oder einen Ordner (Blocker, Warnung, ausgeschlossen)                                                                                                                                                             |
| **Mapping-Zeile**          | Zuordnung eines Quellordners zu Ziel-Team, Kanal und Zielordner; entspricht einer Aufgabe in Migration Manager                                                                                                                                           |
| **Bereich**                | Bündel von Mapping-Zeilen mit gemeinsamer Zuständigkeit, z. B. „Finanzen“                                                                                                                                                                                |
| **Gemeinsamer Bereich**    | Bereich, der mehreren Abteilungen gehört (typisch: Transferordner); je Abteilung eine verantwortliche Person                                                                                                                                             |
| **Verantwortliche Person** | prüft und gibt den Bereich frei; wird später Besitzer des Teams                                                                                                                                                                                          |
| **Vertretung**             | darf im Bereich alles außer der Freigabe                                                                                                                                                                                                                 |
| **Stichtag**               | Tag, an dem die Quelle schreibgeschützt wird und der letzte Lauf stattfindet                                                                                                                                                                             |
| **Ruhephase**              | Zeit zwischen Erstkopie und Stichtag; Umbenennen, Verschieben, Löschen sollen unterbleiben (für Verantwortliche „Kopieren“; seit 0.68.0 räumt die IT Gelöschtes und Umbenanntes am Ziel auf, sodass die Bitte nur noch für die zugeordneten Ordner gilt) |
| **Sonderdaten-Freigabe**   | neue Freigabe auf der NAS für Dateien, die nicht nach Teams umziehen                                                                                                                                                                                     |

---

## 3. Rollen und Rechte

Anmeldung ausschließlich über Entra ID (OIDC) mit den normalen Office-Konten.

| Rolle                      | Vergabe                            | Darf                                                                                                                                                                                                  |
| -------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **IT-Verwaltung**          | Entra-App-Rolle                    | alles: Scans, Regeln, Mapping, Zuständigkeiten, Fristen und Termine, Teams-Anlage, Export, Abgleich, Sonderdaten, Einstellungen                                                                       |
| **IT-Lesen**               | Entra-App-Rolle                    | alle IT-Ansichten nur lesen                                                                                                                                                                           |
| **Verantwortliche Person** | Zuweisung in fileshift pro Bereich | Bereichsansicht des eigenen Bereichs: Struktur bestätigen oder Änderung wünschen, Funde einsehen, Zugriff festlegen, Sonderfälle entscheiden, Rechte auf Sonderdaten festlegen, **Bereich freigeben** |
| **Vertretung**             | Zuweisung in fileshift pro Bereich | wie verantwortliche Person, aber **ohne Freigabe**                                                                                                                                                    |

Regeln:

- Wer welchen Bereich sieht, ergibt sich ausschließlich aus der Zuweisung. Es gibt keine zusätzliche Rechteverwaltung.
- Eine Person kann für mehrere Bereiche in unterschiedlichen Rollen zuständig sein. Nach der Anmeldung wählt sie oben ihren Bereich; es bleibt eine Anmeldung.
- Ein gemeinsamer Bereich gilt erst als freigegeben, wenn **alle** verantwortlichen Personen freigegeben haben.
- Bedienelemente für Aktionen sind nur sichtbar, wenn die Person das Recht dazu hat.

---

## 4. Architektur

```
                        ┌──────────────────────── Docker-Host ───────────────────────┐
 Browser ─────────────►  │ web (SvelteKit)  ◄──►  db (PostgreSQL)  ◄──►  worker       │
                        │                                               │  │  │      │
                        └───────────────────────────────────────────────┼──┼──┼──────┘
                                                                        │  │  │
                     CIFS, nur lesend: \\nas-a\abteilungen, \\nas-a\transfer ┘  │  │
                     CIFS, lesen/schreiben: \\nas-a\sonderdaten ────────────────┘  │
                     Graph API (App-Registrierung mit Zertifikat) ─────────────────┘

 Windows-VM: Migration-Manager-Agent ── liest dieselben Quellen per UNC ──► SharePoint Online
```

### Komponenten

| Komponente     | Aufgabe                                                                                                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **web**        | Oberfläche und API (SvelteKit, TypeScript); Anmeldung über Entra                                                                                                                             |
| **worker**     | Hintergrundaufträge: Scan, Rechte auflösen, Graph-Aufträge (Teams-Anlage, Abfragen), Abgleich, Kopier- bzw. Verschiebe-Vorbereitung, Benachrichtigungen; eigener Prozess aus demselben Image |
| **db**         | PostgreSQL 17 oder neuer: Scan-Ergebnisse, Mapping, Zuständigkeiten, Entscheidungen, Verlauf                                                                                                 |
| **Windows-VM** | Migration-Manager-Agent; nicht Teil von fileshift, aber Voraussetzung                                                                                                                        |

### Betrieb

- Deployment als Docker Compose.
- `BIND` (IP und Port) über Umgebungsvariable.
- Geheimnisse (Zertifikat der App-Registrierung, Passwörter der Dienstkonten) nur über `.env` bzw. Docker-Secrets, nie in der Datenbank oder im Repo.
- Das Container-Image enthält `smbclient`/`smbcacls` (Samba-Client-Werkzeuge) für das Auslesen der Berechtigungen.

### Konten und Rechte außerhalb von fileshift

| Konto                          | Art               | Rechte                                                                                                                                                           |
| ------------------------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `svc-fileshift-read`           | AD-Dienstkonto    | lesend auf alle Abteilungs- und Transferfreigaben (Scanner); wird auch vom Migration-Manager-Agenten genutzt oder es gibt ein zweites, gleich berechtigtes Konto |
| App-Registrierung `fileshift`  | Entra, Zertifikat | siehe Abschnitt 13                                                                                                                                               |
| IT-Konto für Migration Manager | Entra             | SharePoint-Administrator, nur für den CSV-Upload und die Aufgaben in Migration Manager                                                                           |

Die NAS ist Domänenmitglied; in den Dateirechten stehen AD-SIDs. Das lokale AD wird nach Entra synchronisiert.

---

## 5. Identitäten und Zuordnung

- Der Scanner liest die Berechtigungen als SIDs mit `smbcacls` direkt von der Freigabe (Lese-Dienstkonto).
- **Gruppen** werden im lokalen Active Directory nachgeschlagen (LDAPS, nur lesend, mit `ldapsearch`): Name und alle Mitglieder, auch über verschachtelte Gruppen. So werden auch Gruppen aufgelöst, die nicht nach Entra synchronisiert sind.
- **Personen** werden über ihre SID den Entra-Konten zugeordnet. Dafür lädt fileshift je Lauf einmal alle aus dem AD synchronisierten Benutzer über Microsoft Graph (`onPremisesSecurityIdentifier`). Die Entra-Konten braucht fileshift später für die Mitgliedschaften in Teams.
- Mitglieder einer Gruppe ohne Entra-Konto (z. B. nicht synchronisierte oder Dienstkonten) werden gezählt und angezeigt, aber nicht als Personen geführt.
- Ist LDAP nicht eingerichtet, wird alles über Graph aufgelöst. Das findet nur Gruppen, die nach Entra synchronisiert sind.
- Gespeichert werden je Person `displayName`, `userPrincipalName`, `onPremisesSecurityIdentifier`, `onPremisesSamAccountName`, `department`, `accountEnabled`.
- Bekannte System-Kennungen (z. B. „Jeder“, „Administratoren“) werden ohne Abfrage benannt.
- Nicht zuordenbar: gelöschte Konten und lokale Konten der NAS. Sie erscheinen in einer eigenen Liste und werden bei Vorschlägen **nicht** berücksichtigt. Nicht gefundene Kennungen werden bei jedem Scan erneut gesucht.
- Aufgelöste Kennungen werden nach etwa einem Tag erneut abgefragt, damit Änderungen an Gruppen ankommen.
- Die primäre Gruppe eines Kontos (meist „Domänen-Benutzer“) zählt bei der Mitgliedersuche nicht mit.
- Reine Cloud-Konten ohne AD-Gegenstück können Mitglied in Teams werden, aber **keine** Rechte auf der Sonderdaten-Freigabe erhalten. Die Oberfläche zeigt das bei der Auswahl an.

---

## 6. Scanner

### Ablauf

- Läuft zeitgesteuert (Standard: täglich 02:00) und auf Knopfdruck.
- Während des Laufs zeigen Übersicht und Prüfbericht den Schritt und den Fortschritt; die Anzeige aktualisiert sich von selbst.
- Geht rekursiv über alle konfigurierten Quellen.
- Eine Quelle lässt sich pausieren (der Scan lässt sie aus) oder löschen. Löschen entfernt nur, was fileshift dazu gespeichert hat: gescannte Ordner und Dateien, Funde und Zuordnungen samt importierten Berichten; Bereiche, Zuständigkeiten und Entscheidungen bleiben. Nur für die IT-Verwaltung, nach Eingabe des Quellennamens; gesperrt, sobald für einen Ordner der Quelle ein Team oder Kanal angelegt ist. Die Quelle wird sofort pausiert, das Löschen erledigt der Worker. Auf dem Laufwerk wird nichts geändert.
- Speichert pro Ordner: Pfad, Inode, Anzahl Dateien und Unterordner (direkt und gesamt), Größe, jüngste Änderung im Teilbaum, Berechtigungen (nur wo die Vererbung unterbrochen ist oder auf oberster Ebene).
- Berechtigungen werden bis zu einer einstellbaren Ordnertiefe gelesen (Standard: 3 Ebenen). Gespeichert werden sie für die oberste Ebene und für Ordner mit eigenen, nicht geerbten Rechten. Schlägt das Lesen fehl, läuft der Scan trotzdem durch; der Hinweis steht in der Ansicht „Berechtigungen“.
- Speichert pro Datei nur, was für Prüfregeln, Abgleich und Änderungserkennung nötig ist: Pfad, Inode, Größe, Änderungsdatum, Funde.
- Ordner, die das Dienstkonto nicht lesen kann, werden als Blocker „nicht lesbar“ gemeldet.

### Nachprüfung durch den Bereich

- Verantwortliche und Vertretung können in Schritt 2 ihre Ordner neu prüfen lassen, um zu sehen, ob das Aufräumen gereicht hat.
- Geprüft werden nur Namen und Pfadlängen in den zugeordneten Ordnern des Bereichs (Pfadlänge am Ziel und lokal, unzulässige Zeichen, Leerzeichen am Rand, reservierte Namen, Schreibweise). Dafür werden nur Verzeichnisse gelesen.
- Die Nachprüfung ersetzt die offenen Funde dieser Arten im Bereich im letzten Scan. Ausnahmen bleiben bestehen. Größen, Dateitypen, Rechte und die Kennzahlen der Ordner aktualisiert weiterhin nur der vollständige Scan.
- Höchstens einmal je Stunde und Bereich; nicht, solange ein vollständiger Scan läuft oder wartet. Jede Nachprüfung steht im Verlauf.

### Änderungserkennung

- Jeder Scan wird mit dem vorherigen verglichen: neu, geändert, gelöscht, umbenannt/verschoben.
- Umbenennen und Verschieben werden über die Inode erkannt (Btrfs, innerhalb desselben Volumes stabil).
- Ist ein Ordner aus einer Mapping-Zeile umbenannt worden, schlägt fileshift vor, das Mapping nachzuziehen, statt ihn als gelöscht zu melden.
- Neue Ordner auf oberster Ebene ohne Mapping erscheinen als „nicht zugeordnet“.

### Keine Nutzungsauswertung

- fileshift wertet **keine Zugriffsprotokolle** aus (z. B. das SMB-Transferprotokoll der NAS). Es wird nicht erfasst, welche Person welchen Bereich wie oft oder zuletzt genutzt hat.
- Aktivität wird nur je Ordner aus dem Änderungsdatum der Dateien abgeleitet, ohne Bezug zu Personen. Der Besitzer einer Datei wird nicht gespeichert.
- Personenvorschläge stammen ausschließlich aus den Berechtigungen und aus Entra (Abteilung, Leitung, Konto aktiv).

---

## 7. Prüfregeln

Jede Regel hat eine Stufe: **Blocker** (verhindert die Freigabe des Bereichs), **Warnung** (funktioniert danach evtl. nicht) oder **ausgeschlossen** (wird automatisch nicht migriert).

### Pfadlänge

- Maßgeblich ist der Pfad **am Ziel**: Ziel-Präfix aus dem Mapping (`/sites/<site>/Shared Documents/<kanal>/<zielordner>/`) plus relativer Pfad ab dem Quellordner.
- Über 400 Zeichen: **Blocker**.
- Lokaler Sync-Pfad über einem einstellbaren Wert (Standard 255, Annahme `C:\Users\<20 Zeichen>\firma-a\<Team> - <Kanal>\`): **Warnung**.
- Wird das Mapping geändert, zeigen Mapping-Liste und Editor den längsten Zielpfad sofort neu (der Scan merkt sich je Ordner den längsten Pfad darunter). Die einzelnen Funde im Prüfbericht rechnet der nächste Scan mit dem geänderten Ziel neu.
- Gibt es Zeilen für einen Ordner und einen Unterordner, gilt für Dateien die tiefere Zeile.
- Die Adresse der Site wird aus dem Namen geschätzt (ohne Leer- und Sonderzeichen), bis das Team angelegt ist; danach gilt die echte Adresse.
- Solange es für einen Ordner kein Mapping gibt oder er auf der NAS bleibt, rechnet der Scan mit angenommenen Präfixlängen (Standard je 60 Zeichen für Ziel und lokalen Sync, einstellbar). Solche Funde sind als vorläufig gekennzeichnet.

### Namen und Zeichen (Blocker)

- ungültige Zeichen: `" * : < > ? / \ |`
- Leerzeichen am Anfang oder Ende eines Namens
- Namen, die mit `~$` beginnen
- reservierte Namen: `.lock`, `CON`, `PRN`, `AUX`, `NUL`, `COM0`–`COM9`, `LPT0`–`LPT9`, `desktop.ini`
- `_vti_` irgendwo im Namen
- Ordner `forms` direkt auf oberster Ebene einer Bibliothek

### Größe

- über 250 GB: **Blocker**
- über einem einstellbaren Schwellwert (Standard 10 GB): **Warnung** „sehr groß“

### Automatisch ausgeschlossen

Ausgeschlossene Dateien werden je Ordner und Regel zu einem Fund mit Anzahl zusammengefasst; Systemordner der NAS werden nicht durchsucht.

- Synology: `@eaDir`, `#recycle`, `#snapshot`, `@SynoResource`, `.SynologyWorkingDirectory`
- Windows-Systemordner: `DfsrPrivate` (DFS-Replikation), `System Volume Information`, `$RECYCLE.BIN`
- Windows: `Thumbs.db`, `desktop.ini`, `~$*`, `*.tmp`
- macOS: `.DS_Store`, `._*`
- Verknüpfungen `*.lnk` (Standard: ausgeschlossen, pro Bereich änderbar)

### Warnungen (funktioniert danach evtl. nicht)

- Excel-Arbeitsmappen mit externen Verknüpfungen auf UNC- oder Laufwerkspfade (`.xlsx`, `.xlsm`, `.xlsb`, `.xltx`, `.xltm`): gelesen werden nur die Verweis-Dateien im Inneren der Arbeitsmappe, gespeichert die ersten fünf Ziele. Relative Verknüpfungen und Web-Adressen zählen nicht. Unveränderte Arbeitsmappen werden beim nächsten Scan nicht erneut geöffnet; kennwortgeschützte Arbeitsmappen lassen sich nicht prüfen.
- Access-Datenbanken: `.mdb`, `.accdb`
- Outlook-Datendateien: `.pst`
- OneNote-Notizbücher als Ordner mit `.one`-Dateien
- CAD-Dateien mit externen Referenzen (zunächst nur Dateityp-Erkennung `.dwg`)
- ausführbare Dateien und Skripte: `.exe`, `.msi`, `.bat`, `.cmd`, `.ps1`, `.vbs`
- Namen in Mac-Schreibweise (Unicode NFD statt NFC)

### Regelpflege

- In den Einstellungen änderbar: Annahmen zur Pfadlänge, Schwelle für sehr große Dateien, Ausschluss von Verknüpfungen (.lnk), Ordnertiefe für Berechtigungen und der Zeitplan. Die Grenzen von SharePoint (400 Zeichen, 250 GB) und die Listen der Namen und Dateitypen sind fest.
- Pro Bereich können Funde als **Ausnahme** markiert werden (mit Begründung und Person).

---

## 8. Analyse und Vorschläge

fileshift erzeugt aus dem Scan einen Entwurf für Mapping und Zuständigkeiten. Alles ist Vorschlag und wird von der IT bearbeitet.

| Befund                                                        | Vorschlag                                                                                   |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Ordner auf oberster Ebene mit eindeutiger Berechtigungsgruppe | ein Team; Unterordner werden Kanäle oder Ordner                                             |
| Unterordner mit abweichender, engerer Berechtigung            | privater Kanal (nie Einzelrechte auf Ordner)                                                |
| Transferordner, auf den 2–3 Abteilungen berechtigt sind       | geteilter Kanal oder eigenes Team                                                           |
| Transferordner für alle                                       | aufräumen, Inhalte zuordnen, Rest archivieren                                               |
| Bibliothek würde über 300.000 Dateien enthalten               | aufteilen (Hinweis)                                                                         |
| Zuständige                                                    | Personen mit Vollzugriff oder Schreibrecht auf oberster Ebene, Abteilungsleitung laut Entra |

Einzelheiten:

- **Sammelordner:** Ein Ordner, der nur andere bündelt (z. B. „Abteilungen“), lässt sich „aufteilen“. Er braucht dann selbst keine Zuordnung; Vorschläge und „nicht zugeordnet“ gelten für seine Unterordner, und das Team heißt wie der Unterordner. Das geht auch mehrfach hintereinander und lässt sich aufheben. Unterordner ohne eigene Rechte übernehmen die Rechte des Sammelordners. Dateien direkt im Sammelordner haben kein Ziel und werden gemeldet (seit 0.70.0, siehe „Dateien ohne Ziel“).
- Vorschläge gibt es für jeden Ordner der obersten Ebene und jeden Unterordner eines Sammelordners ohne Mapping-Zeile. Sie werden bei jedem Aufruf aus dem letzten Scan berechnet und nicht gespeichert. Übernehmen legt den Bereich und die Mapping-Zeilen an; danach ist alles wie von Hand angelegt änderbar.
- „Engere Berechtigung“ heißt: Der Unterordner hat eigene Rechte, und die Personen mit Zugriff sind eine echte Teilmenge der Personen auf dem Ordner der obersten Ebene. Unterordner mit Rechten für weitere Personen bekommen keinen Vorschlag, nur einen Hinweis.
- Für den Vergleich zählen Personen, nicht Gruppen. Administratoren-Gruppen und System-Konten zählen nicht mit, Verweigern-Einträge werden nur als Hinweis gemeldet.
- „Abteilung“ ist das Feld `department` aus Entra. Eine Abteilung zählt, wenn mindestens 2 Personen und 15 % der Berechtigten dazugehören. Bei 2–3 Abteilungen wird ein eigenes Team als gemeinsamer Bereich vorgeschlagen; bei mehr oder bei Zugriff für alle (Jeder, Authentifizierte Benutzer, Domänen-Benutzer) gibt es nur den Hinweis zum Aufräumen.
- Zuständige, in dieser Reihenfolge: Vollzugriff direkt, Vollzugriff über eine Gruppe, Schreibrecht direkt, Schreibrecht über eine Gruppe mit höchstens 5 Mitgliedern; höchstens 6 Personen. Die Abteilungsleitung laut Entra ist noch nicht umgesetzt (dafür müsste fileshift das Feld `manager` laden).
- Ein Team hat höchstens 30 private Kanäle; darüber gibt es einen Hinweis.

---

## 9. Oberfläche

Sprache: Deutsch, Ansprache durchgehend per „du“. Hell-/Dunkel-Modus mit „Automatisch“. Aufbau, Bausteine und Farben regelt [`gestaltung.md`](gestaltung.md): Jede Seite hat denselben Kopf, zeigt „Als Nächstes“ und nutzt dieselben Bausteine. Das Menü der IT folgt dem Ablauf (Analyse, Planung, Abstimmung, Umzug, System) und zeigt Zähler für Offenes.

### IT-Ansichten

1. **Übersicht** – Kennzahlen, Tabelle aller Bereiche (Frist, Tag des Umzugs, Fortschritt in 5 Schritten, offene Blocker mit Trend, Rückfragen, letzte Anmeldung, „Erinnern“), Eingang für Rückfragen und Änderungswünsche mit Sprung an die passende Stelle.
   1a. **Bereiche einrichten** – ersetzt im Menü „Vorschläge“, „Mapping“ und „Zuständigkeiten“. Die frühere Seite „Vorschläge“ gibt es nicht mehr; Vorschläge und Sammelordner stehen im Ordnerbaum. Links der Ordnerbaum aus dem letzten Scan (Unterordner werden beim Aufklappen nachgeladen; unter Sammelordnern startet er auf der zweiten Ebene) mit **einer Zeile je Ordner**: Haken, Name, Marken für „Vorschlag“ und Hindernisse, Größe und Stand (Bereich und Rolle, „kommt mit“, „Sammelordner“ oder „ohne Bereich“). Über dem Baum stehen **Filter** mit Zähler (Alle, Ohne Bereich, Mit Vorschlag, Mit Hindernissen; gezählt werden die Ordner, die zugeordnet werden sollen) und eine **Suche** nach dem Namen eines Ordners bis zur vierten Ebene (ohne Groß- und Kleinschreibung, höchstens 30 Treffer); ein Klick auf einen Treffer klappt den Weg dorthin auf. Filter, Suche und geöffneter Bereich stehen in der Adresse. Rechts steht **ein Feld, das sich nach der Aktion richtet** und beim Scrollen sichtbar bleibt: (1) nichts gewählt: die Liste der Bereiche; (2) Ordner angehakt: die **Auswahl** mit „Wird zu“ je angehaktem Ordner (Vorschlag von fileshift, eigenes Team, Kanal, privater Kanal, Archiv, neue Ablage), der Vorgabe für Ordner ohne eigene Angabe – **ein Team für den Bereich** oder **je Ordner ein eigenes Team** (Name des Ordners; ist der Name vergeben, mit Nummer) –, einem Satz, was entsteht, und den Knöpfen „Neuen Bereich anlegen“ und „Hinzufügen“ zu einem bestehenden Bereich; (3) Bereich geöffnet: die Vorschau „So sieht es in Teams aus“, eingeklappt die Liste seiner Ordner (ein Klick springt im Baum dorthin) und „Bereich auflösen“, dazu der Weg zur Seite des Bereichs; (4) Name eines Ordners angeklickt: seine **Einzelheiten** (Größe, Zahl der Dateien, letzte Änderung, heutige Rechte, Hindernisse), der fertige Vorschlag zum Übernehmen, „Als Sammelordner behandeln“, „Zuordnung aufheben“ und – bei Ordnern des geöffneten Bereichs – die **Rolle** samt Namen von Team und Kanal zum Ändern. Eine eigene Angabe unter „Wird zu“ geht dem Vorschlag vor, und ein Unterordner mit eigener Angabe bleibt neben dem angehakten Ordner darüber bestehen. Der erste Ordner mit der Rolle „eigenes Team“ wird das Team des Bereichs, weitere werden Teams mit dem Namen des Ordners. Ist ein Bereich geöffnet, klappt der Baum den Weg zu seinen Ordnern auf und hebt sie hervor. Ohne JavaScript stehen die Felder der Auswahl immer rechts und die Knöpfe je Ordner am Ordner. **Zurücknehmen:** „Zuordnung aufheben“ in den Einzelheiten des Ordners entfernt die Zeile; „Bereich auflösen“ entfernt alle Zeilen und den Bereich samt Zuständigkeiten und Entscheidungen. Beides nur, solange kein Ziel des Ordners bzw. Bereichs in Microsoft 365 angelegt ist; beides steht im Verlauf. Bei „ein Team für den Bereich“ heißt das Team wie der Bereich, und fileshift schlägt die Rolle vor: Der erste Ordner wird das Team; mehrere auf einmal werden Kanäle in einem Team mit dem Namen des Bereichs; eigene Rechte ergeben einen privaten Kanal. Ein Archiv entsteht nur, wenn die IT es ausdrücklich wählt. Ist das Ziel schon angelegt, bleibt die Rolle. Die Mapping-Tabelle und die Seite je Bereich bleiben erreichbar.
2. **Prüfbericht** – Kennzahlen, Filter nach Kategorie, Abteilung, Stufe und Pfad; Tabelle der Funde; Detail mit Problem, Pfadlängen-Rechnung und Vorschlag; Aktionen: Vorschlag ins Mapping, Bereich zuweisen, Ausnahme.
3. **Mapping** – Zeilen mit Quelle, Ziel (Team, Kanal, Kanaltyp, Zielordner), max. Pfadlänge, Status; Bearbeiten mit Live-Pfadlänge und Vorschau der CSV-Zeile; Teams anlegen; CSV-Export je Bereich (gesperrt, solange Blocker offen sind).
4. **Berechtigungen** – je Ordner die Einträge mit Name, Art, Recht, Herkunft (geerbt oder direkt) und Zahl der Personen; Liste der nicht zugeordneten Kennungen.
5. **Zuständigkeiten** – entfallen als eigene Liste (seit 0.39.0): Die Übersicht ist die Liste der Bereiche; Verantwortliche, Vertretung und Ordner stehen auf der Seite je Bereich. Eine Sicht „nach Person“ gibt es nicht mehr.
6. **Sonderfälle** – Konfiguration der Sonderdaten-Freigabe, Dateigruppen mit Entscheidungen, Rechte pro Bereich, Ablauf am Stichtag, Fehler aus den Migrationsläufen.
7. **Bereich** (Seite je Bereich) – Frist mit Verlängerung, Tag des Umzugs, Stand des Umzugs, Export, Berichte, neue Ablage; **Export** – gemeinsame Datei für mehrere Bereiche.
8. **Abgleich** – Vergleich letzter Scan ↔ Migrationsberichte pro Mapping-Zeile.
9. **Einstellungen** – Quellen, Prüfregeln, Zeitplan, Vorlagen für E-Mails, Ziel-Präfixe, Sonderdaten-Freigabe.
10. **Statistik** (seit 0.49.0) – der Stand des ganzen Projekts aus dem letzten Scan, nur für die IT: Datenmenge nach Stand (umgezogen = Bereich abgeschlossen, im Umzug = Ruhephase oder Tag des Umzugs, in Vorbereitung, ohne Bereich; ein Unterordner mit eigener Zuordnung zählt nur einmal), Kennzahlen (Anteil zugeordnet, abgeschlossene und freigegebene Bereiche, offene Hindernisse, überschrittene Fristen, offene Rückfragen, Ordner ohne Bereich), Bereiche je Station mit den Statuswörtern der Übersicht, was entsteht (Teams, Kanäle, private Kanäle, Archive, Ordner für die neue Ablage, je mit Datenmenge), Hindernisse nach Stand mit den häufigsten Arten und den Bereichen mit den meisten offenen, die größten Bereiche und die größten Ordner ohne Bereich, Zahlen je Laufwerk. **Verlauf:** je Tag ein Stand (`stat_snapshot`: Datenmenge gesamt, zugeordnet, umgezogen, Bereiche, abgeschlossene Bereiche, offene Hindernisse), festgehalten vom Worker (höchstens alle sechs Stunden) und beim Öffnen der Seite; gezeigt werden die letzten zwölf Monate als Kurve und als Tabelle. Es gibt keine Auswertung je Person.

### Bereichsansicht (Verantwortliche und Vertretung)

Eigene, vereinfachte Oberfläche ohne IT-Navigation und ohne Fachbegriffe. Oben: Bereichsauswahl (bei mehreren Bereichen), Umzugstermin, Frist, die fünf Schritte mit Stand und der nächste offene Schritt.

**Mehrere Bereiche (seit 0.57.0):** Wer für mehr als einen Bereich zuständig ist, sieht auf jeder Seite die Leiste „Deine Bereiche“ mit einem Reiter je Bereich (Name, „x von 5 Schritten“ oder „freigegeben“, nahe oder überschrittene Frist; der aktuelle hervorgehoben). Bei mehr als sechs Bereichen stehen dort der aktuelle und die dringendsten offenen, der Rest hinter „Alle … Bereiche“. Die Übersicht „Deine Bereiche“ nach der Anmeldung zeigt je Bereich eine Karte mit Fortschritt, nächstem Schritt und Frist, die nächste Frist vorn, freigegebene am Ende. Nach der Freigabe eines Bereichs weist ein Hinweis auf den nächsten offenen. Der Stand der anderen Bereiche darf bis zu 30 Sekunden alt sein; der aktuelle ist immer frisch.

Erklärungen für die Verantwortlichen:

- **„So läuft der Umzug“ (Einführung, seit 0.67.0)** öffnet sich beim ersten Besuch und bleibt über den Kopf erreichbar. Sieben Teile zum Blättern (seit 0.69.0; vorher fünf): (1) Worum es geht, mit einer Grafik, in der bis zu drei echte Ordner des Bereichs in ihre Kanäle wandern; (2) Teams kurz erklärt: das Team als Haus mit Kanälen als Zimmern, ein privater Kanal, Archiv und Ablage außerhalb von Teams als Grafik, darunter Team, Kanal, privater Kanal, Besitzer und Mitglied, Archiv und Ablage in je einem Satz; (3) Was Teams nicht kann: 400 Zeichen für den ganzen Weg, verbotene Zeichen und Namen, 250 GB je Datei, Dateitypen, die in Teams schlecht laufen, Rechte je Kanal statt je Ordner, jeweils mit dem Schritt, in dem es den Bereich betrifft; die Werte sind dieselben wie in der Prüfung (`src/lib/intro.ts`); (4) Dein Bereich: Rolle, Zahl der Ordner und wohin sie kommen, Frist mit verbleibenden Tagen, die andere zuständige Person, „Was auf dich wartet“ aus dem Stand der Schritte 1 bis 4, je Schritt mit offener Zahl und kurzem Text (Ordner prüfen, Einträge bereinigen, Personen bestätigen oder Besitzer festlegen, Sonderfälle entscheiden oder Personen für die Ablage festlegen; seit 0.69.1), erledigte Schritte mit Häkchen; Einträge, die die IT klären muss, zählen nicht mit; (5) die fünf Schritte; (6) Zeitleiste Vorbereitung · Kopieren · Umzugstag · Danach mit dem, was in jeder Phase auf dem Laufwerk erlaubt ist, und aufklappbar, was nicht nach Teams umzieht; (7) Hilfe, Ansprechperson und aufklappbar alle Begriffe zum Nachschlagen. Punkte, „Zurück“, „Weiter“, Pfeiltasten; „Überspringen“, Esc und der letzte Knopf führen zum ersten offenen Schritt. Beim Blättern springt der Fokus auf die Überschrift. Animationen laufen einmal und entfallen bei „Bewegung reduzieren“. Ohne JavaScript stehen die sieben Teile untereinander. Dass die Seite gesehen wurde, merkt sich ein Cookie ohne Personenbezug, einmal je Person und Browser, nicht je Bereich. Für Verantwortliche heißt die Ruhephase „Kopieren“. In Vorbereitung und Kopieren gilt nur, die Ordner aus Schritt 1 nicht umzubenennen oder zu verschieben, weil an ihren Pfaden Zuordnung, Aufgabe in Migration Manager und Schreibschutz hängen; alles darunter darf sich ändern, die IT räumt es am Ziel auf (seit 0.68.0). Für einen Bereich, dessen erste Liste vor 0.68.0 heruntergeladen wurde, gibt es keine Dateiliste von der ersten Kopie; dort zeigen Einführung und Freigabeseite die alte Bitte (nichts umbenennen, verschieben oder löschen).
- **Jeder Schritt** hat einen aufklappbaren Kasten „Warum fragen wir das, und was passiert danach?“. Schritt 4 erklärt zusätzlich, was jede Entscheidung bedeutet.
- **Führung durch die Schritte**: Oben auf jeder Schrittseite steht in einem Kasten, was hier zu tun ist, woran man erkennt, dass der Schritt fertig ist, und der Stand. Ist der Schritt fertig, führt eine Schaltfläche zum ersten noch offenen Schritt, zuletzt zur Freigabe. Unten auf jeder Schrittseite stehen „Zurück“ und „Weiter“. In der Schrittleiste ist die aktuelle Seite mit „Du bist hier“ markiert. Die Reihenfolge ist empfohlen, aber nicht erzwungen; freigeben geht erst, wenn die Schritte 1 bis 4 fertig sind.
- **„IT um Hilfe bitten“** steht unter jedem Schritt und führt auf die Seite „Hilfe von der IT“: Bitte zu einem Schritt oder allgemein, dazu alle Bitten des Bereichs mit den Antworten. Die Bitte ist eine Rückfrage der Art „Hilfe“ mit dem Bezug `step:<Nr>` (0 = allgemein).
- **Nur umbenennen, nicht verschieben**: Schritt 2 sagt ausdrücklich, dass der Bereich Namen ändert, aber nichts an eine andere Stelle verschiebt und die Ordner aus Schritt 1 selbst nicht umbenennt. Sonst stimmen Zuordnung und Zugriffslisten nicht mehr. Die Kürz-Vorschläge nennen nur Ordner unterhalb des zugeordneten Ordners.
- **Liste in Schritt 1 (seit 0.66.0):** Vorschau und Bestätigen sind eine Liste. Je Team, Archiv und „Ablage außerhalb von Teams“ ein Block (Teams nach Namen, dann Archive, dann die Ablage), darin eine Zeile je Ordner mit festen Spalten: neuer Ort (Kanal mit „für alle im Team“, „privat“ oder „geteilt“, ggf. Ordner darin) · Deine Entscheidung · kommt aus. In der Spalte „Deine Entscheidung“ steht bei offenen Ordnern das Knopfpaar „Passt | Ändern“; danach an derselben Stelle „Passt“ mit „Doch nicht“, „Wunsch bei der IT“ mit „Passt doch so“ und „Weiterer Wunsch“ oder „In Arbeit“. Hat die IT geantwortet, ist die Zeile markiert und zeigt Wunsch und Antwort. „Details“ zeigt Pfad mit „Pfad kopieren“, Dateien und Größe, bis zu drei Ebenen Unterordner (nur Ordner des eigenen Bereichs) und die bisherigen Wünsche. Ein Team ohne Ordner in „Allgemein“ bekommt den Hinweis „Kanal ‚Allgemein‘ bleibt zunächst leer“. Über der Liste klebt ein Kopf mit Stand, offenen Antworten und Wünschen, dem Schalter „Nur offene zeigen“ und „Alle … offenen passen“; der Hinweiskasten zum Schritt entfällt auf dieser Seite. Ohne JavaScript stellen `?nur=offen`, `?details=<Zeile>` und `?wunsch=<Zeile>` denselben Zustand her. Gruppen und Zustände rechnet `src/lib/structure-list.ts`.
- **Sprache**: einfache Wörter ohne Fachbegriffe („Laufwerk“, „Tag des Umzugs“, „lange Namen“ statt „Pfad“). Besitzer sehen das neue Team schon vor dem Umzug; die Texte sagen, dass sie sich umsehen dürfen, dort aber noch nicht arbeiten.
- **Texte der IT** (Einstellungen): wer bei Fragen hilft, wie die neue Ablage außerhalb von Teams für die Bereiche heißt (höchstens 60 Zeichen, eine Zeile; leer: „Ablage außerhalb von Teams“) und wie man sie erreicht. Alle sind freiwillig, die beiden Texte höchstens 600 Zeichen lang; gezeigt wird alles als reiner Text.

1. **Struktur prüfen** – neuer Ort in Teams ← bisheriger Ordner; je Zeile „Passt“ oder „Ändern“ (Änderungswunsch mit Kommentar).
2. **Dateien bereinigen** – Funde gebündelt nach Art, je Gruppe: Erklärung in einem Satz, „So behebst du es“, Liste mit Vorschlägen und Status; „Liste herunterladen“, „IT um Hilfe bitten“. Behoben wird direkt im bisherigen Laufwerk; der nächste Scan bestätigt es.
3. **Zugriff bestätigen** – je Team, privatem und geteiltem Kanal eine Personenliste mit Herkunft des bisherigen Zugriffs, Hinweisen aus Entra (andere Abteilung, Konto deaktiviert), Rolle (Besitzer oder Mitglied) und Entscheidung; Personen hinzufügen; Hinweis auf Ordner mit abweichenden Rechten mit Vorschlag „privater Kanal“.
4. **Sonderfälle** – je Gruppe: umziehen, mit Nacharbeit umziehen, neue Ablage außerhalb von Teams (Sonderdaten-Freigabe); Rechte auf der eigenen Sonderdaten-Freigabe pro Person (lesen, ändern, kein Zugriff).
5. **Freigeben** – nur möglich, wenn keine Blocker offen sind und alle Entscheidungen getroffen sind.

Einzelheiten zu Schritt 1:

- „Passt“ setzt die Mapping-Zeile auf „abgestimmt“; das lässt sich zurücknehmen, solange die Zeile nicht weiterverarbeitet ist. „Alles passt“ bestätigt alle offenen Zeilen ohne offenen oder beantworteten Änderungswunsch; eine Antwort der IT entscheidet die Person einzeln (seit 0.66.0).
- „Änderung wünschen“ legt eine Rückfrage an die IT an; eine schon bestätigte Zeile gilt damit wieder als offen. Die Antwort der IT steht im Bereich bei der Zeile.
- Ändert die IT das Ziel einer abgestimmten Zeile, muss der Bereich sie neu bestätigen.
- Die IT bearbeitet Rückfragen unter „Rückfragen“ (antworten, erledigen); die Navigation zeigt die Zahl der offenen.
- Je Person nimmt fileshift höchstens 20 Rückfragen, Bitten um Hilfe und Änderungswünsche in einer Stunde an.
- Die IT-Rollen geben keinen Zugang zur Bereichsansicht. Wer sie sehen will, braucht eine Zuweisung im Bereich.

Einzelheiten zu Schritt 2:

- Zum Bereich gehören die Funde des letzten Scans in seinen Ordnern, die umziehen. Hat ein Unterordner eine eigene Mapping-Zeile, entscheidet die tiefste Zeile; Ordner, die auf der NAS bleiben, zählen nicht.
- Gezeigt werden die Arten, die der Bereich selbst bereinigt: Pfadlänge, Zeichen und Namen, Excel-Verknüpfungen. Die Einträge stehen je Art **gebündelt nach dem Ordner, in dem sie liegen** (seit 0.52.0): je Art die zehn Ordner mit den meisten Einträgen, je Ordner zuerst fünf Einträge, weitere je 20 auf Klick; alle stehen in der Liste zum Herunterladen (CSV, je Art oder gesamt). Bei höchstens drei Ordnern sind alle aufgeklappt, sonst der erste.
- **Darstellung der Namen:** Ordner und Dateien tragen ein Symbol und das Wort „Ordner“ bzw. „Datei“ (ein Eintrag gilt als Ordner, wenn der letzte Scan unter diesem Pfad einen Ordner kennt). Unerlaubte Zeichen sind rot markiert; ein Leerzeichen am Anfang oder Ende eines Namens, also dort, wo Teams es ablehnt, erscheint als markiertes „␣“; Leerzeichen im Namen bleiben unmarkiert, auch mehrere hintereinander. Als Empfehlung ohne Pflicht steht dabei, in Namen möglichst wenige Leerzeichen zu verwenden. Namen brechen an Wortgrenzen um. Bei zu langen Pfaden steht der Weg zum Ordner als eingerückter Baum mit der Länge jedes Namens, der zu kürzende Ordner ist gelb markiert. Eine Legende steht über den Arten. Dieselbe Darstellung (Symbol, Name, darunter „in Laufwerk › Ordner“) gilt seit 0.53.0 auch in Schritt 1 für den bisherigen Ordner samt „Pfad kopieren“ und für die Unterordner sowie in Schritt 4 für die Beispiele je Gruppe. Seit 0.54.0 nutzt auch die IT-Ansicht sie für Ordner und Dateien der Laufwerke: Prüfbericht (Liste der Funde, mit Ordner oder Datei je Fund), Berechtigungen, Mapping-Liste und Zuordnung, Treffer und Einzelheiten unter „Bereiche einrichten“, Export (ausgelassene Ordner, Nacharbeit), Berichte je Bereich und Statistik. Ziele in SharePoint, Netzwerkpfade der Quellen und Pfade aus den Berichten von Migration Manager bleiben, wie sie sind.
- **Vorschläge und Kopieren:** Namensvorschläge (unerlaubtes Zeichen → Bindestrich, Leerzeichen am Rand weg, gekürzter Ordnername) stehen eigens am Eintrag und lassen sich kopieren. „Pfad kopieren“ legt den Ordner so in die Zwischenablage, wie die Nutzer ihn im Explorer sehen: die Angabe **„Pfad für Nutzer“** der Quelle (Laufwerksbuchstabe wie `S:\` oder Netzwerkpfad; gepflegt auf „Quellen“, nur IT-Verwaltung, Änderung im Verlauf) plus Ordner. Ohne Angabe gibt es den Knopf nicht. Kopieren braucht JavaScript; ohne steht der Pfad als Text da.
- Sehr große Dateien und besondere Dateitypen werden nur gezählt und in Schritt 4 entschieden. Nicht lesbare Einträge klärt die IT; automatisch Ausgeschlossenes und Ausnahmen werden nur gezählt.
- „IT um Hilfe bitten“ legt je Art eine Rückfrage an; die Antwort steht bei der Art.
- Zu lange Pfade werden gebündelt: fileshift nennt die Ordner, deren Umbenennen am meisten bringt (höchstens 5 je Laufwerk), jeweils mit der Zahl der Zeichen, um die der Name mindestens kürzer werden muss, und mit der Zahl der Einträge, die damit behoben sind. Gezählt wird nur der Teil des Pfads unterhalb des zugeordneten Ordners; ein Name wird nie unter 8 Zeichen gekürzt. Einen kürzeren Namen schlägt fileshift nur vor, wenn er an einer Wortgrenze endet. Ausgewertet werden höchstens 5.000 Einträge je Bereich.
- **Die Grenze steht als Zahl da** (seit 0.55.0): „Erlaubt sind 400 Zeichen“ für den ganzen Weg am neuen Ort, davon der Teil, den der neue Ort in Teams selbst braucht (aus den Funden; bei mehreren Zielen kleinster und größter Wert, vor der Zuordnung als „etwa“), und was für die eigenen Ordner und den Dateinamen bleibt. Am Eintrag steht „323 von 315 Zeichen“: der Weg unterhalb des zugeordneten Ordners gegen das, was ihm zusteht.
- **Lange Namen am PC (Hinweis, seit 0.58.0):** dieselbe Darstellung mit der Grenze aus den Prüfregeln („Am PC wird es ab 255 Zeichen eng“, davon der angenommene Ordner auf dem PC), „x von y Zeichen“ je Eintrag und den Ordnern, deren Kürzen am meisten bringt, samt Namensvorschlag. Die Karte bleibt freiwillig und sagt das ausdrücklich.
- Zu lange Pfade müssen behoben werden. „Bleibt auf dem Laufwerk“ gibt es nicht allein wegen der Länge.
- „Jetzt neu prüfen“ stößt die Nachprüfung an (Abschnitt 6); die Seite zeigt das Ergebnis von selbst.

Einzelheiten zu Schritt 3:

- Ein „Raum“ ist ein Team (alle Zeilen mit Standardkanal), ein privater oder geteilter Kanal oder eine Archiv-Site. Entschieden wird je Raum und Person.
- Die Personen kommen aus den Rechten der Ordner, die in den Raum umziehen: direkt eingetragene Konten und Mitglieder der Gruppen. Hat ein Ordner keine eigenen Rechte, gelten die des nächsten Ordners darüber. Administratoren-Gruppen zählen nicht.
- Zur Wahl stehen Besitzer, Mitglied und kein Zugriff. „Nur lesen“ gibt es nicht: Teams kennt nur Besitzer und Mitglieder, und Mitglieder dürfen ändern. Wer bisher nur lesen konnte, ist entsprechend markiert.
- Vorschlag je Person: Verantwortliche des Bereichs werden Besitzer, alle anderen Mitglied; deaktivierte Konten „kein Zugriff“. Nichts gilt, bevor der Bereich es speichert oder die Vorschläge übernimmt.
- Hinweise: Konto deaktiviert, andere Abteilung als die Mehrheit, bisher Zugriff für alle, berechtigte Konten ohne Konto in Microsoft 365, fehlender Besitzer, Unterordner mit eigenen Rechten.
- Der Bereich kann Personen hinzufügen und wieder entfernen.
- **Personensuche** (hier und unter Zuständigkeiten): Das Eingabefeld sucht beim Tippen live in Entra nach Name, E-Mail oder Anmeldename (ab 2 Zeichen, nur aktive Konten, höchstens 8 Treffer mit Gesamtzahl). Die Treffer erscheinen in einem schwebenden Fenster mit Kreis, Name und E-Mail; ↑↓ wählt, Enter übernimmt, Esc schließt. Der freie Eintrag eines Namens bleibt möglich: Ohne Auswahl sucht fileshift beim Abschicken selbst und fragt bei mehreren Treffern nach. Ist Entra nicht erreichbar, sucht fileshift in den schon bekannten Konten. Beim Suchen wird nichts gespeichert; ein Konto entsteht erst, wenn jemand ausgewählt oder zur Wahl gestellt wird. Suchen dürfen die IT sowie Verantwortliche und Vertretungen, höchstens 90-mal je Minute.
- Der Schritt ist fertig, wenn niemand mehr offen ist und jedes Team und jeder Kanal mindestens einen Besitzer hat. Ein Archiv hat keine Besitzer aus dem Bereich.
- Ordnen zwei Bereiche Ordner demselben Team zu, entscheidet jeder Bereich für sich; bei der Teams-Anlage werden die Entscheidungen zusammengeführt (Etappe 5).

Einzelheiten zu Schritt 4:

- Gruppen: je Art der Funde im Bereich (über 250 GB, sehr groß, Access, PST, OneNote, CAD, Programme). Eine Gruppe „Alter Ordner“ nach dem Alter der Dateien gibt es seit 0.51.0 nicht mehr; frühere Entscheidungen dazu sind entfallen.
- Je Gruppe schlägt fileshift eine Entscheidung vor; die Vorschläge sind fest hinterlegt. Dateien über 250 GB können nicht umziehen. Ein Hinweis für die IT ist freiwillig. Dass Dateien auf dem alten Laufwerk bleiben oder die IT von Hand einen anderen Ort sucht, gibt es als Entscheidung nicht: Was nicht nach Teams umzieht, kommt in die Sonderdaten-Freigabe. In der Bereichsansicht heißt sie so, wie die IT sie in den Einstellungen nennt.
- Kommt mindestens eine Gruppe in die Sonderdaten-Freigabe, legt der Bereich die Rechte auf dem Bereichsordner der Sonderdaten-Freigabe fest. Zur Wahl stehen die Personen, die in Schritt 3 Zugriff bekommen; Verantwortliche und Vertretung haben immer „Ändern“. Reine Cloud-Konten können keine Rechte erhalten.
- Der Schritt ist fertig, wenn jede Gruppe entschieden ist und, falls etwas in die Sonderdaten-Freigabe kommt, für jede mögliche Person ein Recht gewählt ist.
- Hier werden nur Entscheidungen gespeichert. Angewendet werden sie beim Export (Etappe 5) und beim Verschieben auf die Sonderdaten-Freigabe (Etappe 6).

Einzelheiten zu Schritt 5:

- Freigeben geht, wenn alle Ordner bestätigt sind, kein Blocker offen ist (auch keine nicht lesbaren Einträge), der Zugriff entschieden ist und die Sonderfälle entschieden sind. Dateien über 250 GB zählen nicht als offen, sobald über sie entschieden ist.
- Freigeben und Zurücknehmen kann nur, wer verantwortlich ist. Jede verantwortliche Person gibt für sich frei; der Bereich gilt als freigegeben, wenn alle freigegeben haben. Die Mapping-Zeilen wechseln dann auf „freigegeben“.
- Sobald eine Freigabe vorliegt, sind die Entscheidungen der Schritte 1, 3 und 4 gesperrt, bis sie zurückgenommen wird. Zurücknehmen geht, solange die IT noch nichts angelegt hat.
- Ändert die IT das Ziel oder den Bereich einer Zeile oder kommt eine Zeile dazu, sind alle Freigaben des Bereichs aufgehoben. Kommt eine verantwortliche Person dazu, fehlt deren Freigabe.
- **Stationen:** Für die IT durchläuft jeder Bereich acht Stationen in fester Reihenfolge: Ordner zugeordnet · Verantwortliche eingetragen · Bereich stimmt ab (Schritte 1 bis 4) · Freigegeben · Teams angelegt · Erste Kopie · Umgezogen · Abgeschlossen. Es zählt die erste offene Station; daraus ergeben sich der Status in einem Wort („Ordner fehlen“, „Verantwortliche fehlen“, „in Abstimmung“, „wartet auf Freigabe“, „Bereitstellen“, „Kopieren“, „Ruhephase“, „Umzugstag“, „abgeschlossen“; seit 0.65.0 mit denselben Namen wie die Phasen der Umzugs-Checkliste, die Schlüssel und damit der Verlauf der Statistik bleiben gleich), wer dran ist (IT oder Bereich) und der nächste Schritt. Eine offene Rückfrage des Bereichs legt ihn während der Abstimmung zur IT. Die Stationen werden aus dem Stand berechnet (`src/lib/stations.ts`) und nicht gespeichert.
- **Leiste über den Reitern (seit 0.65.0):** Über „Bereich“ und „Umzug“ steht dieselbe Leiste mit zwei Hälften. Links „Der Bereich bereitet vor“: Ordner · Verantwortliche · Abstimmung · Freigabe (aus den Stationen). Rechts „Die IT zieht um“: die fünf Phasen der Umzugs-Checkliste mit ihrem Zustand; ein gestricheltes Stück heißt „wartet auf die Frist“. Vor der Freigabe bleibt die rechte Hälfte leer, auch wenn schon etwas angelegt ist. Darunter steht genau ein nächster Schritt: vor der Freigabe der nächste Schritt aus den Stationen, danach die erste offene Aufgabe der Checkliste mit Knopf an die passende Seite (bei Bestätigungen und beim Stand zur Phase im Reiter „Umzug“). Während der Aufbewahrung steht dort „Nichts zu tun“ mit dem Datum. Ein Klick auf eine Phase springt zu ihr in der Checkliste (`#phase-…`). Berechnet in `src/lib/area-bar.ts`, nicht gespeichert.
- Die Übersicht der IT ist eine Arbeitsliste: je Bereich Status, nächster Schritt, Frist und Tag des Umzugs; Filter „Liegt bei mir“, „Wartet auf den Bereich“, „Überfällig“; die Statuswörter sind dort erklärt.
- **Hinweisbox:** Die IT-Seiten Quellen, Prüfbericht, Berechtigungen, Bereiche einrichten, Rückfragen, Teams und Export sowie Export und Berichte je Bereich zeigen oben drei feste Angaben: was hier zu tun ist, woran man „fertig“ erkennt und wohin es danach geht (`src/lib/it-help.ts`).

---

## 10. Teams-Anlage

- Über Graph, idempotent: Was schon existiert, wird erkannt und nicht doppelt angelegt.
- Pro Mapping-Zeile wird die tatsächliche Ziel-URL gespeichert. Standardkanäle sind Ordner in der Bibliothek des Teams; private und geteilte Kanäle haben eine eigene Site.
- Mitglieder werden **pro Person** gesetzt, nur auf Ebene Team bzw. Kanal. Keine Einzelrechte auf Ordner oder Dateien.
- Verantwortliche Personen werden Besitzer des Teams.
- Mitglieder erhalten den Zugriff erst **am Stichtag** (bis dahin nur Besitzer bzw. IT), damit nicht parallel in Teams und auf der NAS gearbeitet wird.
- Namenskonvention für Teams: als Muster mit dem Platzhalter `{name}` festlegbar (z. B. `ABT-{name}`), auf der Seite „Teams“. Vorschläge bilden Teamnamen nach dem Muster; der Plan prüft jeden Teamnamen dagegen. Archive und Kanäle haben kein Muster.
- **Plan (Vorschau):** Die Seite „Teams“ zeigt, welche Teams, Kanäle und Archive angelegt würden: Besitzer (laut Schritt 3, dazu die Verantwortlichen der Bereiche), Zahl der Personen, die erst am Stichtag dazukommen, Kanäle mit Art. Gesperrt ist ein Team, solange ein beteiligter Bereich nicht freigegeben ist, ein Besitzer fehlt, der Name nicht zum Muster passt oder ein privater oder geteilter Kanal keinen Besitzer hat.
- **Abgleich mit Microsoft 365:** Auf Knopfdruck sucht fileshift nur lesend nach Gruppen mit genau dem Namen. Gibt es das Team schon, wird es nicht neu angelegt; gibt es eine gleichnamige Gruppe anderer Art oder mehrere, ist die Zeile gesperrt.
- Ein Archiv ist eine Microsoft-365-Gruppe mit Site, ohne Team.
- **Anlegen:** je Team auf Knopfdruck und nur, wenn der Plan nach frischem Abgleich „würde angelegt“ zeigt. Ein gleichnamiges Team, das fileshift nicht selbst angelegt hat, wird nie neu angelegt oder verändert; es lässt sich nur übernehmen (siehe unten). Das erste Anlegen braucht eine ausdrückliche Bestätigung.
- **Vorhandenes Team übernehmen (seit 0.72.0):** Zeigt der Abgleich genau ein Team mit dem Namen („existiert schon“), kann die IT-Verwaltung es mit Häkchen übernehmen. fileshift merkt sich Team, Kanäle und die Adressen der Dateiordner (`provisioned_team.adopted`) und setzt die Zeilen auf „bereitgestellt“; in Microsoft 365 wird dabei nur gelesen. Regeln:
  - **Nur mit Zielordner:** Jede Zeile in dieses Team braucht einen Zielordner („Ordner in einem Kanal“), damit sich die Kopie nicht mit Vorhandenem mischt. Gibt es den Zielordner am Ziel schon, wird nicht übernommen; lässt sich das nicht lesen, weist fileshift darauf hin, und die IT bestätigt es mit dem Häkchen.
  - **Keine Kanäle anlegen:** Übernommen werden der erste Kanal und gewöhnliche Kanäle, die es im Team schon gibt. Private und geteilte Kanäle gehen nur in Teams, die fileshift selbst anlegt.
  - **Besitzer und Mitglieder bleiben, wie sie sind:** fileshift trägt dort niemanden ein. „Mitglieder freischalten“ gibt es für übernommene Teams nicht; die Entscheidungen aus Schritt 3 wirken dort nicht, und wer Mitglied ist, sieht die Daten ab der ersten Kopie.
  - **Nacharbeit nur innerhalb der Zielordner:** In der Site eines übernommenen Teams entfernt fileshift nur, was unterhalb des Zielordners einer heutigen Zeile liegt; alles andere bleibt zur Prüfung von Hand.
  - „Erneut abgleichen“ zieht neue Zeilen und fehlende Adressen nach. Die Übernahme lässt sich zurücknehmen, solange alle beteiligten Bereiche auf „Vorbereitung“ stehen; die Zeilen gehen dann auf „freigegeben“ zurück.
- Der Ablauf ist ein Zustand je Team, der sich fortsetzen lässt und nichts doppelt anlegt: Team anlegen (privat, mit einer Besitzerin oder einem Besitzer) → warten, bis Microsoft 365 es eingerichtet hat → weitere Besitzer → Kanäle (private mit ihren Besitzern, geteilte zunächst mit einer Person) → Adressen der Dateiordner → Mapping-Zeilen auf „bereitgestellt“.
- Die Adresse des Dateiordners je Kanal wird als Ziel der Mapping-Zeile gespeichert. fileshift liest sie über Graph, wenn die App `Files.Read.All` hat; sonst trägt die IT sie von Hand ein.
- **Archive** legt fileshift ebenfalls je Archiv auf Knopfdruck an: eine private Microsoft-365-Gruppe (`Group.Create`) mit den Verantwortlichen als Besitzern, ohne Team. Ohne Besitzer mit aktivem Konto wird nichts angelegt. Die Kurzadresse der Gruppe entsteht aus dem Namen; ist sie vergeben, braucht das Archiv einen anderen Namen. Als Ziel der Mapping-Zeilen gilt die Adresse der Bibliothek (gelesen mit `Files.Read.All` oder von Hand eingetragen).
- Besitzer eines privaten Kanals, die weder Besitzer des Teams noch Verantwortliche sind, werden vor dem Anlegen des Kanals Mitglied des Teams (Voraussetzung von Microsoft 365). Sie sehen die Standardkanäle des Teams damit schon vor dem Stichtag.
- **Mitglieder freischalten:** je Team oder Archiv auf Knopfdruck mit Bestätigung, und erst, wenn der Stand des Bereichs auf „Tag des Umzugs“ oder „abgeschlossen“ steht. Eingetragen werden die Personen mit Entscheidung „Mitglied“: ins Team, in private und geteilte Kanäle, bei Archiven in die Gruppe. Wer nur in einem privaten Kanal Mitglied oder Besitzer ist, wird dafür auch Mitglied des Teams. Deaktivierte Konten werden ausgelassen. fileshift merkt sich je Person, was erledigt ist, und trägt niemanden doppelt ein. Seit 0.70.0 erst nach der Nacharbeit am Ziel (wie in der Checkliste), damit niemand sieht, was dort nicht hingehört; die IT-Verwaltung kann das mit Grund übergehen (`orderSkipped` und Grund im Verlauf).

---

## 11. Migration

### Export für Migration Manager

- CSV je Bereich für den Massen-Upload, auf der Seite des Bereichs; dazu unter „Export“ eine gemeinsame Datei für mehrere ausgewählte Bereiche (nur solche, die bereit sind). Format laut Microsoft (geprüft am 02.12.2026): sechs Spalten, UTF-8, Kopfzeile `FileSharePath,,,SharePointSite,DocLibrary,DocSubFolder`; die zweite und dritte Spalte bleiben leer.
- Eine Zeile je zugeordnetem Ordner des Bereichs. Der Inhalt des Quellordners kommt in den Dateiordner des Kanals, darunter in den Zielordner der Zeile.
- Der Quellpfad ist der UNC-Pfad der Quelle (Sicht des Windows-Agenten, an der Quelle einstellbar) plus Ordner.
- Site und Ordner stammen aus der Adresse des Dateiordners, die bei der Teams-Anlage gespeichert wurde. Die fünfte Spalte ist der angezeigte Name der Bibliothek; er lässt sich aus der Adresse nicht ableiten und ist deshalb einstellbar (Vorgabe „Documents“).
- **Gesperrt**, solange nicht jede Zeile bereit ist: Bereich freigegeben, kein offener Blocker im Bereich, Team bzw. Kanal angelegt, Adresse des Dateiordners bekannt. Exportiert wird nur der ganze Bereich.
- Nicht in der Datei: Ordner mit Ziel „Neue Ablage außerhalb von Teams“.
- **Export merken und vergleichen (seit 0.62.0):** Beim Herunterladen merkt sich fileshift je Bereich die Zeilen der Datei und den Scan, auf dem sie beruht (auch beim Export mehrerer Bereiche). Die Exportseite des Bereichs zeigt unter „Seit dem letzten Export“: neue Zeilen, Zeilen mit anderem Ziel (gleiche Quelle; Groß- und Kleinschreibung im Pfad zählt nicht), weggefallene Zeilen und neue Ordner ohne Zuordnung, die seit dem Scan des Exports entstanden sind (in den Laufwerken des Bereichs bis zur Tiefe seiner Zeilen, je Fund der oberste neue Ordner, höchstens 30). Neue Dateien und Unterordner unter einer Zeile nimmt der nächste Lauf von selbst mit.
- **Zusatzliste:** nur neue und geänderte Zeilen, im selben Format; danach gilt der Stand von heute als exportiert. Für Zeilen mit anderem Ziel und weggefallene Zeilen löscht die IT die alte Aufgabe in Migration Manager von Hand; gibt es nur Weggefallenes, vermerkt sie das mit „Aufgaben in Migration Manager gelöscht“. Gesperrt wie der Export, solange Zeilen nicht bereit sind.
- **Gegen falsche Listen (seit 0.64.0):** Dateinamen mit Bereich, Tag und laufender Nummer (`migration-manager-<Bereich>-<JJJJ-MM-TT>-<n>.csv`, Zusatzliste mit `-zusatz`). Die ganze Liste eines schon exportierten Bereichs gibt es ein zweites Mal nur mit Häkchen (auch beim Export mehrerer Bereiche); ohne Häkchen lehnt fileshift ab, weil ein zweiter Upload doppelte Aufgaben ergibt.
- **Gegenprobe:** Beim Import der Zusammenfassung aus Migration Manager vergleicht fileshift die Aufgaben darin mit der erwarteten Liste des Bereichs: fehlende Zeilen (nicht hochgeladen), Aufgaben, die zu keinem Bereich gehören (alte Liste), doppelte Aufgaben (gleiche Quelle mehrfach) und Aufgaben mit anderem Ziel (Site und Ordner; der Name der Bibliothek zählt nicht, weil er in der Adresse anders heißt). Aufgaben anderer Bereiche im selben Bericht sind in Ordnung. Das Ergebnis steht unter „Berichte“; in der Checkliste gelten „Erste Kopie“ und „Letzter Lauf“ (Bericht nach dem Schreibschutz) erst als erledigt, wenn die Gegenprobe passt.
- **Am Tag des Umzugs:** erst Schreibschutz, dann neuer Scan, dann vergleichen, dann der letzte Lauf. Ist der letzte Scan älter als der Schreibschutz, weist die Seite darauf hin.
- **Erster Export und Dateiliste (seit 0.68.0):** Beim ersten Herunterladen der ganzen Liste (auch beim Export mehrerer Bereiche) hält fileshift die Dateiliste von der ersten Kopie fest (Abschnitt „Ruhephasen-Verstöße und Bereinigung“). Dafür darf der letzte fertige Scan höchstens einen Tag alt sein; sonst ist der erste Export gesperrt, und die Seite verweist auf den Prüfbericht. Seit 0.70.0 ergänzt jeder weitere Export und jede Zusatzliste die Liste aus dem letzten Scan.
- **Nacharbeit am Ziel:** Migration Manager kopiert jeden Ordner vollständig und kann Unterordner oder einzelne Dateien nicht auslassen. fileshift listet deshalb, was am Ziel liegt, aber nicht dorthin gehört: (1) Unterordner mit eigener Zeile (eigenes Ziel, auch aus anderen Bereichen, oder neue Ablage), (2) Dateien, die laut Schritt 4 bleiben, gelöscht werden oder woanders hinkommen, (3) seit 0.68.0, was der Bereich seit der ersten Kopie gelöscht, umbenannt oder verschoben hat, (4) seit 0.70.0 Ziele aus früheren Exporten, die heute keine Zeile mehr haben (anderes Ziel, etwa ein privater Kanal statt des Standardkanals, oder die Quelle zieht nicht mehr um) – jeweils mit dem Ort am Ziel. Bei (4) gelten der Ordner eines Kanals, eine ganze Bibliothek und alles, was ein heutiges Ziel berührt, als Überschneidung und werden nie automatisch entfernt. Die Liste gibt es zum Herunterladen. In der Checkliste steht die Nacharbeit seit 0.68.0 am Umzugstag nach dem letzten Lauf und vor „Mitglieder freischalten“: Jeder weitere Lauf kopiert Unterordner mit eigener Zeile wieder mit, und die Mitglieder sollen nichts davon sehen.
- **Entfernen am Ziel:** fileshift sieht über Graph nach, welche Einträge der Nacharbeit am Ziel liegen („Am Ziel nachsehen“, ändert nichts), und entfernt sie nach Bestätigung durch die IT-Verwaltung. Entfernt wird erst am Tag des Umzugs (seit 0.70.0, vorher ab der Ruhephase), und erst wenn Scan nach dem Schreibschutz, letzter Lauf und neue Ablage erledigt sind: Vorher fehlt in der Liste, was seit der ersten Kopie gelöscht wurde, und der letzte Lauf kopierte Entferntes wieder mit. Nur in Sites, deren Adresse an einem von fileshift angelegten Kanal oder Archiv hängt, und nie an einer Stelle, an der (oder in der oder über der) auch das Ziel einer anderen Zeile des Bereichs liegt; solche Einträge prüft die IT von Hand. Ein Ordner wird nur entfernt, wenn dort ein Ordner liegt, eine Datei nur, wenn dort eine Datei liegt. Entferntes landet im Papierkorb der Site. Je Durchgang höchstens 200 Einträge; der nächste macht weiter. Jeder Durchgang steht mit den entfernten Pfaden im Verlauf.
- Automatisch ausgeschlossene Dateien lässt Migration Manager nur über seine eigenen Einstellungen aus (versteckte Dateien, Dateiendungen).
- Berechtigungen der Freigabe werden **nicht** übernommen; die Einstellung dafür in Migration Manager bleibt aus.
- Die Datei ist für Migration Manager bestimmt, nicht für Excel: Werte werden nicht gegen Formeln entschärft, damit Pfade unverändert bleiben. Jeder Export steht im Verlauf. Seit 0.70.1 laden nur noch die IT-Verwaltung und nur aus der Anwendung heraus (Link oder Knopf auf der Seite, nicht über eine getippte oder fremde Adresse): Der Download hält fest, was exportiert wurde, und ergänzt die Dateiliste. Kanalname und Zielordner dürfen nicht mit `=`, `+`, `-` oder `@` beginnen (seit 0.70.1).

### Phasen pro Bereich

| Phase                              | Erlaubt auf der NAS                                                                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vorbereitung (bis zur Freigabe)    | alles; nur die zugeordneten Ordner (Schritt 1) nicht umbenennen oder verschieben                                                                                            |
| Ruhephase (Erstkopie bis Stichtag) | alles wie in der Vorbereitung; Gelöschtes und Umbenanntes räumt die Nacharbeit am Ziel auf (seit 0.68.0; ohne Dateiliste: Umbenennen, Verschieben, Löschen möglichst nicht) |
| Stichtag                           | Quelle schreibgeschützt ab morgens, letzter vollständiger Lauf, Nacharbeit, dann Zugriff in Teams                                                                           |

- **Späte Änderungen (seit 0.71.0):** Ab der Ruhephase berühren manche Änderungen der IT die Freigabe des Bereichs: Verantwortliche zuweisen, ablösen oder entfernen, Ziel oder Bereich einer Zeile ändern, eine Zeile anlegen oder löschen. Sie gehen dann nur mit Häkchen und Grund; der Grund steht im Verlauf (`bereich.spaete_aenderung`). Eine neue Vertretung braucht keinen Grund. In „Bereiche einrichten“ sind solche Änderungen für diese Bereiche gesperrt; die Seite verweist auf die Zeile im Mapping. Der Bereich muss danach wie bisher neu freigeben.
- **Löschen (seit 0.70.1):** Ein Bereich lässt sich nicht mehr löschen, sobald für ihn etwas in Microsoft 365 angelegt ist, der Stand nicht mehr „Vorbereitung“ ist oder der Schreibschutz steht; eine Zeile nicht mehr, sobald ihr Ziel angelegt ist. Das Ziel einer Zeile lässt sich weiter ändern.
- **Jeder Bereich zieht für sich um.** Wellen gibt es nicht. Der Bereich trägt Frist, Tag des Umzugs und Stand selbst.
- **Ein Team oder Archiv gehört immer genau einem Bereich.** Eine Zuordnung, die einen zweiten Bereich in dasselbe Team oder Archiv brächte, wird abgelehnt. Sollen zwei Abteilungen in ein Team, werden sie ein gemeinsamer Bereich mit mehreren Verantwortlichen. Ziele, die sich aus älteren Daten noch mehrere Bereiche teilen, zeigt die Übersicht als Liste.
- **Frist:** Die IT trägt je Bereich ein, bis wann die Verantwortlichen freigegeben haben sollen. Der Bereich sieht die Frist oben in seiner Ansicht; die Übersicht markiert „läuft bald ab“ (7 Tage) und „überfällig“. Ein späteres Datum ist eine **Verlängerung** und braucht einen kurzen Grund; der Bereich liest dann „verlängert bis …“. Ein früheres Datum ist eine Korrektur. Jede Änderung steht im Verlauf.
- **Tag des Umzugs:** eigenes Datum je Bereich, das die IT nach der Freigabe festlegt.
- Die IT setzt den **Stand des Umzugs** je Bereich von Hand: Vorbereitung, Ruhephase, Tag des Umzugs, abgeschlossen. Ab der Ruhephase kann der Bereich seine Freigabe nicht mehr zurücknehmen.
- **Reihenfolge (seit 0.59.0):** Die Stände folgen aufeinander. „Ruhephase“ setzt voraus, dass der Bereich freigegeben ist und seine Teams, Kanäle und Archive angelegt sind; „Tag des Umzugs“ den gesetzten und geprüften Schreibschutz; „abgeschlossen“ den Tag des Umzugs. Zurück geht immer. Fehlt eine Voraussetzung oder wird ein Stand übersprungen, zeigt fileshift, was fehlt; die IT-Verwaltung kann den Stand dann mit Häkchen und Grund (höchstens 300 Zeichen) trotzdem setzen, etwa wenn ein Bereich außerhalb von fileshift umgezogen ist. Das steht mit Grund und den übersprungenen Punkten im Verlauf (`bereich.phase_uebersprungen`). Nicht überspringen lässt sich der Schreibschutz, wenn „Tag des Umzugs“ gesetzt wird.
- Die Seite des Bereichs zeigt den geschätzten Speicherbedarf: Größe der zugeordneten Ordner ohne Doppelzählung verschachtelter Zeilen und ohne Ordner, die in die neue Ablage kommen, plus 10 % für Versionen. Einzelne ausgeschlossene Dateien und Entscheidungen aus Schritt 4 sind darin noch nicht abgezogen.
- Die Ruhephase darf so lang sein, wie die erste Kopie braucht; weitere Läufe holen Neues und Geändertes nach, die Nacharbeit räumt Gelöschtes und Umbenanntes auf.
- Der letzte Lauf ist ein vollständiger inkrementeller Lauf, kein reiner Delta-Lauf (sonst werden Dateien mit altem Änderungsdatum übersehen).

### Ruhephasen-Verstöße und Bereinigung

Umgesetzt seit 0.68.0 (`src/lib/server/baseline.ts`).

- **Dateiliste von der ersten Kopie:** Beim ersten Herunterladen der ganzen Liste für Migration Manager kopiert fileshift aus dem letzten Scan alle Ordner und Dateien unter den Zeilen des Bereichs, die umziehen, in eine eigene Tabelle (`copy_baseline`, `baseline_entry`: Laufwerk, Pfad, Ordner oder Datei, Inode; keine Inhalte, keine Personen). Der Scan darf dafür höchstens einen Tag alt sein. Seit 0.70.0 ergänzt jeder weitere Export, jede Zusatzliste und der Knopf „Dateiliste mit dem letzten Scan ergänzen“ die Liste um alles, was der letzte Scan unter den Zeilen kennt (neue Zeilen und neue Dateien aus weiteren Läufen); was einmal drin stand, bleibt drin. Was zwischen zwei Scans entsteht und wieder verschwindet, kennt fileshift nicht; das bleibt am Ziel liegen. Liegen zwischen dem Scan der Liste und dem ersten Bericht aus Migration Manager mehr als zwei Tage, weist die Export-Seite darauf hin. Beim Zurücksetzen des Stands bleibt die Liste stehen: Was schon kopiert ist, liegt weiter am Ziel.
- **Vergleich:** Mit jedem neueren Scan sieht fileshift nach, was aus der Liste fehlt. Taucht dieselbe Inode unter anderem Pfad auf, gilt der Eintrag als umbenannt oder verschoben, sonst als gelöscht. Von einem fehlenden Ordner zählt nur der oberste. Nicht gemeldet wird, was unter einem Ordner liegt, den der Scan nicht lesen konnte, und ein zugeordneter Ordner, der selbst fehlt (dann ist die Zuordnung kaputt; das zeigt die Zuordnung, nicht die Nacharbeit). Auf einmal gezeigt werden höchstens 20.000 Ordner und 20.000 Dateien; die Seite sagt, wenn es mehr sind.
- **Bereinigung:** Die Abweichungen stehen als dritte Art in der Nacharbeit am Ziel und werden wie diese über Graph entfernt: erst nach „Am Ziel nachsehen“ und Bestätigung durch die IT-Verwaltung, in den Papierkorb der Site, nie bei Überschneidung mit einem anderen Ziel. Der Vergleich gilt erst nach dem Scan nach dem Schreibschutz als vollständig; Bestätigen und Entfernen gehen deshalb erst danach (seit 0.70.0 erzwungen).
- **Löschen der Liste:** Sind die alten Ordner gelöscht und geprüft („Aufräumen“), löscht fileshift die Dateiliste des Bereichs.
- Die ältere, nie befüllte Tabelle `cleanup_item` aus der ersten Planung ist entfernt (Migration `0031`).

### Schreibschutz am Stichtag

- Die Freigabe-Berechtigungen in DSM eignen sich nicht: Bei Freigaben mit Windows-ACL schreibt DSM sie als vererbbaren Eintrag an den obersten Ordner. „Nur lesen“ dort lässt Unterordner mit eigenen Schreibrechten beschreibbar (an einer NAS nachgestellt).
- Stattdessen je Bereich ein Skript nach dem Muster der neuen Ablage, das die IT-Verwaltung per SSH ausführt. Es setzt an jedem obersten Ordner des Bereichs in der alten Freigabe **einen** Eintrag „Schreiben verweigern“ (`deny`, vererbt auf Ordner und Dateien) für die Gruppe aus den Einstellungen (vorgesehen: alle Konten der Domäne). Verweigert werden Schreiben, Anhängen, Löschen, Attribute schreiben, Rechte ändern und Besitz übernehmen; Lesen bleibt, auch für das Lesekonto und Migration Manager. Die vorhandenen Rechte bleiben unangetastet.
- Aufrufe: `probe` (ändert nichts), `lock` (setzt den Eintrag, wiederholbar), `check` (prüft, dass der Eintrag an jedem Ordner selbst steht; ein geerbter zählt nicht), `unlock` (entfernt genau diesen Eintrag; Ordner, die inzwischen verschoben sind, zählen als erledigt). Jeder Lauf endet mit `ERGEBNIS <Aufruf> <Kennung> <in Ordnung> <fehlt> <Fehler>`.
- Seite „Schreibschutz – Schritt für Schritt“ je Bereich: Vorab prüfen · Skript auf die NAS bringen (Kennung aus dem Inhalt, SHA-256 zum Vergleich) · Probelauf · Schreibschutz setzen · Prüfen. Die IT trägt jeweils die Ergebniszeile ein; nur ein passendes Ergebnis schließt den Schritt ab. Steht der Schutz, gilt das festgehaltene Skript, auch wenn sich die Ordner des Bereichs danach ändern; „Aufheben“ setzt die Seite zurück.
- **Pflicht:** Der Stand „Tag des Umzugs“ lässt sich erst setzen, wenn der Schreibschutz gesetzt und geprüft ist; seit 0.70.1 gilt das auch auf dem Rückweg von „abgeschlossen“. Wird der Schutz am Tag des Umzugs aufgehoben, geht der Stand auf „Ruhephase“ zurück. Die Station „Umgezogen“ nennt ihn als ersten Schritt.
- fileshift schreibt weiterhin nicht auf die NAS und prüft das Ergebnis nicht selbst. Alle Schritte stehen im Verlauf.
- **An einer NAS geprüft (DSM 7, 04.12.2026):** Der vererbte Verweigern-Eintrag gewinnt auch in Unterordnern mit eigenen Schreibrechten; Anlegen, Ändern und Löschen werden dort abgelehnt. Noch offen ist nur der erste Lauf des Skripts selbst an einem echten Bereich.
- Die früher geplante Automatisierung über die interne DSM-API `SYNO.Core.Share.Permission` entfällt.
- **Ordner anderer Bereiche darunter (seit 0.61.0):** Der Eintrag wird vererbt. Liegt unter einem obersten Ordner des Bereichs ein Ordner eines anderen Bereichs, würde er mitgesperrt. Schritt 1 nennt solche Ordner, wenn ihr Bereich weder selbst gesperrt noch am Tag des Umzugs oder abgeschlossen ist. Das Skript lässt sich dann nur mit Häkchen und Grund erzeugen; beides steht im Verlauf (`bereich.schreibschutz_skript_uebersprungen`).
- **Aufheben nur bei Abbruch (seit 0.60.0):** „Schreibschutz aufheben“ ist kein Schritt des normalen Ablaufs. Die Seite zeigt es zugeklappt unter „Nur bei Abbruch des Umzugs“, etwa wenn der Umzug verschoben wird und der Bereich am alten Ort weiterarbeiten muss. Ab „abgeschlossen“ ist es weg und wird abgelehnt. Setzt die IT den Stand von „Tag des Umzugs“ oder „abgeschlossen“ zurück, erinnert fileshift daran, dass der Schreibschutz noch steht.

### Alte Ordner löschen (seit 0.60.0)

- Nach dem Stand „abgeschlossen“ bleiben die alten Ordner **sechs Monate** schreibgeschützt stehen, damit man dort noch nachschlagen kann. fileshift speichert, seit wann der Bereich abgeschlossen ist; wer den Stand zurücksetzt, hält die Frist an, und sie beginnt beim nächsten „abgeschlossen“ neu. Bereiche, die vor 0.60.0 abgeschlossen wurden, zählen ab ihrer letzten Änderung.
- Bis dahin sagt die Station „Umgezogen“, bis wann die Ordner stehen bleiben. Nach Ablauf erinnert fileshift auf der Seite des Bereichs und in der Übersicht („IT ist dran“), auch wenn eine frühere Station übersprungen wurde.
- Seite „Alte Ordner löschen – Schritt für Schritt“ je Bereich, nach dem Muster des Schreibschutzes: Vorab prüfen · Schnappschuss und Skript · Probelauf (`probe`) · Löschen (`delete`) · Prüfen (`check`). Jeder Lauf endet mit `ERGEBNIS <Aufruf> <Kennung> <in Ordnung> <übersprungen> <Fehler>`; nur ein passendes Ergebnis schließt den Schritt ab.
- **Vorab:** Stand „abgeschlossen“, sechs Monate um, Schreibschutz gesetzt und geprüft. Liegt unter einem Ordner des Bereichs ein Ordner eines anderen Bereichs, verschwindet er mit; das geht erst, wenn auch dessen sechs Monate um sind.
- **Sicherungen im Skript:** Es löscht dieselben Ordner, die der Schreibschutz gesperrt hat, und nur, wenn dort noch genau dessen Verweigern-Eintrag steht (am Ordner selbst, nicht geerbt). Ein Ordner ohne den Eintrag wird übersprungen und gemeldet. Nie eine Freigabe selbst (`/volumeN/<Freigabe>/<Ordner>` ist das Mindeste), keine Verknüpfungen. Ein Ordner, den es nicht mehr gibt (etwa in die neue Ablage verschoben), zählt als erledigt.
- Nach dem Löschen lässt sich der Stand nicht mehr zurücksetzen. Alle Schritte und das Herunterladen des Skripts stehen im Verlauf. fileshift selbst schreibt weiterhin nicht auf die NAS.

### Umzugs-Checkliste (seit 0.63.0)

- Jeder Bereich hat für die IT zwei Reiter: **Bereich** (Personen, Frist, Zuordnung, Stand von Hand) und **Umzug**. Der Reiter „Umzug“ zeigt alles nach der Freigabe als Checkliste in fünf Phasen: Bereitstellen · Kopieren · Umzugstag · Abschließen · Aufräumen. Eine Phase öffnet sich, wenn die vorige erledigt ist; „Aufräumen“ erst sechs Monate nach „abgeschlossen“.
- **Arten von Aufgaben:** Was fileshift kennt, hakt es selbst ab (Teams angelegt, Tag des Umzugs, Liste heruntergeladen, Schreibschutz geprüft, Scan nach dem Schreibschutz, Vergleich mit dem Export ohne offene Punkte, neue Ablage verschoben, Mitglieder freigeschaltet, Abgleich vollständig, alte Ordner gelöscht). Erste Kopie und letzter Lauf gelten über die Gegenprobe mit dem Bericht als erledigt. Was sonst in Migration Manager passiert (Scan-Lauf, weitere Läufe) und die Nacharbeit am Ziel bestätigt die IT-Verwaltung; fileshift hält fest, wer wann bestätigt hat, und die Bestätigung lässt sich zurücknehmen. Was nicht nötig ist (keine Teams, nichts für die neue Ablage, keine Nacharbeit), gilt als erledigt. Zieht nichts nach Teams oder ins Archiv um (nur neue Ablage), gelten seit 0.70.0 Export, Scan-Lauf, Kopien, Vergleich und Abgleich als nicht nötig.
- **Reihenfolge am Umzugstag (seit 0.70.0):** Die Nacharbeit am Ziel lässt sich erst bestätigen und entfernen, wenn Scan nach dem Schreibschutz, letzter Lauf und neue Ablage erledigt sind; Mitglieder lassen sich erst nach der Nacharbeit freischalten (die IT-Verwaltung kann das auf der Seite „Teams“ mit Grund übergehen).
- **Stand weiterschalten:** „Ruhephase“, „Tag des Umzugs“ und „abgeschlossen“ sind Aufgaben der Checkliste. Der Knopf ist erst frei, wenn die Aufgaben davor in der Phase erledigt sind; es gelten die Regeln für den Stand. Überspringen mit Grund und Korrekturen gibt es nur im Reiter „Bereich“ unter „Stand von Hand ändern“. Seit 0.70.0 nennt „abgeschlossen“ von Hand offene Aufgaben vom Umzugstag und vom Abschließen und geht dann nur mit Grund: Damit beginnen die sechs Monate bis zum Löschen der alten Ordner.
- Aufgaben einer Phase, die der Stand schon hinter sich hat, gelten als erledigt.
- Vor der Freigabe ist keine Phase dran, und „nicht nötig“ entscheidet die Checkliste erst danach, weil sich die Zuordnung bis dahin noch ändern kann. Was fileshift vor der Freigabe schon erkennt (etwa Teams angelegt, Tag des Umzugs eingetragen), steht als „schon vorbereitet“ da und zählt erst ab der Freigabe als erledigt (seit 0.65.1). Ein Stand nach der Vorbereitung zählt wie freigegeben.
- Die Seiten Schritt für Schritt (Schreibschutz, neue Ablage, alte Ordner löschen) und Export und Berichte führen zurück in die Checkliste. Der nächste Schritt auf der Bereichsseite führt nach der Freigabe in die Checkliste.

### Ablauf je Bereich

1. Scan aktualisieren, Mapping mit den Bereichen abstimmen, Bereiche freigeben lassen
2. Teams und Kanäle anlegen (nur Besitzer)
3. CSV exportieren, in Migration Manager hochladen
4. Scan-Lauf in Migration Manager (nur prüfen)
5. Erstkopie, Beginn der Ruhephase
6. Delta-Läufe bis zum Stichtag
7. Stichtag: Snapshot der Quelle, Quelle schreibgeschützt, neuer Scan und Vergleich mit dem Export (Zusatzliste), letzter vollständiger Lauf, Sonderdaten verschieben, Nacharbeit am Ziel entfernen, Mitglieder in Teams freischalten
8. Berichte importieren, Abgleich, Bereich abschließen

---

### Dateien ohne Ziel (seit 0.70.0)

- Dateien direkt in der obersten Ebene eines Laufwerks, in einem Sammelordner oder in einem anderen Ordner über den Zuordnungen gehören zu keiner Zeile: Sie ziehen nicht um, bekommen keinen Schreibschutz und werden nicht gelöscht. „Bereiche einrichten“ nennt sie je Ordner mit Zahl, die Übersicht die Summe mit Verweis. Grundlage ist die Zahl der Dateien direkt im Ordner aus dem letzten Scan (eine Abfrage, nur Zahlen). Ordner, die ganz ohne Bereich sind, stehen ohnehin „ohne Bereich“ im Baum und zählen hier nicht.
- Sind alle Bereiche eines Laufwerks am Tag des Umzugs oder abgeschlossen, erinnert fileshift daran, auch die oberste Ebene der Freigabe für das Schreiben zu sperren: Der Schreibschutz gilt nur für die Ordner der Bereiche. fileshift prüft das nicht; ein Skript dafür gibt es noch nicht.

## 11a. Speicherplatz in SharePoint

Der Speicher im Tenant reicht nicht für alles auf einmal. fileshift überwacht ihn deshalb und verhindert, dass der Umzug eines Bereichs das Kontingent sprengt.

- **Daten:** Den belegten Speicher liest der Worker einmal am Tag aus dem Bericht „SharePoint-Speicher“ von Microsoft Graph (`Reports.Read.All`; jüngster Tag, Zeile für alle Arten von Sites, sonst deren Summe). Der Bericht hinkt einige Tage nach. Das Gesamtkontingent liefert Graph nicht; die IT trägt es in den Einstellungen ein. Der belegte Speicher lässt sich dort auch von Hand eintragen; ein jüngerer Wert von Hand gilt vor dem Bericht. Gespeichert wird je Tag ein Wert, höchstens 180 Tage.
- **Prognose je Bereich:** Größe der zugeordneten Ordner des Bereichs ohne Doppelzählung und ohne Ordner, die in die neue Ablage kommen, zuzüglich 10 % für Versionen. Einzelne ausgeschlossene Dateien und Entscheidungen aus Schritt 4 sind noch nicht abgezogen; die Prognose liegt damit eher zu hoch.
- **Sicherheitsreserve:** einstellbar (Standard 10 % des Kontingents). Liegt freier Platz minus Prognose unter der Reserve, ist der CSV-Export des Bereichs **gesperrt**, mit Hinweis, wie viel fehlt. Bewertet wird nur vor der Erstkopie (Phase Vorbereitung): Danach steckt der Bereich schon im Verbrauch. Ohne Kontingent oder Messwert wird nicht gesperrt.
- **Anzeige:** Karte „Speicher in SharePoint“ in der Übersicht (frei, belegt, Stand, Bedarf aller noch nicht kopierten Bereiche zusammen); Hinweis auf der Seite des Bereichs.
- **Verlauf:** Die Karte zeigt den belegten Speicher als Kurve über die gespeicherten Tage, mit dem Kontingent als Linie.
- **Hilfen zum Sparen:** fileshift kennt je Bereich die fünf größten zugeordneten Ordner.
- **Noch offen:** E-Mail-Warnungen bei Schwellwerten; sie hängen an der Entscheidung zum Mailversand.

## 12. Sonderfälle und Sonderdaten-Freigabe

### Entscheidungen

Für Funde der Arten „sehr groß“, „über 250 GB“, Dateitypen mit Warnung entscheiden die Verantwortlichen je Dateigruppe:

- umziehen
- umziehen mit Nacharbeit (z. B. Excel-Verknüpfungen neu setzen; eine Erinnerung nach dem Stichtag ist noch nicht umgesetzt)
- kommt in die Sonderdaten-Freigabe (in der Bereichsansicht: „Ablage außerhalb von Teams“ oder der Name aus den Einstellungen)

„Löschen“ („Wird nicht mehr gebraucht“) steht seit 0.56.0 nicht mehr zur Wahl; so entschiedene Gruppen sind seitdem wieder offen. Für Dateien über 250 GB bleibt damit nur die Sonderdaten-Freigabe.

fileshift schlägt je Gruppe eine Entscheidung vor; dass die IT eigene Standard-Entscheidungen vorgibt, ist noch nicht umgesetzt. Jede Entscheidung wird mit Person und Zeitpunkt gespeichert.

### Sonderdaten-Freigabe

- Eine zentrale Freigabe `\\nas-a\sonderdaten` auf **demselben Volume** wie die Quellen.
- Ablage: `/<Bereich>/<Originalpfad>`.
- Pro Bereich eine `_LIESMICH.txt`: warum die Dateien dort liegen, wer entschieden hat, Prüfdatum (Standard: nach 12 Monaten).
- **Rechte legen die Verantwortlichen fest** (je Person: lesen, ändern, kein Zugriff); verantwortliche Person und Vertretung dürfen immer ändern. Die Rechte hängen an **zwei Gruppen je Bereich im AD** (eine für „ändern“, eine für „lesen“; die Lese-Gruppe nur, wenn jemand nur lesen soll). Die Namen bildet fileshift aus einem einstellbaren Muster mit `{bereich}` und `{recht}` (Standard `fs-ablage-{bereich}-{recht}`). Die IT legt die Gruppen an und befüllt sie; fileshift nennt Namen und Mitglieder und bietet PowerShell-Befehle zum Kopieren. Das Verschiebe-Skript trägt nur die Gruppen mit `synoacltool` am Bereichsordner ein. Spätere Wechsel geschehen über die Mitgliedschaft. fileshift hat dafür kein Dienstkonto und keinen Schreibzugriff auf die NAS.
- Ablage genau: `/<Bereich>/<Name der Quelle>/<Originalpfad>`. Verschoben werden die Dateien der Gruppen, für die der Bereich die neue Ablage gewählt hat, und ganze Ordner, die die IT der neuen Ablage zugeordnet hat.
- **Rechte in der neuen Ablage:** Die neue Ablage ist eine Freigabe mit Windows-ACL. DSM schreibt die Freigabe-Berechtigung als vererbbaren Eintrag an den obersten Ordner. Damit das nicht auf die Bereiche durchschlägt, **erbt der Ordner eines Bereichs nichts von oben**: Das Skript schaltet dort die Vererbung ab und trägt ausdrücklich ein: die zwei Gruppen des Bereichs und die „weiteren Einträge“ aus den Einstellungen (mindestens einer mit Vollzugriff, z. B. die Administratoren; optional weitere Konten mit Lesen oder Ändern). **Verschobene Ordner und Dateien verlieren mitgebrachte eigene Einträge** und erben nur noch vom Ordner des Bereichs. Die Prüfung meldet jeden Eintrag am Bereichsordner, der nicht vorgesehen ist, eine wieder eingeschaltete Vererbung und eigene Rechte darunter. Das Verhalten von `synoacltool` dafür (`-del-archive … is_inherit`, `-enforce-inherit` je Pfad) ist an einer NAS mit DSM 7 nachgestellt.
- Übertragung am Stichtag durch **Verschieben** auf der NAS. fileshift erzeugt dafür ein Skript; die IT-Verwaltung führt es per SSH aus. Die Seite „Neue Ablage – Schritt für Schritt“ je Bereich führt durch sieben Schritte; offen ist immer nur der nächste:
  1. **Vorab prüfen**: Einstellungen zur NAS vollständig, Bereiche freigegeben, alle Personen mit Recht haben ein Konto im lokalen AD, Gruppennamen eindeutig, keine Namen mit Steuerzeichen. Die Seite zeigt die Gruppen mit ihren Mitgliedern und die erwarteten Pfade der Quellen auf der NAS zum Gegenprüfen.
  2. **Gruppen und Snapshot**: Die IT bestätigt, dass die Gruppen im AD angelegt und befüllt sind und die NAS sie kennt, sowie Schnappschüsse der Quell-Freigaben und der neuen Ablage.
  3. **Skript**: fileshift hält das Skript fest (Kennung aus dem Inhalt, SHA-256 zum Vergleich auf der NAS). Ändert sich die Liste vor dem Verschieben, muss es neu erzeugt und der Probelauf wiederholt werden; nach dem Verschieben gilt das festgehaltene Skript weiter.
  4. **Probelauf** (`probe`): ändert nichts, zählt und zeigt die Rechte.
  5. **Verschieben** (`run`): legt Bereichsordner an, setzt Rechte, schreibt `_LIESMICH.txt`. Schlägt dabei etwas fehl (zum Beispiel kennt die NAS eine Gruppe nicht), bricht das Skript ab, bevor es etwas verschiebt. Sonst verschiebt es. Überschreibt nichts am Ziel; ein erneuter Lauf überspringt, was schon verschoben ist.
  6. **Ergebnis prüfen** (`check`): alles am Ziel, nichts mehr in der Quelle, Rechte vorhanden.
  7. **Abschluss**: Stichprobe mit einem Konto des Bereichs, Hinweis zu den Schnappschüssen; fileshift vermerkt die Rechte als gesetzt.
- Jeder Lauf endet mit einer Zeile `ERGEBNIS <Aufruf> <Kennung> <in Ordnung> <fehlt> <Ziel belegt> <Fehler> <Rechte>`. Die IT trägt sie ein; nur ein Ergebnis, das zur Kennung und zur erwarteten Zahl passt, schließt den Schritt ab.
- Einstellungen „Neue Ablage auf der NAS“: Volume (z. B. `/volume1`), Name der Freigabe, Schreibweise der Domänenkonten (`DOMÄNE\name` oder `name@domäne`) Name der Domäne und Muster für die Gruppennamen. Der Pfad einer Quelle auf der NAS ergibt sich aus dem Volume und ihrem UNC-Pfad.
- fileshift selbst schreibt nie auf die NAS, weder in die alten Freigaben noch in die neue Ablage. Das Ergebnis der Läufe kennt fileshift nur aus der eingetragenen Zeile; der nächste Scan zeigt zusätzlich, dass die Dateien in der Quelle fehlen.
- Ordnet die IT im Mapping einen ganzen Ordner dem Ziel „Neue Ablage außerhalb von Teams“ zu (früher „Bleibt auf der NAS“), verschiebt das Skript ihn als Ganzes in den Ordner seines Bereichs. Der Bereich legt dafür in Schritt 4 die Rechte fest, auch wenn er selbst nichts für die neue Ablage gewählt hat. Auf dem alten Laufwerk bleibt nichts zurück.

### Fehler aus Migrationsläufen und Abgleich

- Je Bereich gibt es die Seite „Berichte und Abgleich“. Die IT-Verwaltung lädt dort Berichte aus Migration Manager hoch (CSV, höchstens 10 MB je Datei); Spalten laut Microsoft-Dokumentation (geprüft am 02.12.2026).
- **Zusammenfassung** („Aggregate Summary Report.csv“, eine Zeile je Aufgabe): Zuordnung zur Mapping-Zeile über den Quellpfad (ohne Rücksicht auf Groß- und Kleinschreibung und Schrägstrich am Ende). Gespeichert werden Status und Zahlen je Aufgabe. Meldet Migration Manager die Aufgabe als erfolgreich und nichts als nicht umgezogen, wechselt die Mapping-Zeile auf „migriert“; ein späterer Bericht mit Fehlern nimmt das zurück.
- **Fehlerliste** („ItemFailureReport.csv“, je Aufgabe): Zuordnung zum tiefsten Ordner des Bereichs, in dem die Datei liegt; der jüngste Bericht ersetzt die Fehler dieses Ordners.
- Einordnung der Fehler nach Stichwörtern in Kategorie und Meldung, weil Microsoft die möglichen Werte nicht nennt: **vorübergehend** (Datei in Benutzung, Zeitüberschreitung, Drosselung) → der nächste Lauf wiederholt es; **dauerhaft** (Name, Pfad, Größe, Berechtigung) → jemand muss etwas ändern; alles andere **unklar**.
- **Abgleich** je Ordner: Dateien laut letztem Scan, Soll und Ist laut Bericht, Fehler nach Art, Urteil (umgezogen, mit Fehlern, läuft noch, kein Bericht). Die Zahl aus dem Scan dient nur dem Vergleich.
- **Hinnehmen (seit 0.70.0):** Meldet der Bericht für eine Aufgabe eine Zahl nicht umgezogener Dateien, kann die IT-Verwaltung das mit Grund hinnehmen (Tabelle `migration_acceptance`, im Verlauf). Die Aufgabe gilt dann als „hingenommen“ und zählt für den Abschluss wie „umgezogen“, solange kein späterer Bericht mehr Fehlendes meldet. Eine Aufgabe, die als Ganzes gescheitert ist (ohne Zahl), lässt sich nicht hinnehmen. Die Hinnahme lässt sich zurücknehmen. Hingenommen wird je Aufgabe, nicht je Datei, weil die Zusammenfassung nur Zahlen je Aufgabe liefert und die Fehlerliste nicht immer vorliegt.
- Noch offen: Aufgaben aus dauerhaften Fehlern für den Bereich. (Was der Bereich in der Ruhephase löscht oder umbenennt, räumt seit 0.68.0 die Nacharbeit am Ziel auf.)

---

## 13. Graph-Berechtigungen

App-Registrierung `fileshift`, Anmeldung per Zertifikat. Vor der Umsetzung gegen die aktuelle Doku zu prüfen und auf das Minimum zu reduzieren.

| Zweck                                               | Berechtigung (Anwendung)                                                              |
| --------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Benutzer inkl. `onPremisesSecurityIdentifier` lesen | `User.Read.All`                                                                       |
| Gruppen lesen                                       | `GroupMember.Read.All`                                                                |
| Bestand prüfen (Plan)                               | `GroupMember.Read.All` (schon vorhanden)                                              |
| Teams anlegen                                       | `Team.Create`                                                                         |
| Archive (Gruppen ohne Team) anlegen                 | `Group.Create`                                                                        |
| Kanäle anlegen und finden                           | `Channel.Create`, `Channel.ReadBasic.All`                                             |
| Mitglieder privater/geteilter Kanäle (am Stichtag)  | `ChannelMember.ReadWrite.All`                                                         |
| Team-Mitglieder setzen                              | `TeamMember.ReadWrite.All`                                                            |
| Mitglieder von Archiven (am Stichtag)               | `GroupMember.ReadWrite.All`                                                           |
| Adressen der Dateiordner lesen (optional)           | `Files.Read.All`; ohne sie Eingabe von Hand                                           |
| Nacharbeit am Ziel entfernen                        | `Sites.Selected` mit Schreibrecht je Site (in Erprobung), sonst `Files.ReadWrite.All` |
| Speicherverbrauch abfragen (optional)               | `Reports.Read.All`; ohne sie Eingabe von Hand                                         |
| E-Mails versenden (Einladungen, Erinnerungen)       | `Mail.Send`, eingeschränkt auf ein Funktionspostfach per Exchange-Zugriffsrichtlinie  |

Anmeldung der Benutzer: delegiert, nur `openid`, `profile`, `email`, `User.Read`.

---

## 14. Datenschutz, Sicherheit, Barrierefreiheit

### Datenschutz und Betriebsrat

- Es gibt keine Nutzungsauswertung und keine Auswertung von Zugriffsprotokollen (siehe Abschnitt 6). Personenbezogen verarbeitet werden Stammdaten aus Entra/AD, die bisherigen Berechtigungen sowie Entscheidungen in fileshift. Der Betriebsrat wird vorab informiert; die Unterlage dafür ist `docs/betriebsrat.md`.
- Gespeichert werden Pfade, Metadaten und Berechtigungen, **keine Dateiinhalte**. Ausnahme: Auslesen externer Verknüpfungen aus Excel-Dateien im Speicher, ohne Ablage des Inhalts.
- Löschkonzept: Scan-Rohdaten werden nach Abschluss des Bereichs auf Zusammenfassungen reduziert; nach Projektende werden alle personenbezogenen Daten gelöscht, nur der Abschlussbericht bleibt.

### Sicherheit

- Nachweis nach OWASP ASVS 5.0 Level 2 (`docs/sicherheit.md`).
- Quellen nur lesend eingebunden; fileshift hat keinen Schreibzugriff auf die NAS. Verschieben und Rechte in der neuen Ablage erledigt ein Skript, das die IT-Verwaltung ausführt.
- Zugriff auf Bereiche serverseitig geprüft (Zuweisung), zusätzlich Row-Level-Security in PostgreSQL.
- Verlauf aller Änderungen an Mapping, Zuständigkeiten, Entscheidungen, Freigaben und Einstellungen (wer, wann, was, vorher/nachher).
- Eine zentrale Prüfung schützt alles unter `/it` und `/bereich` (Seiten, ihre Daten, Endpunkte, Aktionen) nach der Route, die tatsächlich ausgeführt wird; jede Aktion prüft zusätzlich selbst. Ändernde Anfragen werden nur von der eigenen Adresse und nur als Formular angenommen.
- Sitzungen enden nach 8 Stunden ohne Aktivität; Höchstdauer 12 Stunden mit einer IT-Rolle, 7 Tage ohne.
- Abgelehnte Zugriffe angemeldeter Personen stehen im Verlauf (wer, wann, Adresse ohne Eingaben; gedrosselt).
- CodeQL und Semgrep in der CI; Abhängigkeiten aktuell halten.

### Barrierefreiheit und Bedienung

- WCAG 2.2 AA, Gestaltung nach ISO 9241.
- Alle Aktionen per Tastatur erreichbar, echte Bedienelemente, Kontraste geprüft.
- E2E-Tests (Playwright) für die Kernabläufe.

---

## 15. Datenmodell (Übersicht)

| Tabelle                                   | Inhalt                                                                                                                                                        |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source`                                  | Quellen (UNC-Pfad, Container-Pfad, Pfad für Nutzer, aktiv)                                                                                                    |
| `scan`                                    | Scan-Läufe (Start, Ende, Status, Kennzahlen)                                                                                                                  |
| `folder`                                  | Ordner je Scan (Pfad, Inode, Umfang, jüngste Änderung, Berechtigungen)                                                                                        |
| `file`                                    | Dateien je Scan (Pfad, Inode, Größe, Änderungsdatum) – nur aktueller und Erstkopie-Stand werden vollständig gehalten                                          |
| `finding`                                 | Funde (Regel, Stufe, Pfad, Bereich, Status, Ausnahme)                                                                                                         |
| `principal`                               | AD-Konten und -Gruppen (SID, Name, Typ, Entra-ID, aktiv)                                                                                                      |
| `area`                                    | Bereiche (Name, gemeinsam ja/nein, Freigabestatus, Stand des Umzugs, Tag des Umzugs, Frist mit erster Frist und Grund der Verlängerung)                       |
| `area_role`                               | Zuständigkeiten (Bereich, Person, Rolle verantwortlich/Vertretung)                                                                                            |
| `mapping`                                 | Mapping-Zeilen (Quelle, Bereich, Team, Kanal, Kanaltyp, Zielordner, Ziel-URL, Status)                                                                         |
| `access_decision`                         | Personen je Team/Kanal (Rolle, Entscheidung, Herkunft)                                                                                                        |
| `special_decision`                        | Entscheidungen zu Sonderfällen je Dateigruppe                                                                                                                 |
| `share_right`                             | Rechte auf der Sonderdaten-Freigabe je Bereich und Person                                                                                                     |
| `share_move`                              | Verschieben in die Sonderdaten-Freigabe je Bereich: Stand der Schritte, festgehaltenes Skript                                                                 |
| `request`                                 | Rückfragen und Änderungswünsche (Bereich, Art, Text, Status, Antwort)                                                                                         |
| `migration_report`, `migration_task`      | Fehler einzelner Dateien und Stand je Aufgabe aus Migration Manager                                                                                           |
| `stat_snapshot`                           | Tagesstand für den Verlauf in der Statistik (Summen über das ganze Projekt, keine Personen)                                                                   |
| `audit_log`                               | Verlauf                                                                                                                                                       |
| `account`                                 | Personen, die sich angemeldet haben oder einem Bereich zugewiesen sind (Entra-ID, Anmeldename, Name, SID und Anmeldename im lokalen AD, gesperrt)             |
| `session`                                 | Sitzungen (SHA-256 des Tokens aus dem Cookie, Konto, App-Rollen bei der Anmeldung, letzte Aktivität, Ablauf)                                                  |
| `job`                                     | Warteschlange des Workers (Art, Nutzdaten, Status, Versuche)                                                                                                  |
| `split_folder`                            | Sammelordner, deren Unterordner zugeordnet werden                                                                                                             |
| `provisioned_team`, `provisioned_channel` | Von fileshift angelegte oder übernommene Teams und Archive mit ihren Kanälen bzw. Bibliotheken und der Adresse des Dateiordners                               |
| `write_lock`                              | Schreibschutz und Löschen der alten Ordner je Bereich: festgehaltene Skripte, Kennungen, eingetragene Ergebnisse                                              |
| `export_snapshot`                         | Gemerkte Exporte je Bereich (Zeilen, Scan, ganze Liste oder Zusatzliste)                                                                                      |
| `copy_baseline`, `baseline_entry`         | Dateiliste von der ersten Kopie je Bereich (Laufwerk, Pfad, Ordner oder Datei, Inode; jüngster ergänzter Scan); gelöscht, wenn die alten Ordner gelöscht sind |
| `migration_acceptance`                    | Hingenommenes nicht Umgezogenes je Aufgabe: Zahl, Grund, wer und wann                                                                                         |
| `move_confirmation`                       | Von der IT bestätigte Aufgaben der Umzugs-Checkliste (wer, wann)                                                                                              |
| `report_check`                            | Gegenprobe je importiertem Bericht von Migration Manager                                                                                                      |
| `setting`                                 | Einstellungen und Prüfregeln                                                                                                                                  |

---

## 16. Etappen

| Etappe                            | Inhalt                                                                                             | Ergebnis                                       |
| --------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| **1 Grundgerüst**                 | Repo, Docker Compose, Entra-Anmeldung, Rollen, DB-Schema, CI, Unterlage für den Betriebsrat        | läuft leer im Docker-Container                 |
| **2 Scanner und Prüfbericht**     | Scanner, Prüfregeln, Rechte auflösen, Zuordnung zu Entra, Prüfbericht, Export je Abteilung         | erster echter Überblick über die Aufräumarbeit |
| **3 Mapping und Zuständigkeiten** | Vorschläge, Mapping-Editor mit Live-Pfadlänge, Bereiche, Zuständigkeiten, Einladungen              | Zielstruktur steht im Entwurf                  |
| **4 Bereichsansicht**             | Bereichsansicht mit allen 5 Schritten, Rückfragen, IT-Übersicht                                    | Abstimmung mit den Fachbereichen läuft         |
| **5 Teams und Export**            | Teams-Anlage, CSV-Export, Termine und Stand je Bereich                                             | erster Testbereich                             |
| **6 Sonderdaten und Abgleich**    | Sonderfälle, Sonderdaten-Freigabe, Verschiebe-Skript, Berichtsimport, Nacharbeit am Ziel, Abgleich | Bereich vollständig abschließbar               |

---

## 17. Entscheidungen und offene Punkte

### Entschieden (02.12.2026)

| Thema                         | Entscheidung                                                                                                                                                                            |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ansprache                     | durchgehend „du“                                                                                                                                                                        |
| Namenskonvention              | einstellbar (Muster in den Einstellungen)                                                                                                                                               |
| Nutzungsauswertung            | entfällt: keine Auswertung von Zugriffsprotokollen, Vorschläge nur aus Berechtigungen und Entra                                                                                         |
| Speicherplatz                 | reicht nicht für alles → Überwachung, Prognose und Sperre (Abschnitt 11a)                                                                                                               |
| Schreibschutz am Stichtag     | Skript der IT-Verwaltung mit Verweigern-Eintrag je Bereich; Wirkung an einer NAS bestätigt (Abschnitt 11)                                                                               |
| Alte Ordner löschen           | Sechs Monate nach „abgeschlossen“, Skript der IT-Verwaltung; löscht nur Ordner mit dem Eintrag des Schreibschutzes (Abschnitt 11)                                                       |
| Laufwerkszuordnungen          | ein gemeinsames Laufwerk für alle, verteilt über Intune; beim Umzug eines Bereichs ändert sich daran nichts (seine alten Ordner bleiben dort schreibgeschützt, bis sie gelöscht werden) |
| Vertraulichkeitsbezeichnungen | keine; neue Teams erhalten keine Bezeichnung, Teilen wird über die Tenant-Einstellungen gesteuert                                                                                       |
| Zu lange Pfade                | Bereich kürzt selbst und kann neu prüfen lassen (höchstens stündlich); kein Verbleib auf dem Laufwerk allein wegen der Länge                                                            |
| „Nur lesen“ in Teams          | entfällt in Schritt 3: nur Besitzer, Mitglied oder kein Zugriff; frühere Entscheidungen „nur lesen“ sind wieder offen                                                                   |
| Nacharbeit am Ziel            | fileshift entfernt über Graph, nach Bestätigung je Bereich; nie bei Überschneidung mit einem anderen Ziel                                                                               |
| Kanal-Grenzen                 | kein Hindernis: bis zu 1.000 Kanäle pro Team, private Kanäle zählen darin mit (früher 30), bis 5.000 Mitglieder je privatem Kanal                                                       |

### Offen

- **Berechtigung für das Entfernen am Ziel:** `Sites.Selected` mit Schreibrecht je Site wird zuerst an einer Test-Site erprobt; Microsoft nennt für das Löschen nur `Files.ReadWrite.All` und `Sites.ReadWrite.All`. Klappt es nicht, braucht es `Files.ReadWrite.All`.

## Größe: Abfragen bei Millionen von Dateien (ab 0.46.0)

- „Alles unter diesem Ordner“ wird als Bereich über den Pfad geschrieben (`src/lib/server/db/paths.ts`), nicht mit `left(path, n) = …`: Nur so nutzt PostgreSQL die Indizes über `(scan_id, source_id, path COLLATE "C")` auf `finding` und `folder`. Die Ordner eines Bereichs stehen dafür als feste Werte in der Bedingung.
- Übersicht und Checkliste lesen je Bereich nur Zahlen, keine Beispiele, und rechnen mehrere Bereiche gleichzeitig.
- Die Liste im Prüfbericht folgt dem Index `finding_scan_order_idx` (Schwere, Quelle, Pfad); die Kennzahlen merkt sich die Anwendung kurz (siehe unten).
- Nach jedem Scan laufen `VACUUM (ANALYZE)` auf `file`, `folder` und `finding`.
- Der Ordnerbaum zählt offene Blocker je Ordner über den Teilindex `finding_open_blocker_idx`; Vorschläge und Berechtigungen lesen Ordner mit gespeicherten Rechten über `folder_acl_idx`. Zahlen, deren Berechnung alle Funde liest (Kennzahlen, Blocker je Ordner), merkt sich die Anwendung je Prozess für höchstens 30 Sekunden (`src/lib/server/finding-cache.ts`); eine Ausnahme oder eine neue Prüfung leert den Merker.
- Gemessen an einer nachgebauten Datenbank mit 264.000 Ordnern, 700.000 Funden und 30 Bereichen; nicht an echten Daten.
