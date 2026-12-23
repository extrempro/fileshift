# Änderungen in fileshift

Der neueste Eintrag steht oben.

<!--
Pflege: Jede in der Anwendung sichtbare Änderung erhöht die Version in package.json
und bekommt hier einen Eintrag. Überschrift genau so:
„## <Version> · <TT.MM.JJJJ> · <kurzer Titel>“. Darunter Stichpunkte in einfacher Sprache.
-->

## 0.72.0 · 23.12.2026 · Vorhandenes Team übernehmen

- Ein Ordner kann jetzt in ein Team ziehen, das es in Microsoft 365 schon gibt. Auf der Seite „Teams“ lässt sich ein Team mit dem Stand „existiert schon“ übernehmen; fileshift legt dabei nichts an und ändert dort nichts.
- Dafür braucht jede Zeile einen Zielordner („Ordner in einem Kanal“). Gibt es den Zielordner im Team schon, wird nicht übernommen.
- In übernommenen Teams bleiben Besitzer und Mitglieder, wie sie sind: fileshift schaltet dort niemanden frei, und wer Mitglied ist, sieht die Daten ab der ersten Kopie.
- Am Ziel entfernt fileshift in übernommenen Teams nur etwas innerhalb der Zielordner.
- Die Übernahme lässt sich zurücknehmen, solange der Umzug der Bereiche nicht begonnen hat.

## 0.71.1 · 19.12.2026 · Sicherheitsupdate für Node.js

- fileshift läuft jetzt mit Node.js 26.15.1. Die Version behebt eine kritische Lücke in Node.js 26 bis 26.15.0 (CVE-2026-143945). Bitte das neue Image einspielen und die Container neu starten.
- Das Image baut auf einem fest benannten Stand von Node.js auf (Version und Prüfsumme), nicht mehr auf dem jeweils neuesten Node.js 26.

## 0.71.0 · 08.12.2026 · Späte Änderungen nur mit Grund

- Hat der Umzug eines Bereichs begonnen (ab der Ruhephase), gehen Änderungen, die seine Freigabe berühren, nur noch mit Häkchen und Grund: Verantwortliche zuweisen, ablösen oder entfernen, Ziel oder Bereich einer Zeile ändern, eine Zeile anlegen oder löschen. Der Grund steht im Verlauf. Eine neue Vertretung geht weiter ohne Grund.
- In „Bereiche einrichten“ sind solche Änderungen für diese Bereiche gesperrt; die Seite verweist auf die Zeile im Mapping.

## 0.70.1 · 08.12.2026 · Korrekturen aus der Sicherheitsprüfung

- Die Listen für Migration Manager lädt nur noch die IT-Verwaltung herunter, und nur über die Seiten von fileshift: Der Download hält fest, was exportiert wurde. Die Leserolle sieht die Seiten weiter.
- „Tag des Umzugs“ gibt es nur mit Schreibschutz, auch auf dem Rückweg von „abgeschlossen“. Wird der Schutz am Tag des Umzugs aufgehoben, geht der Stand auf „Ruhephase“ zurück.
- Ein Bereich lässt sich nicht mehr löschen, sobald etwas angelegt ist, der Umzug begonnen hat oder der Schreibschutz steht; eine Zeile nicht mehr, sobald ihr Ziel angelegt ist.
- Die Nacharbeit entfernt nie selbst, was das heutige Ziel eines anderen Bereichs berührt.
- Kanalname und Zielordner dürfen nicht mit = + - oder @ beginnen.
- „Bestätigung zurücknehmen“ meldet, wenn nichts bestätigt war.

## 0.70.0 · 08.12.2026 · Logik des Umzugs geschärft

- **Reihenfolge am Umzugstag:** Die Nacharbeit am Ziel lässt sich erst bestätigen und entfernen, wenn Scan nach dem Schreibschutz, letzter Lauf und neue Ablage erledigt sind; vorher kopierte der letzte Lauf Entferntes wieder mit. Entfernen geht nicht mehr in der Ruhephase. Mitglieder lassen sich erst nach der Nacharbeit freischalten; die IT-Verwaltung kann das mit Grund übergehen.
- **Kopien an früheren Zielen:** Ändert sich das Ziel einer Zeile nach einem Export oder zieht sie nicht mehr um, nennt die Nacharbeit die Kopie am alten Ziel. Kanalordner, ganze Bibliotheken und alles, was ein heutiges Ziel berührt, entfernt fileshift nie selbst.
- **Dateiliste:** Jeder weitere Export, jede Zusatzliste und ein Knopf ergänzen die Dateiliste von der ersten Kopie aus dem letzten Scan. Liegen zwischen Scan und erstem Bericht mehr als zwei Tage, gibt es einen Hinweis.
- **Hinnehmen:** Nicht umgezogene Dateien einer Aufgabe lassen sich mit Grund hinnehmen; das zählt für den Abschluss, solange kein Bericht mehr Fehlendes meldet. „abgeschlossen“ von Hand nennt offene Aufgaben und geht dann nur mit Grund.
- **Dateien ohne Ziel:** Dateien direkt in der obersten Ebene, in Sammelordnern und über den Zuordnungen stehen in „Bereiche einrichten“ und in der Übersicht. Sind alle Bereiche eines Laufwerks umgezogen, erinnert fileshift daran, auch die oberste Ebene zu sperren.
- Bereiche, die nur Ordner für die neue Ablage haben, bleiben in der Checkliste nicht mehr hängen.
- Die Warnung zu privaten Kanälen folgt der Grenze von 1.000 Kanälen je Team.

## 0.69.2 · 07.12.2026 · Stand des Umzugs richtig beschrieben

- Auf der Seite des Bereichs für die IT beschreibt „Stand des Umzugs“ die Phasen wieder wie die Einführung: In Vorbereitung und Ruhephase nur die Ordner aus Schritt 1 nicht umbenennen oder verschieben; am Tag des Umzugs neuer Scan, letzter Lauf, Nacharbeit am Ziel, dann Mitglieder freischalten.

## 0.69.1 · 07.12.2026 · „Was auf dich wartet“ zeigt Zahlen

- In der Einführung steht unter „Was auf dich wartet“ je Schritt die offene Zahl mit kurzem Text, etwa „6 Ordner prüfen“ oder „5 Personen bestätigen“. Bei genau einem steht die Einzahl („1 Eintrag bereinigen“). Erledigte Schritte haben ein Häkchen. Einträge, die die IT klären muss, zählen nicht mit.

## 0.69.0 · 07.12.2026 · Einführung erklärt Teams und seine Grenzen

- Die Einführung „So läuft der Umzug“ hat zwei neue Teile: „Teams kurz erklärt“ mit einer Grafik (Team als Haus, Kanäle als Zimmer) und den wichtigsten Begriffen, und „Was Teams nicht kann“ mit den Grenzen (400 Zeichen, verbotene Zeichen und Namen, 250 GB je Datei, schwierige Dateitypen, Rechte je Kanal) und dem Schritt, in dem sie den Bereich betreffen.

## 0.68.0 · 07.12.2026 · Am Ziel aufräumen, was seit der ersten Kopie wegfiel

- Beim ersten Herunterladen der Liste für Migration Manager hält fileshift die Dateiliste des Bereichs fest. Dafür darf der letzte Scan höchstens einen Tag alt sein.
- Was der Bereich danach löscht, umbenennt oder verschiebt, steht in der Nacharbeit am Ziel und wird dort wie die übrige Nacharbeit über Graph entfernt, nach Bestätigung und in den Papierkorb.
- In der Checkliste steht die Nacharbeit jetzt am Umzugstag nach dem letzten Lauf und vor dem Freischalten der Mitglieder.
- Verantwortliche lesen in der Einführung und nach der Freigabe: Ihr arbeitet bis zum Umzugstag normal weiter, nur die Ordner aus Schritt 1 bitte nicht umbenennen oder verschieben. Für Bereiche, die schon vorher kopiert wurden, bleibt die alte Bitte.

## 0.67.0 · 07.12.2026 · Einführung zum Durchblättern

- „So läuft der Umzug“ ist jetzt eine Einführung in fünf Teilen zum Blättern: worum es geht, dein Bereich, die fünf Schritte, was danach passiert, Hilfe.
- Sie zeigt echte Angaben des Bereichs: Ordner und wohin sie kommen, die Frist mit verbleibenden Tagen und was in den Schritten noch offen ist.
- Kurze Animationen laufen einmal; wer im System weniger Bewegung eingestellt hat, sieht sie nicht.
- Die Texte zum Ablauf sind genauer: In der Vorbereitung sollen nur die Ordner aus Schritt 1 nicht umbenannt oder verschoben werden. Die Ruhephase heißt für Verantwortliche „Kopieren“, und der Umzugstag sagt, dass das Laufwerk ab morgens schreibgeschützt ist.

