# Testanleitung: was vor dem ersten echten Umzug zu prüfen ist

Diese Anleitung führt durch alle Prüfungen, die bisher nur gegen Nachbauten liefen (Microsoft 365,
`synoacltool`, kleine Testdaten). Sie gehört zum Stand **Version 0.45.0**. Alle Namen sind Beispiele
(`FIRMA-A`, `nas-a`, `example.com`).

Die Einrichtung selbst steht in [`inbetriebnahme.md`](inbetriebnahme.md); hier steht nur, **was du
tust, was herauskommen muss und was du meldest, wenn es anders kommt**.

## So gehst du vor

- Arbeite die Tests in der Reihenfolge ab. Sie bauen aufeinander auf und folgen dem echten Ablauf
  eines Bereichs.
- Nimm überall den **Testbereich** aus Abschnitt 0, keine echten Daten.
- Hake ab, was passt. Wo etwas anders kommt als unter „Erwartet“: nicht weitermachen, sondern die
  Angaben unter „Melden“ festhalten.
- Namen von Personen, Gruppen, Servern und Ordnern gehören nicht ins Repository. Ersetze sie in
  Ausgaben durch Platzhalter, bevor du sie in ein Issue oder eine Datei schreibst.

| Nr. | Test                                 | Wo                 | Dauer etwa |
| --- | ------------------------------------ | ------------------ | ---------- |
| 0   | Testbereich vorbereiten              | NAS, fileshift     | 30 min     |
| 1   | Scan lässt Systemordner aus          | fileshift          | 10 min     |
| 2   | Team anlegen                         | fileshift, Teams   | 20 min     |
| 3   | Archiv anlegen                       | fileshift          | 15 min     |
| 4   | Speicherwert                         | fileshift          | 5 min      |
| 5   | Eine Zeile in Migration Manager      | Migration Manager  | 45 min     |
| 6   | Berichte und Abgleich                | fileshift          | 15 min     |
| 7   | Schreibschutz der alten Ordner       | NAS, fileshift     | 30 min     |
| 8   | Neue Ablage                          | NAS, fileshift     | 45 min     |
| 9   | Mitglieder freischalten              | fileshift, Teams   | 15 min     |
| 10  | Nacharbeit am Ziel entfernen         | fileshift          | 20 min     |
| 11  | Schreibschutz aufheben und aufräumen | NAS, Microsoft 365 | 20 min     |

## 0. Testbereich vorbereiten

Ziel: ein kleiner Bereich, an dem sich alles ausprobieren lässt, ohne dass jemand betroffen ist.

Auf der NAS, in einer Freigabe, die fileshift scannt:

- [ ] Ordner `fileshift-test` anlegen, darin:
  - `Allgemein` mit drei, vier kleinen Dateien (Word, Excel, PDF)
  - `Vertraulich` mit einer Datei und **eigenen Rechten**: Vererbung unterbrechen, nur eine
    Testgruppe darf lesen und schreiben
  - `Alt, Ablage` (mit Komma im Namen) mit einer Datei
  - `Allgemein/Bleibt` (ein Unterordner von `Allgemein`) mit einer Datei, die nicht nach Teams soll
- [ ] Ein normales Testkonto bereithalten, das in `Vertraulich` schreiben darf (kein Administrator).

In fileshift:

- [ ] **Prüfbericht** › „Scan starten“ und warten, bis er fertig ist.
- [ ] **Bereiche einrichten**: `fileshift-test` aufklappen, `Allgemein`, `Vertraulich` und
      `Alt, Ablage` anhaken. Rechts unter „Wird zu“ bei `Vertraulich` „Privater Kanal“ und bei
      `Alt, Ablage` „Archiv“ wählen. Name des Bereichs: `Test`. „Neuen Bereich anlegen“.
- [ ] `Allgemein` aufklappen, `Bleibt` anhaken, rechts „Neue Ablage außerhalb von Teams“ wählen,
      darunter den Bereich `Test` wählen und „Hinzufügen“.
- [ ] Auf der Seite des Bereichs dich selbst als verantwortlich eintragen, eine Frist setzen.
- [ ] In die Bereichsansicht wechseln und die Schritte 1 bis 4 durchgehen. In Schritt 3 mindestens
      eine weitere Person für das Team und eine für den privaten Kanal eintragen (für Test 9). In
      Schritt 5 freigeben.

**Erwartet:** Die Vorschau zeigt ein Team „Test“ mit den Kanälen „Allgemein“ und „Vertraulich“
(privat), ein Archiv und einen Ordner für die neue Ablage. Der Bereich steht in der Übersicht auf
„Teams anlegen“.

**Melden:** Was die Vorschau stattdessen zeigt; welcher Schritt der Bereichsansicht sich nicht
abschließen lässt und mit welcher Meldung.