## 0.66.0 · 07.12.2026 · Struktur prüfen ruhiger

- „1. Struktur prüfen“ zeigt die Ordner als eine Liste je Team, Archiv und Ablage. Die eigene Vorschau „So sieht es in Teams aus“ entfällt.
- Je Ordner steht die Entscheidung direkt neben dem neuen Ort: „Passt | Ändern“, danach an derselben Stelle der Stand.
- Antworten der IT sind in der Zeile markiert. „Alle … offenen passen“ nimmt sie nicht mehr mit.
- Ein Kopf über der Liste zeigt den Stand und bleibt beim Scrollen sichtbar, mit „Nur offene zeigen“.
- Pfad, Größe, Unterordner und bisherige Wünsche stehen unter „Details“.

## 0.65.1 · 06.12.2026 · Vorbereitet statt erledigt vor der Freigabe

- Vor der Freigabe hakt die Checkliste im Reiter „Umzug“ nichts mehr ab. Was schon steht, etwa angelegte Teams oder der Tag des Umzugs, heißt dort „schon vorbereitet“ und zählt ab der Freigabe.

## 0.65.0 · 06.12.2026 · Eine Leiste für Bereich und Umzug

- Über den Reitern „Bereich“ und „Umzug“ steht jetzt dieselbe Leiste: links, was der Bereich vorbereitet, rechts die fünf Phasen des Umzugs.
- Darunter steht genau ein nächster Schritt. Nach der Freigabe ist das die erste offene Aufgabe der Checkliste, mit Knopf an die richtige Stelle.
- Ein Klick auf eine Phase springt zu ihr in der Checkliste.
- Die Statuswörter in Übersicht und Statistik heißen wie die Phasen: „Bereitstellen“, „Kopieren“, „Umzugstag“.

## 0.64.1 · 06.12.2026 · Checkliste erst ab der Freigabe

- Vor der Freigabe ist in der Umzugs-Checkliste keine Phase dran, und nichts wird als „nicht nötig“ abgehakt (keine Teams, nichts für die neue Ablage, keine Nacharbeit); bis dahin kann sich die Zuordnung noch ändern. Ein Hinweis oben sagt das.

## 0.64.0 · 06.12.2026 · Gegenprobe gegen falsche Listen

- Beim Hochladen der Zusammenfassung aus Migration Manager prüft fileshift, ob dort genau die Liste des Bereichs angekommen ist: fehlende, fremde und doppelte Aufgaben sowie Aufgaben mit anderem Ziel. Das Ergebnis steht unter „Berichte“.
- In der Checkliste sind „Erste Kopie“ und „Letzter Lauf“ erst erledigt, wenn die Gegenprobe passt.
- Dateinamen mit Bereich, Datum und laufender Nummer; die Zusatzliste trägt „zusatz“ im Namen.
- Die ganze Liste eines schon exportierten Bereichs gibt es ein zweites Mal nur mit Häkchen.

## 0.63.0 · 06.12.2026 · Umzugs-Checkliste je Bereich

- Neuer Reiter „Umzug“ auf der Seite jedes Bereichs: alles, was die IT nach der Freigabe tut, als Checkliste in fünf Phasen (Bereitstellen, Kopieren, Umzugstag, Abschließen, Aufräumen).
- Was fileshift kennt, hakt es selbst ab. Läufe in Migration Manager und die Nacharbeit bestätigst du mit einem Klick; fileshift zeigt, wer wann bestätigt hat.
- Den Stand des Umzugs schaltest du mit einer Aufgabe der Checkliste weiter. Das Auswahlfeld im Reiter „Bereich“ ist zugeklappt und nur noch für Korrekturen.
- Schreibschutz, neue Ablage, Löschen, Export und Berichte führen zurück in die Checkliste; der nächste Schritt auf der Bereichsseite führt nach der Freigabe dorthin.

## 0.62.0 · 06.12.2026 · Vergleich mit dem Export und Zusatzliste

- Beim Herunterladen der Liste für Migration Manager merkt sich fileshift, welche Zeilen darin standen.
- Die Exportseite des Bereichs zeigt „Seit dem letzten Export“: neue Zeilen, Zeilen mit anderem Ziel, weggefallene Zeilen und neue Ordner ohne Zuordnung aus dem letzten Scan.
- Zusatzliste nur mit den neuen und geänderten Zeilen, damit in Migration Manager keine doppelten Aufgaben entstehen.
- Hinweis, wenn der letzte Scan älter ist als der Schreibschutz; die Bereichsseite nennt am Tag des Umzugs die Reihenfolge: Schreibschutz, neu scannen, vergleichen, letzter Lauf.

## 0.61.0 · 06.12.2026 · Schreibschutz: Ordner anderer Bereiche

- Liegt unter einem Ordner des Bereichs ein Ordner eines anderen Bereichs, würde der Schreibschutz ihn mitsperren. Schritt 1 nennt solche Ordner, wenn ihr Bereich noch nicht umzieht.
- Das Skript gibt es dann nur mit Häkchen und Grund; beides steht im Verlauf.

## 0.60.0 · 06.12.2026 · Alte Ordner nach sechs Monaten löschen

- Nach „abgeschlossen“ bleiben die alten Ordner sechs Monate schreibgeschützt stehen. fileshift merkt sich, seit wann ein Bereich abgeschlossen ist, und sagt auf der Bereichsseite, bis wann.
- Danach erinnert fileshift auf der Bereichsseite und in der Übersicht ans Löschen.
- Neue Seite „Alte Ordner löschen – Schritt für Schritt“: Vorab prüfen, Schnappschuss und Skript, Probelauf, Löschen, Prüfen. Das Skript löscht nur Ordner, an denen noch der Schreibschutz von fileshift steht; Ordner anderer Bereiche darunter erst, wenn auch deren Frist um ist.
- „Schreibschutz aufheben“ ist zugeklappt und heißt „Nur bei Abbruch des Umzugs“; ab „abgeschlossen“ ist es weg. Wer den Stand vom Tag des Umzugs zurücksetzt, wird an den Schreibschutz erinnert.
- Schritt 5 des Schreibschutzes verlangt keinen zusätzlichen Test mit einem normalen Konto mehr.
- Nach dem Löschen lässt sich der Stand nicht mehr zurücksetzen.

## 0.59.0 · 05.12.2026 · Stand des Umzugs in fester Reihenfolge

- Die Stände folgen jetzt aufeinander: „Ruhephase“ erst, wenn der Bereich freigegeben ist und seine Teams, Kanäle und Archive angelegt sind; „Tag des Umzugs“ erst mit geprüftem Schreibschutz; „abgeschlossen“ erst nach dem Tag des Umzugs. Zurück geht immer.
- Fehlt etwas, zeigt fileshift, was fehlt. Die IT-Verwaltung kann den Stand dann mit Häkchen und Grund trotzdem setzen, zum Beispiel wenn ein Bereich außerhalb von fileshift umgezogen ist. Das steht mit dem Grund im Verlauf.
- Der Schreibschutz vor dem „Tag des Umzugs“ lässt sich nicht überspringen.

## 0.58.2 · 05.12.2026 · Kürzere Sitzung für die IT

- Wer eine IT-Rolle hat, meldet sich spätestens nach 12 Stunden neu an (bisher nach 7 Tagen). So wirkt es spätestens am nächsten Arbeitstag, wenn eine IT-Rolle in Entra entzogen wird.
- Für Verantwortliche und Vertretungen ändert sich nichts: Ihre Sitzung gilt weiter bis zu 7 Tage und endet nach 8 Stunden ohne Aktivität.

## 0.58.1 · 05.12.2026 · Sicherheitsprüfung

- Sicherheitsprüfung nach OWASP ASVS 5.0 Level 2 mit unabhängigem Prüfer; alle Funde und ihr Stand stehen in `docs/sicherheit.md`.
- Behoben: Die Zugriffsprüfung für die IT-Ansichten und die Bereiche ließ sich mit einer verschleierten Adresse umgehen (Lesen ohne Anmeldung). Sie richtet sich jetzt nach der Seite, die tatsächlich geöffnet wird; verschleierte Adressen werden abgelehnt.
- Ändernde Anfragen werden nur noch von der eigenen Adresse und nur als Formular angenommen, auch beim Abmelden.
- Abgelehnte Zugriffe stehen im Verlauf (wer, wann, welche Adresse; ohne Suchbegriffe und Eingaben).
- Kaputte Eingaben führen nicht mehr zu einem Serverfehler, sondern zu einer klaren Ablehnung.
- Neue Grenzen: höchstens 20 Rückfragen je Person und Stunde; die Grenze der Personensuche gilt auch für die Formulare.
- Die PowerShell-Zeilen für die AD-Gruppen behandeln auch typografische Anführungszeichen sicher.
- Der Name der Bibliothek für den Export darf nicht mit =, +, - oder @ beginnen.
- Zusätzliche Kopfzeilen für den Browser (HSTS über HTTPS, `Cross-Origin-Resource-Policy`).

## 0.58.0 · 05.12.2026 · „Lange Namen am PC“ mit Zahl und Ordnern zum Kürzen

- Die Karte „Lange Namen, die später am PC stören können“ nennt jetzt die Grenze (ab 255 Zeichen wird es eng), wie viel davon der Ordner auf dem PC braucht und wie viele Zeichen für eure Ordner und den Dateinamen bleiben.
- An jedem Eintrag steht, wie viele Zeichen er braucht und wie viele ihm zustehen.
- Wie bei den zu langen Pfaden zeigt die Karte die Ordner, deren Kürzen am meisten bringt, mit der Zahl der Zeichen und einem Namensvorschlag zum Kopieren.
- Die Karte bleibt ein Hinweis: Beheben ist freiwillig.

## 0.57.0 · 05.12.2026 · Mehrere Bereiche: Leiste und Übersicht mit Stand

- Wer für mehrere Bereiche zuständig ist, sieht auf jeder Seite der Bereichsansicht die Leiste „Deine Bereiche“: je Bereich ein Reiter mit dem Stand („2 von 5 Schritten“, „freigegeben“) und einer nahen oder überschrittenen Frist. Der aktuelle Bereich ist hervorgehoben; ein Klick wechselt.
- Die Übersicht „Deine Bereiche“ zeigt je Bereich eine Karte mit Fortschritt, nächstem Schritt und Frist. Der Bereich mit der nächsten Frist steht vorn, freigegebene am Ende.
- Ist ein Bereich freigegeben, weist ein Hinweis auf den nächsten offenen Bereich.
- Wer nur einen Bereich hat, sieht davon nichts.

## 0.56.0 · 05.12.2026 · Sonderfälle ohne „Wird nicht mehr gebraucht“

- In Schritt 4 der Bereichsansicht steht „Wird nicht mehr gebraucht“ nicht mehr zur Wahl. Es bleiben „Zieht mit um“, „Zieht mit um, danach ist etwas zu tun“ und die Ablage außerhalb von Teams.
- Gruppen, die schon so entschieden waren, sind mit dem Update wieder offen: Der Bereich wählt dort neu.
- Für Dateien über 250 GB bleibt nur die Ablage außerhalb von Teams.

## 0.55.0 · 05.12.2026 · Schritt 2 nennt die erlaubte Zeichenzahl

- Die Karte „Ordner und Namen zu lang“ sagt jetzt, wie viele Zeichen erlaubt sind (400), wie viele davon der neue Ort in Teams selbst braucht und wie viele für eure Ordner und den Dateinamen bleiben.
- An jedem Eintrag steht, wie viele Zeichen er braucht und wie viele ihm zustehen, zum Beispiel „323 von 315 Zeichen“.

## 0.54.0 · 05.12.2026 · Ordner und Dateien auch in der IT-Ansicht mit Symbol

- Prüfbericht, Berechtigungen, Mapping, „Bereiche einrichten“ (Treffer der Suche und Einzelheiten), Export, Berichte je Bereich und Statistik zeigen Ordner und Dateien jetzt wie die Bereichsansicht: Symbol, Name und darunter der Weg dorthin.
- Der Prüfbericht zeigt je Fund, ob es ein Ordner oder eine Datei ist, und markiert unerlaubte Zeichen und Leerzeichen am Rand im Namen.
- Unverändert bleiben Ziele in SharePoint, die Netzwerkpfade der Quellen und Pfade aus den Berichten von Migration Manager.

## 0.53.0 · 05.12.2026 · Ordner und Dateien auch in Schritt 1 und 4 mit Symbol

- Schritt 1 zeigt den bisherigen Ordner mit Ordnersymbol, darunter das Laufwerk und den Weg dorthin, und bietet „Pfad kopieren“ an, wenn die IT den Pfad für Nutzer eingetragen hat. Auch die Unterordner tragen das Symbol.
- Schritt 4 zeigt die Beispiele je Gruppe als Liste: je Datei ein Symbol, der Name und darunter der Ordner, statt eines langen Textes.

## 0.52.1 · 05.12.2026 · Leerzeichen nur markiert, wo sie den Umzug verhindern

- Schritt 2 markiert Leerzeichen nur noch am Anfang und Ende eines Namens, denn nur dort lehnt Teams sie ab. Doppelte Leerzeichen im Namen sind nicht mehr markiert.
- Neu als Empfehlung ohne Pflicht: in Namen möglichst wenige Leerzeichen verwenden oder sie weglassen.

## 0.52.0 · 05.12.2026 · Dateien bereinigen: Ordner und Dateien auf einen Blick