## 1. Scan lässt Systemordner aus

- [ ] Nach dem Scan aus Abschnitt 0 unter **Bereiche einrichten** den Ordnerbaum durchsehen.

**Erwartet:** `DfsrPrivate`, `System Volume Information`, `$RECYCLE.BIN`, `#recycle`, `#snapshot`
und `@eaDir` tauchen nirgends auf, auch nicht im Prüfbericht.

**Melden:** Den Namen jedes Systemordners, der noch erscheint.

## 2. Team anlegen

Voraussetzung: die Berechtigungen aus [Inbetriebnahme, Abschnitt 4](inbetriebnahme.md#4-teams-anlegen-ab-version-0170).

- [ ] **Teams** › „Gegen Microsoft 365 prüfen“.
- [ ] Beim Team „Test“ das Häkchen setzen, „Team anlegen“.
- [ ] Nach einigen Minuten „Fortsetzen“, bis das Team auf „angelegt“ steht.
- [ ] In Teams nachsehen.

**Erwartet:**

- Das Team „Test“ gibt es, du bist Besitzer.
- Die Kanäle „Allgemein“ und „Vertraulich“ gibt es; „Vertraulich“ ist privat.
- Niemand außer den Verantwortlichen ist Mitglied.
- In fileshift steht je Kanal die Adresse des Dateiordners (mit `Files.Read.All`), oder die Seite
  bittet dich, sie von Hand einzutragen.
- Ein zweites „Fortsetzen“ legt nichts doppelt an.

**Melden:** Die Fehlermeldung auf der Seite „Teams“ im Wortlaut (ohne Namen); an welcher Stelle der
Stand hängen bleibt; was in Teams fehlt oder doppelt ist.

## 3. Archiv anlegen

Voraussetzung: zusätzlich `Group.Create`.

- [ ] Auf der Seite **Teams** das Archiv des Testbereichs anlegen und fortsetzen, bis es auf
      „angelegt“ steht.
- [ ] Die Site des Archivs im Browser öffnen.

**Erwartet:** eine private Microsoft-365-Gruppe mit Site, **ohne** Team; du bist Besitzer; fileshift
kennt die Adresse der Bibliothek oder bittet darum.

**Melden:** Fehlermeldung im Wortlaut; ob die Gruppe in Teams als Team erscheint (sollte sie nicht).

## 4. Speicherwert

- [ ] **Einstellungen** › „Speicher in SharePoint“: Kontingent eintragen, belegten Wert lesen lassen
      oder von Hand eintragen.
- [ ] Den Wert in der Übersicht mit dem SharePoint Admin Center („Aktive Websites“) vergleichen.

**Erwartet:** Die Werte stimmen ungefähr überein; der Bericht von Microsoft hinkt einige Tage nach.

**Melden:** Beide Werte und das Datum, falls sie stark abweichen.

## 5. Eine Zeile in Migration Manager

Das ist der wichtigste Test: Hier zeigt sich, ob Migration Manager die Liste von fileshift annimmt.

- [ ] Seite des Bereichs › den Tag des Umzugs eintragen.
- [ ] **Liste für Migration Manager**: Namen der Bibliothek prüfen, Datei herunterladen.
- [ ] In Migration Manager die Einstellungen setzen: Berechtigungen der Dateifreigabe **nicht**
      übernehmen; versteckte Dateien und Systemdateien **nicht** kopieren.
- [ ] Die Datei unter „Massen-Upload“ hochladen und **nur die Zeile für `Allgemein`** starten,
      zuerst als Scan, dann als Kopie.
- [ ] Danach die Zeile für `Alt, Ablage` (Komma im Namen) und die für `Vertraulich`.
- [ ] Auf der Seite des Bereichs den Stand auf „Ruhephase“ setzen.

**Erwartet:**

- Migration Manager nimmt die Datei ohne Fehler an.
- Die Dateien liegen im richtigen Kanal bzw. im Archiv, mit derselben Ordnerstruktur.
- Die Zeile mit dem Komma im Ordnernamen funktioniert.
- Zielordner, die es noch nicht gab, wurden angelegt.
- Am Ziel hat niemand zusätzliche Rechte bekommen.
- Systemordner und versteckte Dateien sind nicht mitgekommen.

**Melden:**

- Die Meldung von Migration Manager beim Hochladen, falls eine Zeile abgelehnt wird, und die
  betroffene Zeile der Datei (Namen ersetzt).
- Ob das Komma im Ordnernamen das Problem war.
- Was am Ziel an der falschen Stelle liegt.
- Was mitkopiert wurde, obwohl es nicht sollte.

## 6. Berichte und Abgleich

- [ ] In Migration Manager den Zusammenfassungsbericht und, falls es Fehler gab, den Aufgabenbericht
      herunterladen ([Inbetriebnahme, Abschnitt 8](inbetriebnahme.md#8-berichte-und-abgleich-ab-version-0270)).
- [ ] Auf der Seite des Bereichs unter **Berichte und Abgleich** hochladen.

**Erwartet:** fileshift zeigt je Ordner, ob alles angekommen ist. Gab es Fehler, hat jeder eine
Einordnung und steht nicht als „unklar“ da.

**Melden:** Die Spaltenüberschriften der Berichtsdatei, falls fileshift sie nicht lesen kann; den
Wortlaut jeder Fehlermeldung, die als „unklar“ eingeordnet wird.

## 7. Schreibschutz der alten Ordner

Voraussetzung: In den Einstellungen steht, wem das Schreiben verweigert wird
(`group:FIRMA-A\Domain Users`).

- [ ] Schnappschuss der Freigabe anlegen.
- [ ] Seite des Bereichs › **Schreibschutz der alten Ordner**. Den Schritten folgen: Skript
      erzeugen, herunterladen, auf die NAS kopieren, Prüfsumme vergleichen.
- [ ] `sudo sh <Datei> probe`, Ergebniszeile eintragen.
- [ ] `sudo sh <Datei> lock`, Ergebniszeile eintragen.
- [ ] `sudo sh <Datei> check`, Ergebniszeile eintragen.
- [ ] Mit dem Testkonto in `Vertraulich` eine Datei anlegen, eine vorhandene ändern, eine löschen.
- [ ] Mit dem Testkonto eine Datei in `Allgemein` öffnen.
- [ ] Auf der Seite des Bereichs den Stand auf „Tag des Umzugs“ setzen.

**Erwartet:**

- Der Probelauf nennt jeden Ordner des Bereichs mit „WIRD GESCHÜTZT“ und ändert nichts.
- Nach `lock` und `check` steht die Seite auf „Der Schreibschutz steht“.
- Anlegen, Ändern und Löschen werden abgelehnt, auch in `Vertraulich`. Öffnen geht.
- **Vor** dem geprüften Schreibschutz lässt sich „Tag des Umzugs“ nicht setzen, danach schon.
- Ein zweiter Lauf von `lock` ändert nichts und meldet dieselben Zahlen.

**Melden:**

- Die vollständige Ausgabe des Skripts (Pfade und Namen ersetzt), wenn eine Zeile mit FEHLT,
  FEHLER oder NICHT GESCHÜTZT erscheint.
- Die Ausgabe von `sudo synoacltool -get "<Ordner>"` für einen betroffenen Ordner.
- Was das Testkonto trotz Schutz noch konnte.

## 8. Neue Ablage

Voraussetzung: die Freigabe für die neue Ablage und die Einstellungen aus
[Inbetriebnahme, „Neue Ablage außerhalb von Teams“](inbetriebnahme.md#neue-ablage-außerhalb-von-teams-ab-version-0320),
einschließlich mindestens eines weiteren Eintrags mit „voll“.

- [ ] Seite des Bereichs › **Neue Ablage – Schritt für Schritt**. Die Seite nennt, was noch fehlt.
- [ ] Die zwei Gruppen im AD anlegen und befüllen (die Seite zeigt Namen und einen
      PowerShell-Befehl). Prüfen, dass die NAS sie kennt: in DSM unter Systemsteuerung ›
      Domäne/LDAP die Liste der Domänengruppen aktualisieren und die zwei Gruppen suchen.
- [ ] Schnappschüsse der alten Freigabe und der neuen Ablage anlegen und bestätigen.
- [ ] Skript erzeugen, herunterladen, auf die NAS kopieren, Prüfsumme vergleichen.
- [ ] `sudo sh <Datei> probe`, dann `run`, dann `check`; jeweils die Ergebniszeile eintragen.
- [ ] `sudo synoacltool -get "<neue Ablage>/Test"` und dasselbe für einen verschobenen Unterordner.
- [ ] Mit einem Konto aus der Ändern-Gruppe, einem aus der Lese-Gruppe und einem ohne Gruppe die
      neue Ablage öffnen.

**Erwartet:**

- Der Ordner `Bleibt` liegt unter
  `<neue Ablage>/Test/<Name der Quelle>/fileshift-test/Allgemein/Bleibt` und ist in der alten
  Freigabe weg.
- Am Ordner `Test` steht in der Zeile `Archive:` **kein** `is_inherit`, und es gibt genau diese
  Einträge, alle mit `(level:0)`: die Ändern-Gruppe, die Lese-Gruppe und die weiteren Einträge aus
  den Einstellungen.
- Am verschobenen Unterordner gibt es keinen Eintrag mit `(level:0)`, nur geerbte.
- Ändern-Gruppe: kann schreiben. Lese-Gruppe: kann nur lesen. Ohne Gruppe: sieht den Ordner nicht
  oder kommt nicht hinein.
- Der Kontrolllauf meldet keine Zeile mit RECHT ZU VIEL, ERBT NOCH oder EIGENE RECHTE.
- Ein zweiter Lauf von `run` verschiebt nichts mehr und meldet dieselben Zahlen.

**Melden:**

- Die vollständige Ausgabe des Skripts (Pfade und Namen ersetzt).
- Die beiden Ausgaben von `synoacltool -get`.
- Wie lange `run` gedauert hat und wie viele Dateien verschoben wurden. Das Entfernen der
  mitgebrachten Rechte behandelt jeden Pfad einzeln.
- Ob während des Verschiebens zusätzlicher Speicherplatz belegt wurde (Speicher-Manager vorher und
  nachher).

## 9. Mitglieder freischalten

Voraussetzung: Der Stand steht auf „Tag des Umzugs“ (Test 7); die Berechtigungen
`ChannelMember.ReadWrite.All` und, wegen des Archivs, `GroupMember.ReadWrite.All`.

- [ ] **Teams** › beim Team „Test“ „Mitglieder freischalten“.

**Erwartet:** Die eingetragenen Personen sind Mitglied im Team, im privaten Kanal und im Archiv,
jeweils nur dort, wo sie eingetragen wurden. Ein zweiter Klick ändert nichts.

**Melden:** Fehlermeldung im Wortlaut; wer wo fehlt oder zu viel ist (als „Person A“, „Person B“).

## 10. Nacharbeit am Ziel entfernen

Voraussetzung: `Sites.Selected` und das Recht „Schreiben“ auf der Site des Testteams
([Inbetriebnahme, Abschnitt 6](inbetriebnahme.md#6-nacharbeit-am-ziel-entfernen-ab-version-0240)).

- [ ] Seite des Bereichs › **Liste für Migration Manager** › „Am Ziel nachsehen“.
- [ ] Die gefundenen Einträge bestätigen und „Entfernen“.
- [ ] Im Papierkorb der Site nachsehen.

**Erwartet:** Der Ordner `Bleibt` wurde in Test 5 mit `Allgemein` nach Teams kopiert, obwohl er
in die neue Ablage gehört. fileshift findet ihn am Ziel und entfernt ihn; er liegt danach im
Papierkorb der Site. Es gibt kein „Zugriff abgelehnt“.

**Melden:** Ob „Am Ziel nachsehen“ mit `Sites.Selected` funktioniert, „Entfernen“ aber nicht. Dann
bleibt nur `Files.ReadWrite.All` für die Zeit der Nacharbeit.

## 11. Schreibschutz aufheben und aufräumen

- [ ] `sudo sh <Schreibschutz-Datei> unlock`, Ergebniszeile auf der Seite „Schreibschutz“ eintragen.
- [ ] Mit dem Testkonto in `Vertraulich` wieder eine Datei anlegen.
- [ ] `sudo synoacltool -get "<alter Ordner>"`.

**Erwartet:** Schreiben geht wieder. Der Verweigern-Eintrag ist weg, alle anderen Einträge stehen
wie vor Test 7. Die Seite steht wieder bei Schritt 2.

**Melden:** Die Ausgabe des Skripts und von `synoacltool -get`, falls der Eintrag noch da ist oder
ein anderer fehlt.

Danach aufräumen:

- [ ] Testteam und Archiv in Microsoft 365 löschen (fileshift löscht nichts in Microsoft 365).
- [ ] Bereich `Test` in fileshift löschen (Seite des Bereichs, „Bereich löschen“). „Bereich
      auflösen“ unter „Bereiche einrichten“ geht nicht mehr, weil die Ziele angelegt sind. Bleiben
      danach Zuordnungen ohne Bereich stehen, melde das.
- [ ] `fileshift-test` in der alten Freigabe und `Test` in der neuen Ablage löschen.
- [ ] Die zwei Testgruppen im AD löschen, die Schnappschüsse entfernen, die Skripte von der NAS
      löschen.
- [ ] Berechtigungen, die nur für den Test vergeben wurden, wieder entziehen
      (`GroupMember.ReadWrite.All`, gegebenenfalls `Files.ReadWrite.All`).

## Was diese Anleitung nicht abdeckt

- **Viele Dateien:** Laufzeit von Scan, Verschieben und Kopieren bei einem großen Bereich.
- **Ruhephase:** Änderungen in der Quelle zwischen erster Kopie und Tag des Umzugs. Die
  Bereinigungsliste dafür gibt es noch nicht.
- **Mail:** Einladungen und Erinnerungen verschickt fileshift noch nicht.