- Schritt 2 der Bereichsansicht zeigt die Einträge nicht mehr als Tabelle mit langen Pfaden, sondern je Ordner: Ordner und Dateien haben ein Symbol und tragen das Wort „Ordner“ oder „Datei“.
- Die Stelle, die stört, ist markiert: unerlaubte Zeichen rot, Leerzeichen am Anfang oder Ende und doppelte Leerzeichen als sichtbares Zeichen, der zu kürzende Ordner gelb. Namen brechen nicht mehr mitten im Wort um.
- Bei vielen Einträgen stehen zuerst die Ordner mit den meisten Einträgen; die Dateien eines Ordners klappen auf, weitere lädst du mit „weitere zeigen“.
- Namensvorschläge stehen eigens am Eintrag und lassen sich mit „Namen kopieren“ übernehmen.
- Neu: „Pfad kopieren“ legt den Ordner so in die Zwischenablage, wie du ihn im Explorer siehst. Dafür trägt die IT unter „Quellen“ je Laufwerk den „Pfad für Nutzer“ ein, zum Beispiel `S:\`. Ohne Eintrag gibt es den Knopf nicht.

## 0.51.1 · 05.12.2026 · Scan rechnet kein Alter der Daten mehr aus

- Der Scan ermittelt nicht mehr, welcher Anteil der Dateien eines Ordners seit zwei, drei oder fünf Jahren unverändert ist. Die Angaben dazu sind aus der Datenbank entfernt.
- Das Datum der letzten Änderung je Ordner bleibt.

## 0.51.0 · 05.12.2026 · „Alter Ordner“ in der Bereichsansicht entfällt

- Schritt 4 der Bereichsansicht fragt nicht mehr nach Ordnern, in denen lange nichts geändert wurde. Es bleiben die Gruppen nach Art der Dateien.
- Entscheidungen, die Bereiche zu „Alter Ordner“ schon getroffen hatten, entfallen mit dem Update. Diese Ordner ziehen wie alle anderen um; Export und neue Ablage richten sich nicht mehr danach.
- Soll ein ganzer Ordner nicht nach Teams, ordnet die IT ihn unter „Bereiche einrichten“ der neuen Ablage zu.

## 0.50.0 · 05.12.2026 · Kein Vorschlag mehr nach dem Alter der Daten

- Die Marke „alt“ im Ordnerbaum entfällt.
- fileshift schlägt kein Archiv mehr vor, weil Dateien lange unverändert sind. Fertige Vorschläge sind jetzt immer ein Team; ein Archiv entsteht nur, wenn du es unter „Wird zu“ selbst wählst.
- Bestehende Zuordnungen bleiben, wie sie sind.

## 0.49.0 · 05.12.2026 · Statistik über das ganze Projekt

- Neue Seite „Statistik“ im Menü der IT: Datenmenge nach Stand (umgezogen, im Umzug, in Vorbereitung, ohne Bereich), Bereiche je Station, was in Teams entsteht, Hindernisse, die größten Bereiche und Ordner ohne Bereich und die Zahlen je Laufwerk.
- Verlauf: fileshift hält ab jetzt jeden Tag einen Stand fest und zeigt, wie zugeordnete und umgezogene Datenmenge und offene Hindernisse sich entwickeln. Rückwirkend gibt es keinen Verlauf.
- Ausgewertet werden Ordner, Bereiche und Hindernisse, keine einzelnen Personen.

## 0.48.0 · 05.12.2026 · Bereiche einrichten übersichtlicher

- Der Ordnerbaum zeigt je Ordner nur noch eine Zeile: Haken, Name, Größe und ob er schon zu einem Bereich gehört.
- Alles Weitere steht rechts in einem Feld, das sich danach richtet, was du gerade tust: Ordner anhaken zeigt die Auswahl mit „Wird zu“ und den Knöpfen zum Anlegen; ein Klick auf einen Namen zeigt Größe, Rechte, Hindernisse und Vorschlag; ein geöffneter Bereich zeigt die Vorschau.
- Die Leiste am unteren Rand und der Abschnitt „Etwas falsch zugeordnet?“ entfallen. Rolle ändern, „Zuordnung aufheben“ und „Bereich auflösen“ stehen jetzt rechts.
- Neu über dem Baum: Filter „Ohne Bereich“, „Mit Vorschlag“ und „Mit Hindernissen“ mit Zähler und eine Suche nach Ordnernamen.

## 0.47.1 · 05.12.2026 · Darstellung in der Bereichsansicht wieder mit Wörtern

- In der Bereichsansicht steht die Wahl der Darstellung wieder als „Automatisch“, „Hell“, „Dunkel“. Mit 0.47.0 waren dort versehentlich nur noch Symbole zu sehen.

## 0.47.0 · 05.12.2026 · Menü unten kompakter

- Der untere Bereich im Menü der IT-Ansicht ist etwa halb so hoch: Name, darunter Rolle und Version, darunter eine Zeile mit Knöpfen für Darstellung, Abmelden und Einklappen.
- Der Knopf zum Einklappen sitzt jetzt dort statt oben neben dem Logo.
- Im eingeklappten Menü bleiben Darstellung, Abmelden und Ausklappen erreichbar. Die Darstellung ist dort ein Knopf, der bei jedem Klick weiterschaltet: Automatisch, Hell, Dunkel.

## 0.46.1 · 05.12.2026 · „Bereiche einrichten“ schneller

- Der Ordnerbaum zählt die offenen Blocker je Ordner jetzt über einen eigenen kleinen Index und merkt sich die Zahlen für 30 Sekunden. Nach „Speichern“, „Hinzufügen“ oder „Zuordnung aufheben“ lädt die Seite dadurch deutlich schneller neu.
- Die Vorschläge lesen nur noch Ordner mit gespeicherten Rechten statt aller Ordner.
- Eine Ausnahme im Prüfbericht oder eine neue Prüfung eines Bereichs wirkt sofort; ändert der Worker im Hintergrund etwas, zeigen Baum und Kennzahlen es nach spätestens 30 Sekunden.
- Beim ersten Start legt diese Version zwei weitere Indizes an.

## 0.46.0 · 05.12.2026 · Schneller bei vielen Dateien, Ladeanzeige

- Übersicht, Seite des Bereichs und Bereichsansicht laden bei großen Laufwerken deutlich schneller. Bisher las die Datenbank für jeden Bereich mehrmals alle Funde; jetzt nutzt sie einen Index über die Pfade.
- Der Zähler im Menü („Bereiche einrichten“) bremst nicht mehr jede Seite.
- Prüfbericht: Die Liste liest nur noch die Seite, die gezeigt wird. Innerhalb einer Schwere ist sie nach Quelle und Pfad sortiert, Großbuchstaben vor Kleinbuchstaben.
- Am oberen Rand läuft ein Balken, solange eine Seite lädt.
- Nach jedem Scan räumt fileshift die Datenbank auf (VACUUM, ANALYZE), damit sie mit aktuellen Zahlen plant.
- Beim ersten Start legt diese Version vier Indizes an. Bei Millionen von Zeilen dauert der Start einmalig ein bis einige Minuten.

## 0.45.0 · 04.12.2026 · Schreibschutz der alten Ordner – Schritt für Schritt

- Neue Seite je Bereich „Schreibschutz – Schritt für Schritt“: fileshift schreibt ein Skript, das du per SSH auf der NAS ausführst. Es setzt an den alten Ordnern des Bereichs einen Eintrag „Schreiben verweigern“; Lesen bleibt möglich, die vorhandenen Rechte bleiben unangetastet.
- Schritte: vorab prüfen, Skript auf die NAS bringen, Probelauf, Schreibschutz setzen, prüfen. Mit demselben Skript hebst du den Schutz wieder auf.
- Der Stand „Tag des Umzugs“ lässt sich erst setzen, wenn der Schreibschutz gesetzt und geprüft ist. Die Seite des Bereichs nennt ihn als ersten Schritt am Tag des Umzugs.
- Neue Einstellung „Wem am Tag des Umzugs das Schreiben verweigert wird“ (bei „Neue Ablage auf der NAS“).
- Noch nicht an einer echten NAS geprüft: ob der Schutz auch in Unterordnern mit eigenen Schreibrechten greift. Die Anleitung zur Inbetriebnahme beschreibt den Test dafür.

## 0.44.0 · 04.12.2026 · Neue Ablage: Bereichsordner erbt nichts, mitgebrachte Rechte werden entfernt

- Der Ordner eines Bereichs in der neuen Ablage erbt nichts mehr vom Hauptordner der Freigabe. Zugriff haben nur die zwei Gruppen des Bereichs und die „weiteren Einträge“ aus den Einstellungen.
- Neue Einstellung „Weitere Einträge an jedem Bereichsordner“, zum Beispiel die Administratoren mit „voll“ oder ein Konto für die Sicherung mit „lesen“. Mindestens ein Eintrag mit „voll“ ist nötig; bis er eingetragen ist, meldet die Schritt-für-Schritt-Seite ihn als fehlend.
- Verschobene Ordner und Dateien verlieren die Rechte, die sie aus der alten Freigabe mitbringen, und erben nur noch vom Ordner des Bereichs.
- Der Kontrolllauf meldet jetzt auch: Einträge am Bereichsordner, die dort nicht hingehören (RECHT ZU VIEL), eine eingeschaltete Vererbung (ERBT NOCH) und eigene Rechte an verschobenen Ordnern (EIGENE RECHTE).
- Skripte, die vor dieser Version erzeugt wurden, gelten nicht mehr; die Seite verlangt ein neues.

## 0.43.0 · 04.12.2026 · Bereiche einrichten ohne Scrollleiste in der Scrollleiste

- Die rechte Spalte scrollt nicht mehr selbst. Sie zeigt nur noch die Vorschau „So sieht es in Teams aus“ und den Knopf „Weiter“.
- Was aus einem Ordner wird, änderst du direkt am Ordner im Baum: Öffnest du einen Bereich, klappt der Baum zu seinen Ordnern auf, und an jedem steht „Wird zu“ mit den Namen von Team und Kanal.
- Hat ein Team mehr als sieben Kanäle, zeigt die Vorschau die ersten sechs; der Rest klappt auf.
- „Etwas falsch zugeordnet?“ mit „Bereich auflösen“ steht jetzt unter dem Baum.
- Stellst du einen Ordner auf „Kanal“ um, ist als Team das Team des Bereichs vorgeschlagen und als Kanalname ein Name ohne unzulässige Zeichen.

## 0.42.0 · 03.12.2026 · Kein Springen mehr nach Knöpfen, Menü einklappbar

- Überall in der Anwendung, in der IT-Ansicht und in der Bereichsansicht: Nach einem Klick auf einen Knopf lädt die Seite nicht mehr neu und springt nicht nach oben. Eingaben und aufgeklappte Stellen bleiben, wie sie sind.
- Die Rückmeldung („gespeichert“ oder der Grund für einen Fehler) wird unten rechts eingeblendet und verschwindet nach einigen Sekunden von selbst.
- Der geklickte Knopf ist gesperrt, solange gespeichert wird.
- Felder zum Hinzufügen (Person zuweisen, neue Quelle, Rückfrage) sind nach dem Speichern wieder leer.
- Das Menü der IT-Ansicht lässt sich oben mit „«“ einklappen. Es zeigt dann nur noch die Symbole, und der Inhalt bekommt mehr Platz. Die Wahl bleibt beim nächsten Besuch erhalten. Konto, Darstellung und Abmelden erreichst du im ausgeklappten Menü.

## 0.41.1 · 03.12.2026 · Bereiche einrichten springt nicht mehr zurück

- Nach „Speichern“, „Zuordnung aufheben“, „Hinzufügen“ und den anderen Knöpfen bleibt die Seite, wo sie ist: Der Bereich rechts bleibt geöffnet, der Baum bleibt aufgeklappt, die Seite springt nicht nach oben.
- Die Rückmeldung („Die Rolle ist gespeichert.“) steht jetzt in der rechten Spalte, die beim Scrollen sichtbar bleibt.

## 0.41.0 · 03.12.2026 · Rolle beim Anhaken wählen, Zuordnung aufheben, Version im Menü

- Bereiche einrichten: An jedem angehakten Ordner wählst du unter „Wird zu“ gleich, was er wird: eigenes Team, Kanal, privater Kanal, Archiv oder neue Ablage. Ohne Angabe gilt der Vorschlag.
- Ein Unterordner mit eigener Angabe bleibt erhalten, auch wenn der Ordner darüber angehakt ist. So entsteht in einem Schritt zum Beispiel ein Team mit einem privaten Kanal.
- Der Satz in der Leiste nennt jetzt alles, was entsteht: Team, Kanäle, Archive, neue Ablage.
- Zurücknehmen: „Zuordnung aufheben“ steht an jedem zugeordneten Ordner, links im Baum und rechts beim Bereich. Der Ordner steht danach wieder ohne Bereich da.
- „Bereich auflösen“ rechts beim Bereich nimmt alles auf einmal zurück. Beides geht nur, solange in Microsoft 365 noch nichts angelegt ist.
- Unten im Menü der IT-Ansicht steht jetzt die Version von fileshift.

## 0.40.0 · 03.12.2026 · Bereiche einrichten: Leiste bleibt sichtbar, Team oder Kanäle wählbar

- Die Leiste mit den Knöpfen bleibt am unteren Rand stehen, auch wenn der Ordnerbaum lang ist. Solange nichts angehakt ist, ist sie nur eine Zeile hoch.
- Vor dem Anlegen wählst du, was aus den angehakten Ordnern wird: „Ein Team für den Bereich“ (ein einzelner Ordner wird das Team, mehrere werden Kanäle darin) oder „Je Ordner ein eigenes Team“.
- Die Leiste sagt in einem Satz, was entsteht, zum Beispiel: Es entsteht ein Team „Einkauf“ mit 3 Kanälen.
- Das Team heißt jetzt immer wie der Bereich, auch wenn du nur einen Ordner anhakst. Bisher hieß es dann wie der Ordner.

## 0.39.1 · 03.12.2026 · Systemordner von Windows ausgeschlossen

- Der Scan lässt jetzt auch `DfsrPrivate` (DFS-Replikation), `System Volume Information`, `$RECYCLE.BIN` und `#snapshot` aus. Sie tauchen nach dem nächsten Scan nicht mehr im Ordnerbaum und im Prüfbericht auf.

## 0.39.0 · 03.12.2026 · Hinweisbox auf den IT-Seiten, zwei alte Seiten entfernt

- Quellen, Prüfbericht, Berechtigungen, Bereiche einrichten, Rückfragen, Teams und Export zeigen oben eine Hinweisbox: was du hier tust, wann es fertig ist und wohin es danach geht. Dasselbe bei Export und Berichten eines Bereichs.
- Die Seite „Vorschläge“ ist entfernt. Vorschläge und Sammelordner findest du im Ordnerbaum unter „Bereiche einrichten“.
- Die Liste „Zuständigkeiten“ ist entfernt, auch die Sicht „nach Person“. Die Übersicht ist jetzt die Liste der Bereiche; ein Klick führt zur Seite des Bereichs.
- „Als Nächstes“ auf der Übersicht führt direkt zur gefilterten Liste der Bereiche.

## 0.38.0 · 03.12.2026 · Stationen je Bereich und Arbeitsliste

- Jeder Bereich hat jetzt acht Stationen: Ordner zugeordnet, Verantwortliche eingetragen, Bereich stimmt ab, Freigegeben, Teams angelegt, Erste Kopie, Umgezogen, Abgeschlossen. Die Seite des Bereichs zeigt sie oben als Leiste.
- Unter der Leiste steht genau ein Hinweis: was als Nächstes zu tun ist, wer dran ist (du oder der Bereich) und ein Knopf, der an die richtige Stelle führt.
- Der Status eines Bereichs ist überall dasselbe Wort, zum Beispiel „in Abstimmung“, „Teams anlegen“ oder „Ruhephase“. Die Übersicht erklärt die Wörter unter der Tabelle.
- Die Übersicht ist eine Arbeitsliste: je Bereich Status, nächster Schritt, Frist und Tag des Umzugs. Filter: „Liegt bei mir“, „Wartet auf den Bereich“, „Überfällig“.
- Wartet eine Rückfrage des Bereichs auf Antwort, liegt der Bereich bei der IT.

## 0.37.0 · 03.12.2026 · Neue Anmeldeseite

- Die Anmeldeseite sagt jetzt, worum es geht: links kurz der Umzug in drei Schritten, rechts die Anmeldung mit dem Microsoft-Konto.
- „Abgemeldet“ und „Kein Zugriff“ sehen genauso aus. „Abgemeldet“ weist darauf hin, dass du bei Microsoft 365 weiter angemeldet bist; „Kein Zugriff“ hat jetzt eine Schaltfläche zum Abmelden.

## 0.36.0 · 03.12.2026 · Bereiche im Ordnerbaum einrichten

- Neue Seite „Bereiche einrichten“ (ersetzt im Menü „Vorschläge“, „Mapping“ und „Zuständigkeiten“): links der Ordnerbaum aus dem letzten Scan mit Größe, Rechten, Alter, Hindernissen und Zuordnung; rechts der Bereich.
- Ordner anhaken und daraus einen Bereich machen oder sie zu einem Bereich hinzufügen. fileshift schlägt je Ordner vor, was daraus wird, und sagt warum.
- Je Ordner wählst du die Rolle: eigenes Team, Kanal, privater Kanal, Ordner im Kanal, Archiv oder neue Ablage. Die Vorschau „So sieht es in Teams aus“ zeigt das Ergebnis sofort.
- Fertige Vorschläge lassen sich direkt am Ordner übernehmen; Sammelordner legst du im Baum fest.
- Für die Verantwortlichen: Schritt 1 zeigt dieselbe Vorschau, und an jedem Ordner lassen sich die Unterordner aufklappen.
- Die Mapping-Liste und die Seite je Bereich gibt es weiter; sie sind von der neuen Seite aus erreichbar.

## 0.35.0 · 03.12.2026 · Jeder Bereich zieht für sich um, mit Frist

- Wellen gibt es nicht mehr. Jeder Bereich hat seinen eigenen Tag des Umzugs und seinen eigenen Stand (Vorbereitung, Ruhephase, Tag des Umzugs, abgeschlossen). Termine bestehender Wellen sind auf ihre Bereiche übergegangen.
- Neu: Frist je Bereich. Du trägst ein, bis wann die Verantwortlichen freigegeben haben sollen. Verlängern geht mit einem kurzen Grund; der Bereich liest dann „verlängert bis …“. Die Übersicht zeigt, was bald abläuft oder überfällig ist.
- Die Seite des Bereichs (unter „Zuständigkeiten“) bündelt jetzt Frist, Tag des Umzugs, Stand, die Liste für Migration Manager, Berichte und Abgleich und „Neue Ablage – Schritt für Schritt“.
- Neu im Menü: „Export“ mit einer gemeinsamen Datei für Migration Manager, wenn mehrere Bereiche am selben Tag umziehen.
- Ein Team oder Archiv gehört immer genau einem Bereich. Eine Zuordnung, die einen zweiten Bereich in dasselbe Team brächte, wird abgelehnt. Was sich heute noch mehrere Bereiche teilen, zeigt die Übersicht.
- Der Menüpunkt „Wellen“ entfällt. Ein vorbereitetes, noch nicht ausgeführtes Skript für die neue Ablage aus einer Welle mit mehreren Bereichen wird je Bereich neu erzeugt.

## 0.34.0 · 03.12.2026 · Ganze Ordner in die neue Ablage

- Das Ziel „Bleibt auf der NAS“ im Mapping heißt jetzt „Neue Ablage außerhalb von Teams“: Der Ordner zieht nicht nach Teams, sondern kommt als Ganzes in die neue Ablage seines Bereichs. Auf dem alten Laufwerk bleibt nichts zurück.
- Das Verschiebe-Skript nimmt diese Ordner mit. Der Bereich legt in Schritt 4 fest, wer sie öffnen darf.
- Der Bereich liest in Schritt 1 jetzt, wohin der Ordner kommt.

## 0.33.0 · 03.12.2026 · Neue Ablage: Rechte über zwei Gruppen je Bereich

- Die Rechte in der neuen Ablage hängen jetzt an zwei Gruppen je Bereich im AD (ändern, lesen) statt an einzelnen Konten. Wechsel erledigst du künftig über die Mitgliedschaft.
- Die Schritt-für-Schritt-Seite nennt je Bereich die Gruppennamen und die Mitglieder, auch als PowerShell-Befehle zum Kopieren. In Schritt 2 bestätigst du, dass die Gruppen angelegt sind.
- Einstellungen: Muster für die Gruppennamen.
- Das Skript verschiebt nichts, wenn es Ordner oder Rechte nicht anlegen konnte, zum Beispiel weil die NAS eine Gruppe nicht kennt.

## 0.32.0 · 03.12.2026 · Neue Ablage – Schritt für Schritt

- Neue Seite je Welle: „Neue Ablage – Schritt für Schritt“. Sie führt durch das Verschieben der Dateien, die nicht nach Teams umziehen: vorab prüfen, Snapshot, Skript, Probelauf, verschieben, Ergebnis prüfen, Abschluss. Offen ist immer nur der nächste Schritt.
- fileshift schreibt dafür ein Skript, das du per SSH auf der NAS ausführst. Es verschiebt, setzt die Rechte aus Schritt 4 und legt eine Liesmich-Datei ab. Ein Probelauf zeigt vorher alles, ohne etwas zu ändern.
- Jeder Lauf endet mit einer Ergebniszeile. Du trägst sie ein; nur wenn sie zur Erwartung passt, geht es weiter.
- Einstellungen: neuer Abschnitt „Neue Ablage auf der NAS“ (Volume, Name der Freigabe, Schreibweise der Konten, Domäne).
- fileshift braucht keinen Schreibzugriff mehr auf die NAS; das frühere Dienstkonto für die neue Ablage entfällt.

## 0.31.0 · 03.12.2026 · Schritt 4: neue Ablage außerhalb von Teams statt „Bleibt auf dem Laufwerk“

- „Bleibt auf dem Laufwerk“ heißt jetzt „Kommt in die Ablage außerhalb von Teams“. Gemeint war schon immer der neue Ordner des Bereichs außerhalb von Teams, nicht das alte Laufwerk.
- Den Namen dieser Ablage legt die IT in den Einstellungen fest; er erscheint dann überall in der Bereichsansicht.
- „Kommt woanders hin“ gibt es nicht mehr. Bereiche, die das gewählt hatten, entscheiden für diese Gruppen neu; ihre Freigabe ist dafür aufgehoben.
- Für alte E-Mail-Archive aus Outlook ist der Vorschlag jetzt die neue Ablage.
- Der Hinweis für die IT ist bei jeder Entscheidung freiwillig.

## 0.30.1 · 03.12.2026 · Nur umbenennen, nichts verschieben

- Schritt 2 sagt jetzt deutlich: Bitte nur umbenennen, nichts verschieben, und die Ordner aus Schritt 1 selbst so lassen. Dazu steht, warum.
- Die Ratschläge, Dateien in weniger Unterordner zu legen, sind gestrichen.
- „So läuft der Umzug“: In der Vorbereitung sind Umbenennen und Löschen erlaubt, Verschieben nicht.

## 0.30.0 · 03.12.2026 · Klare Führung durch die fünf Schritte, einfachere Texte

- Bereichsansicht: Oben auf jedem Schritt steht jetzt, was zu tun ist, woran du erkennst, dass der Schritt fertig ist, und wie der Stand ist. Ist ein Schritt fertig, führt eine Schaltfläche zum nächsten offenen Schritt, am Ende zur Freigabe.
- Unten auf jedem Schritt gibt es „Zurück“ und „Weiter“. In der Schrittleiste steht „Du bist hier“.
- „IT um Hilfe bitten“ gibt es jetzt unter jedem Schritt. Die neue Seite „Hilfe von der IT“ zeigt alle Bitten und die Antworten.
- Die Erklärtexte sind überarbeitet: einfachere Wörter, keine Fachbegriffe, und sie passen wieder zum Stand der Anwendung (zum Beispiel „bis zur Freigabe“, „Jetzt neu prüfen“, was mit nicht gelöschten Dateien geschieht).
- Neu erklärt: Besitzer sehen das neue Team schon vor dem Umzug. Umsehen ist erlaubt, arbeiten dort erst ab dem Tag des Umzugs.
- Nach der Freigabe zeigt Schritt 5, wie es weitergeht.

## 0.29.0 · 03.12.2026 · Quelle löschen; besserer Teamname beim Zuordnen von Hand

- Quellen: Eine Quelle lässt sich jetzt löschen. Die Seite zeigt vorher, was mit weggeht, und verlangt den Namen zur Bestätigung. Auf dem Laufwerk wird nichts geändert.
- Löschen ist gesperrt, sobald für einen Ordner der Quelle ein Team oder Kanal angelegt ist.
- Mapping, „Ordner zuordnen“: Der vorgeschlagene Teamname ist jetzt der Name des Ordners selbst und nicht mehr der des Sammelordners darüber. Liegt der Ordner in einem schon zugeordneten Ordner, wird dessen Team vorgeschlagen.

## 0.28.0 · 03.12.2026 · Echtzeitsuche nach Personen in Entra

- Zuständigkeiten und Schritt 3 der Bereichsansicht: Das Feld für Personen sucht schon beim Tippen in Entra.
- Treffer erscheinen in einem schwebenden Fenster mit Kreis, Name und E-Mail; ↑↓ wählt, Enter übernimmt, Esc schließt.
- Das Fenster zeigt „Suche in Entra …“, „Nichts gefunden“ oder die Zahl der Treffer.
- Einen Namen frei einzutippen und abzuschicken geht weiterhin.

## 0.27.1 · 03.12.2026 · Menü bleibt stehen, Karten klarer getrennt

- Das Menü der IT bleibt beim Blättern stehen; Konto, Hell/Dunkel und „Abmelden“ sind auch auf langen Seiten immer sichtbar.
- Karten heben sich deutlicher vom Hintergrund ab und haben mehr Abstand, damit einzelne Einträge, etwa Vorschläge, klar getrennt sind.

## 0.27.0 · 02.12.2026 · Berichte importieren und abgleichen

- Wellen: neue Seite „Berichte und Abgleich“. Dort lädst du die Zusammenfassung und die Fehlerlisten aus Migration Manager hoch.
- Je Ordner siehst du, ob alles umgezogen ist: Dateien laut Scan, Soll und Ist laut Bericht.
- Fehler einzelner Dateien sind eingeordnet: dauerhaft, vorübergehend oder unklar.
- Vollständig umgezogene Ordner stehen im Mapping als „migriert“.

## 0.26.0 · 02.12.2026 · Speicherverlauf und größte Ordner

- Übersicht: Die Karte „Speicher in SharePoint“ zeigt den Verlauf des belegten Speichers als Kurve.
- Wellen: Je Welle stehen die fünf größten Ordner; alte Bestände sind als Kandidaten für Archiv oder Verbleib markiert.

## 0.25.0 · 02.12.2026 · Speicher in SharePoint im Blick

- Übersicht: neue Karte „Speicher in SharePoint“ mit freiem Platz, Stand und Bedarf der geplanten Wellen.
- Wellen: Ampel je Welle, ob der Platz reicht. Reicht er nicht bis zur Sicherheitsreserve, ist der Export der Welle gesperrt.
- Einstellungen: Kontingent und Reserve eintragen; den belegten Speicher liest fileshift täglich aus dem Bericht von Microsoft (`Reports.Read.All`) oder du trägst ihn von Hand ein.
- Teams: Besitzer eines privaten Kanals werden vor dem Anlegen des Kanals Mitglied des Teams, weil Microsoft 365 das verlangt.

## 0.24.0 · 02.12.2026 · Nacharbeit am Ziel entfernen

- Export-Seite der Welle: „Am Ziel nachsehen“ zeigt, was von der Nacharbeit in SharePoint liegt.
- „Entfernen“ löscht diese Einträge nach Bestätigung, ab der Ruhephase der Welle. Entferntes liegt im Papierkorb der Site.
- Nichts wird entfernt, wo auch das Ziel einer anderen Zeile liegt, und nichts in Sites, die fileshift nicht angelegt hat.
- Die App braucht dafür Schreibzugriff auf die Sites (siehe Inbetriebnahme, Abschnitt 6).

## 0.23.0 · 02.12.2026 · Mitglieder am Stichtag freischalten

- Teams: Steht die Welle auf „Stichtag“, lassen sich je Team oder Archiv die Mitglieder freischalten.
- Eingetragen wird, wer in Schritt 3 „Mitglied“ ist: ins Team, in private und geteilte Kanäle, bei Archiven in die Gruppe.
- Die Seite zeigt, wie viele schon freigeschaltet sind; ein zweiter Lauf trägt niemanden doppelt ein.
- Neue Berechtigungen für die App: `ChannelMember.ReadWrite.All` und für Archive `GroupMember.ReadWrite.All` (siehe Inbetriebnahme, Abschnitt 4).

## 0.22.0 · 02.12.2026 · „Nur lesen“ entfällt

- Schritt 3: Zur Wahl stehen nur noch Besitzer, Mitglied und kein Zugriff. Teams kennt kein „nur lesen“.
- Wer bisher nur lesen konnte, ist markiert, damit die Verantwortlichen bewusst entscheiden.
- Frühere Entscheidungen „nur lesen“ sind wieder offen; hatte ein Bereich damit schon freigegeben, ist die Freigabe aufgehoben.
- Für Dateien, die auf dem Laufwerk bleiben, gibt es weiterhin „Lesen“ und „Ändern“.

## 0.21.0 · 02.12.2026 · Archive anlegen

- Teams: Archive lassen sich jetzt wie Teams je Archiv anlegen. Ein Archiv ist eine Gruppe mit Site, ohne Team.
- Die Adresse der Bibliothek liest fileshift selbst oder du trägst sie von Hand ein; damit sind auch Zeilen mit Archiv-Ziel exportierbar.
- Neue Berechtigung für die App nötig: `Group.Create` (siehe Inbetriebnahme, Abschnitt 4).

## 0.20.0 · 02.12.2026 · Export für Migration Manager

- Wellen: Je Welle gibt es die Seite „Export für Migration Manager“ mit der Datei für den Massen-Upload.
- Die Seite zeigt jede Zeile mit Quelle und Ziel und sagt, was noch fehlt. Herunterladen geht erst, wenn alle Zeilen bereit sind.
- Der Name der Bibliothek ist einstellbar („Documents“ oder „Dokumente“, je nach Sprache der Sites).
- Neu: Liste „Nacharbeit am Ziel“ – Unterordner und Dateien, die Migration Manager mitkopiert, obwohl sie nicht an dieses Ziel gehören.

## 0.19.0 · 02.12.2026 · Lange Pfade gezielt kürzen und neu prüfen

- Schritt 2 zeigt bei zu langen Pfaden, welche Ordner man umbenennen sollte: um wie viele Zeichen mindestens und wie viele Einträge das behebt.
- Wo es passt, schlägt fileshift einen kürzeren Namen vor.
- Neu: „Jetzt neu prüfen“. Verantwortliche lassen nach dem Aufräumen Namen und Pfadlängen ihrer Ordner prüfen, höchstens einmal pro Stunde. Das Ergebnis erscheint von selbst.
- Der vollständige Scan in der Nacht bleibt wie bisher.

## 0.18.0 · 02.12.2026 · Neue Oberfläche und Erklärungen für die Bereiche

- Alle Seiten sind gleich aufgebaut: Titel mit einem Satz, „Als Nächstes“, Inhalt in Karten.
- Das Menü der IT folgt dem Ablauf (Analyse, Planung, Abstimmung, Umzug, System) und zeigt, wo etwas offen ist.
- Die Übersicht zeigt den Stand des ganzen Umzugs und je Bereich die fünf Schritte, die Welle und was fehlt.
- Jeder Stand hat überall dieselbe Farbe, dasselbe Symbol und ein Wort dazu.
- Neues Logo und neue Symbole; hell und dunkel überarbeitet.
- Bereichsansicht: Die fünf Schritte stehen mit ihrem Stand oben, darunter der nächste offene Schritt.
- Neu für Verantwortliche: „So läuft der Umzug“ erklärt beim ersten Besuch, was passiert, wann es passiert und was nicht nach Teams umzieht.
- Jeder Schritt erklärt, warum gefragt wird und was danach passiert; Schritt 4 erklärt jede Entscheidung.
- Einstellungen: Die IT kann eintragen, wer bei Fragen hilft und wie man Dateien erreicht, die auf dem Laufwerk bleiben.

## 0.17.0 · 02.12.2026 · Teams anlegen

- Neu: Auf der Seite „Teams“ legst du ein einzelnes Team mit seinen Kanälen in Microsoft 365 an. Das geht nur nach der Prüfung gegen Microsoft 365, nur für freigegebene Bereiche und mit ausdrücklicher Bestätigung.
- Angelegt wird zunächst nur mit Besitzern. Mitglieder kommen erst am Stichtag dazu.
- „Fortsetzen“ macht dort weiter, wo Microsoft 365 noch Zeit brauchte, und legt nichts doppelt an.
- Die Adresse des Dateiordners je Kanal liest fileshift selbst, wenn die App das darf; sonst trägst du sie auf der Seite ein.
- Ein gleichnamiges Team, das fileshift nicht angelegt hat, bleibt gesperrt.
- Dafür braucht die App neue Berechtigungen; sie stehen in der Inbetriebnahme, Abschnitt 4.

## 0.16.0 · 02.12.2026 · Teams: Vorschau

- Neu: „Teams“ zeigt, welche Teams, Kanäle und Archive fileshift aus dem Mapping anlegen würde, mit Besitzern und der Zahl der Personen, die erst am Stichtag dazukommen. Angelegt wird hier noch nichts.
- „Gegen Microsoft 365 prüfen“ sieht nach, ob es Teams oder Gruppen mit diesen Namen schon gibt. Das liest nur.
- Neu: Namensmuster für Teams, zum Beispiel `ABT-{name}`. Vorschläge bilden die Namen danach, und die Vorschau meldet Abweichungen.
- Die Vorschau sagt je Team, was dem Anlegen noch im Weg steht: fehlende Freigabe, fehlender Besitzer, Name, gleichnamige Gruppe.

## 0.15.0 · 02.12.2026 · Wellen

- Neu: Unter „Wellen“ fasst du Bereiche zusammen, die am selben Tag umziehen, mit Stichtag und Frist für die Freigabe.
- Je Welle siehst du, wie weit die Bereiche sind, wie viele Blocker offen sind und wie viel Speicher die Welle in SharePoint voraussichtlich braucht.
- Die Phase der Welle setzt du von Hand. Ab der Ruhephase können Bereiche ihre Freigabe nicht mehr zurücknehmen.
- Die Bereiche sehen Umzugstermin und Frist oben in ihrer Ansicht.

## 0.14.0 · 02.12.2026 · Bereichsansicht: Freigeben

- Neu: Schritt 5 zeigt den Stand der vier Schritte davor. Sind alle fertig, gibt die verantwortliche Person den Bereich frei. Die Vertretung kann alles vorbereiten, aber nicht freigeben.
- In gemeinsamen Bereichen gibt jede verantwortliche Person für sich frei; der Bereich gilt erst danach als freigegeben.
- Nach einer Freigabe sind die Entscheidungen gesperrt. Wer verantwortlich ist, kann die Freigabe zurücknehmen, solange die IT noch nichts angelegt hat.
- Ändert die IT das Ziel eines Ordners oder kommt ein Ordner dazu, ist die Freigabe aufgehoben.
- Neu für die IT: Die Übersicht zeigt je Bereich, wie weit die fünf Schritte sind.

## 0.13.0 · 02.12.2026 · Bereichsansicht: Alte Daten und Sonderfälle

- Neu: Schritt 4 zeigt Dateien, die nicht gut nach Teams passen (sehr große Dateien, Access, PST, OneNote, CAD, Programme), und Ordner, die seit über drei Jahren fast unverändert sind.
- Je Gruppe entscheidet der Bereich: zieht mit um, zieht mit um mit Nacharbeit, kommt woanders hin, bleibt auf dem Laufwerk, wird nicht mehr gebraucht. fileshift schlägt etwas vor.
- Bleibt etwas auf dem Laufwerk, legt der Bereich fest, wer dort lesen oder ändern darf.
- Hier werden nur die Entscheidungen festgehalten; verschoben oder gelöscht wird nichts.

## 0.12.0 · 02.12.2026 · Bereichsansicht: Zugriff bestätigen

- Neu: Schritt 3 zeigt je Team, Kanal und Archiv, wer bisher auf die Ordner zugreifen konnte und woher das Recht kam.
- Der Bereich entscheidet je Person: Besitzer, Mitglied, nur lesen oder kein Zugriff. Ein Klick übernimmt für alle Offenen den Vorschlag.
- Hinweise auf deaktivierte Konten, andere Abteilungen, Zugriff für alle, fehlende Besitzer und Unterordner mit eigenen Rechten.
- Personen ohne bisherigen Zugriff lassen sich über die Namenssuche hinzufügen.

## 0.11.0 · 02.12.2026 · Bereichsansicht: Dateien bereinigen

- Neu: Schritt 2 zeigt dem Bereich, welche Dateien und Ordner so nicht umziehen können: zu lange Pfade, unzulässige Zeichen und Namen, Excel-Verknüpfungen. Zu jeder Art steht in einfachen Worten, was los ist und wie man es behebt, oft mit Namensvorschlag.
- Die Liste lässt sich je Art oder ganz herunterladen.
- „IT um Hilfe bitten“ schickt eine Rückfrage an die IT; die Antwort erscheint an derselben Stelle.
- Behoben: Der aktuelle Menüpunkt war beim ersten Laden einer Seite nicht hervorgehoben.

## 0.10.0 · 02.12.2026 · Bereichsansicht: Struktur prüfen

- Neu: Verantwortliche und Vertretungen sehen nach der Anmeldung ihren Bereich. Im ersten Schritt steht je Ordner, wohin er umzieht, in einfachen Worten.
- Je Ordner: „Passt“ oder „Änderung wünschen“ mit einem kurzen Text. „Alles passt“ bestätigt den Rest in einem Schritt.
- Neu für die IT: „Rückfragen“ sammelt die Änderungswünsche. Du antwortest dort; die Antwort steht im Bereich bei dem Ordner.
- Ändert die IT das Ziel eines bestätigten Ordners, fragt fileshift den Bereich neu.

## 0.9.1 · 02.12.2026 · Mehrere Sammelordner

- Behoben: Nach dem ersten aufgeteilten Ordner ließ sich kein weiterer aufteilen. fileshift meldete fälschlich „schon zugeordnet oder aufgeteilt“.

## 0.9.0 · 02.12.2026 · Sammelordner aufteilen

- Neu: Bündelt ein Ordner nur andere (zum Beispiel „Abteilungen“), kannst du ihn unter „Vorschläge“ aufteilen. Dann gibt es Vorschläge für seine Unterordner, und das Team heißt wie der Unterordner.
- Aufgeteilte Ordner stehen unter „Sammelordner“ und lassen sich dort wieder zusammenführen. Liegen Dateien direkt im Sammelordner, weist fileshift darauf hin.
- Wurden die Rechte der Unterordner noch nicht tief genug gelesen, steht das als Hinweis am Vorschlag.

## 0.8.0 · 02.12.2026 · Vorschläge

- Neu: „Vorschläge“ zeigt für jeden noch nicht zugeordneten Ordner der obersten Ebene einen Entwurf aus dem letzten Scan und den Rechten: Team, Archiv-Site (über 90 % der Dateien seit 3 Jahren unverändert) oder nur einen Hinweis, wenn alle Zugriff haben.
- Unterordner mit engeren Rechten werden als private Kanäle vorgeschlagen. Du wählst aus, welche du übernimmst.
- Als Verantwortliche werden Personen mit Vollzugriff oder direktem Schreibrecht vorgeschlagen.
- „Übernehmen“ legt Bereich und Mapping-Zeilen an. Danach kannst du alles ändern.
- Nach dem Update einmal neu scannen: Erst dann kennt fileshift den Anteil alter Dateien für den Archiv-Vorschlag.

## 0.7.0 · 02.12.2026 · Mapping und Zuständigkeiten

- Neu: Unter „Mapping“ ordnest du Ordner der NAS einem Team, einem Kanal (Standard, privat, geteilt), einer Archiv-Site oder „Bleibt auf der NAS“ zu. Ordner der obersten Ebene ohne Zuordnung stehen in einer eigenen Liste; Unterordner können ein eigenes Ziel bekommen.
- Beim Bearbeiten siehst du sofort, wie lang der längste Pfad am Ziel wird und ob er unter 400 Zeichen bleibt.
- Neu: Unter „Zuständigkeiten“ legst du Bereiche an und weist Verantwortliche und Vertretungen zu, mit Sicht nach Bereich und nach Person. Gemeinsame Bereiche haben mehrere Verantwortliche.
- Der Scan rechnet die Pfadlänge für zugeordnete Ordner jetzt mit dem echten Ziel statt mit einer Annahme.
- Nach dem Update einmal neu scannen: Erst dann kennt fileshift den längsten Pfad je Ordner.

## 0.6.0 · 02.12.2026 · Fortschritt des Scans

- Neu: Übersicht und Prüfbericht zeigen, in welchem Schritt ein laufender Scan ist und wie weit: Dateien erfassen, Arbeitsmappen prüfen, mit dem vorherigen Scan vergleichen, Berechtigungen lesen, Gruppen und Personen zuordnen.
- Die Anzeige aktualisiert sich von selbst. Ist der Scan fertig, erscheinen die neuen Ergebnisse ohne Neuladen.
- Ein Scan, der durch einen Neustart abgebrochen wurde, gilt jetzt als abgebrochen und nicht mehr als laufend.

## 0.5.0 · 02.12.2026 · Gruppen aus dem lokalen AD

- Neu: fileshift kann Gruppen aus den Ordnerrechten direkt im lokalen Active Directory nachschlagen (LDAPS). Damit erscheinen auch Gruppen mit Namen und Mitgliedern, die nicht nach Entra synchronisiert sind.
- Die Mitglieder werden den Entra-Konten zugeordnet. Die Ansicht „Berechtigungen“ zeigt, wie viele Personen einer Gruppe kein Entra-Konto haben.
- Ohne die Einrichtung für das lokale AD bleibt es bei der Zuordnung über Microsoft Entra.

## 0.4.3 · 02.12.2026 · Nicht gefundene Kennungen werden neu abgefragt

- Kennungen aus den Ordnerrechten, die fileshift in Entra nicht gefunden hat, werden jetzt bei jedem Scan erneut gesucht. Werden Gruppen nachträglich nach Entra synchronisiert, erscheinen ihre Namen und Mitglieder nach dem nächsten Scan.

## 0.4.2 · 02.12.2026 · Klarere Anzeige bei den Quellen

- Der Status einer Quelle heißt jetzt „aktiv“ statt „wird gescannt“. Die alte Bezeichnung klang, als liefe gerade ein Scan.

## 0.4.1 · 02.12.2026 · Verständliche Meldungen bei der Anmeldung

- Fehlen Tenant-ID oder Client-ID oder stehen dort noch die Platzhalter aus der Vorlage, sagt die Anmeldeseite das jetzt, statt einen Fehler 500 zu zeigen.
- Kommt die Verbindung zu Microsoft nicht zustande oder wird das Token nicht angenommen, erscheint eine Meldung mit dem Grund.

## 0.4.0 · 02.12.2026 · Excel-Verknüpfungen und Einstellungen

- Neu: Der Scan erkennt Excel-Arbeitsmappen, die über einen Laufwerks- oder Netzwerkpfad auf andere Dateien verweisen. Solche Verknüpfungen zeigen nach dem Umzug ins Leere. Der Prüfbericht nennt die Ziele.
- Unveränderte Arbeitsmappen werden beim nächsten Scan nicht erneut geöffnet.
- Neue Kategorie „Verknüpfungen“ im Prüfbericht.
- Neue Seite „Einstellungen“: Uhrzeit des täglichen Scans, Annahmen zur Pfadlänge, Schwelle für sehr große Dateien, Umgang mit Verknüpfungen (.lnk) und Ordnertiefe für die Berechtigungen.

## 0.3.0 · 02.12.2026 · Berechtigungen

- Neu: Der Scan liest die Rechte der Ordner aus – für die oberste Ebene und für alle Unterordner mit eigenen Rechten (bis zur dritten Ebene).
- Neu: Gruppen und Personen aus den Rechten werden über Microsoft Entra zugeordnet, Gruppen samt ihren Mitgliedern.
- Neue Ansicht „Berechtigungen“: je Ordner, wer welches Recht hat, ob es geerbt ist und wie viele Personen dahinterstehen.
- Kennungen, die sich nicht zuordnen lassen (gelöschte Konten, nicht synchronisierte Gruppen, lokale Konten der NAS), stehen in einer eigenen Liste.

## 0.2.0 · 02.12.2026 · Scanner und Prüfbericht

- Neu: Quellen. Die IT-Verwaltung trägt ein, welche Freigaben gescannt werden.
- Neu: Scan der Laufwerke, täglich um 2 Uhr und auf Knopfdruck. fileshift liest dabei nur und ändert nichts.
- Neu: Prüfbericht mit allen Funden: zu lange Pfade, unzulässige Zeichen und Namen, zu große Dateien, problematische Dateitypen, nicht lesbare Ordner und automatisch ausgeschlossene Systemdateien.
- Filter nach Kategorie, Quelle, Ordner, Stufe und Pfad; Details mit Erklärung und Vorschlag zu jedem Fund.
- Export der gefilterten Liste als CSV, zum Beispiel je Abteilung.
- Funde lassen sich mit Begründung als Ausnahme markieren. Ausnahmen bleiben beim nächsten Scan erhalten.
- Der Prüfbericht zeigt, was sich seit dem vorherigen Scan geändert hat.
- Die Übersicht zeigt die Kennzahlen des letzten Scans.

## 0.1.0 · 02.12.2026 · Grundgerüst

- Anmeldung mit dem Microsoft-Konto (Entra ID).
- Rollen: IT-Verwaltung und IT-Lesen über Entra, Verantwortliche und Vertretungen je Bereich in fileshift.
- Leere Übersicht für die IT und Bereichsliste für Verantwortliche.
- Darstellung hell, dunkel oder automatisch.
