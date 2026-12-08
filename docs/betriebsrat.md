# fileshift – Unterlage für den Betriebsrat

Stand: 08.12.2026 · Diese Unterlage beschreibt, welche Daten fileshift verarbeitet und wofür.

## Wozu dient fileshift?

fileshift unterstützt den Umzug der Abteilungs- und Transferlaufwerke nach Microsoft Teams. Es zeigt, wie die Laufwerke aufgebaut sind, welche Dateien Probleme machen würden, schlägt eine neue Ablage in Teams vor und hilft, diese mit den zuständigen Personen der Abteilungen abzustimmen. Nach dem Umzug wird fileshift nicht mehr gebraucht.

## Wer nutzt fileshift?

- **IT** (Rolle IT-Verwaltung bzw. IT-Lesen): plant und steuert den Umzug.
- **Verantwortliche und Vertretungen** je Bereich: prüfen ihren Bereich, entscheiden über Zugriffe und geben ihn frei. Sie sehen nur ihren eigenen Bereich.

## Welche Daten verarbeitet fileshift?

| Daten                                                                                                                                   | Herkunft                     | Zweck                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Name, Anmeldename, Abteilung, Kennung im Verzeichnis                                                                                    | Entra ID / Active Directory  | Anmeldung, Zuordnung von Rechten, Vorschläge für Team-Mitglieder                                              |
| Ordner- und Dateinamen, Größe, Änderungsdatum                                                                                           | Laufwerke der NAS            | Analyse, Prüfung, Planung des Umzugs                                                                          |
| Bisherige Zugriffsrechte auf Ordner                                                                                                     | Laufwerke der NAS            | Vorschläge, wer im neuen Team Zugriff bekommt und wer verantwortlich sein könnte                              |
| Mitgliedschaften in den Gruppen, über die die Zugriffsrechte vergeben sind                                                              | Active Directory             | Vorschläge, wer im neuen Team Zugriff bekommt                                                                 |
| Zuständigkeiten: wer für welchen Bereich verantwortlich ist oder vertritt                                                               | Eingaben der IT in fileshift | Die richtigen Personen entscheiden über ihre Ordner                                                           |
| Entscheidungen, Freigaben, Rückfragen                                                                                                   | Eingaben in fileshift        | Nachvollziehbarkeit des Umzugs                                                                                |
| Liste der Ordner und Dateien eines Bereichs ab der ersten Kopie, ergänzt bei weiteren Exporten (Pfad, Kennnummer der Datei auf der NAS) | Scan der Laufwerke           | Am Ziel entfernen, was seitdem gelöscht oder umbenannt wurde; gelöscht, sobald die alten Ordner gelöscht sind |
| Hingenommene, nicht umgezogene Dateien je Aufgabe: Zahl, Grund, wer und wann                                                            | Eingaben der IT-Verwaltung   | Nachvollziehbar abschließen, was sich nicht kopieren ließ                                                     |

Für Dateien, die nicht nach Teams umziehen, schreibt fileshift ein Skript für die NAS. Der Zugriff läuft über zwei Gruppen je Bereich im Active Directory; fileshift zeigt der IT-Verwaltung, welche Personen laut Entscheidung des Bereichs in welche Gruppe gehören. Das Skript selbst enthält nur die Gruppennamen und legt im Ordner des Bereichs eine Liesmich-Datei mit den Namen der Verantwortlichen ab. Das Skript sieht nur die IT-Verwaltung.

**Nicht** verarbeitet werden Dateiinhalte. Einzige Ausnahme: Bei Excel-Arbeitsmappen liest fileshift, ob sie auf Dateien in anderen Laufwerken verweisen. Gespeichert wird dabei nur der Pfad, auf den verwiesen wird, kein Inhalt der Tabellen.

## Keine Leistungs- oder Verhaltenskontrolle

- fileshift wertet **keine Zugriffsprotokolle** aus. Es wird nicht erfasst, wer wann welche Datei oder welchen Ordner geöffnet oder geändert hat, und auch nicht, wie oft jemand ein Laufwerk nutzt.
- Wie aktiv ein Ordner ist, wird nur aus dem Änderungsdatum der Dateien abgeleitet, ohne Bezug zu Personen.
- Die Statistik der IT zeigt nur Summen über das ganze Projekt: Datenmengen, Zahl der Bereiche je Stand, Zahl der Hindernisse und ihren Verlauf je Tag. Sie enthält keine Auswertung je Person, also nicht, wer wie viel entschieden, freigegeben oder erledigt hat.
- Vorschläge, wer im neuen Team Zugriff bekommt, stammen nur aus den bisherigen Zugriffsrechten und aus dem Verzeichnis (Abteilung, Konto aktiv). Die Entscheidung treffen die Verantwortlichen des Bereichs.
- Verantwortliche und Vertretungen können beim Hinzufügen einer Person im Verzeichnis nach Name oder E-Mail suchen. Sie sehen dabei Name, E-Mail-Adresse und Abteilung aktiver Konten, also Angaben, die auch in Outlook und Teams sichtbar sind. Suchanfragen werden nicht gespeichert.
- Verantwortliche und Vertretungen sehen dafür die Namen und Abteilungen der Personen, die bisher auf ihre Ordner zugreifen konnten, und können weitere Personen über die Namenssuche hinzufügen. Mehr als Name und Abteilung zeigt die Suche nicht.

## Aufbewahrung und Löschung

- Scan-Rohdaten werden nach Abschluss eines Bereichs auf Zusammenfassungen reduziert.
- Nach Ende des Projekts werden alle personenbezogenen Daten gelöscht; es bleibt nur ein Abschlussbericht ohne Personenbezug.
- Der Verlauf (wer hat was entschieden) bleibt bis zum Projektende erhalten.

## Technik und Schutz

- Betrieb im eigenen Rechenzentrum, Anmeldung nur mit dem Microsoft-Konto.
- fileshift liest die alten Laufwerke nur und verändert sie nicht.
- Verantwortliche können ihre Ordner nach dem Aufräumen neu prüfen lassen. Dabei werden nur Ordner- und Dateinamen gelesen, keine Inhalte; im Verlauf steht, wer die Prüfung angestoßen hat.
- Zugriff auf Bereiche wird serverseitig geprüft; jede Änderung wird protokolliert.
- In der Umzugs-Checkliste bestätigt die IT-Verwaltung Arbeiten außerhalb von fileshift (Läufe in Migration Manager, Nacharbeit). fileshift zeigt dabei, wer wann bestätigt hat; das dient der Nachvollziehbarkeit des Umzugs, nicht der Auswertung von Personen. Dasselbe gilt, wenn die IT-Verwaltung nicht umgezogene Dateien einer Aufgabe mit Grund hinnimmt (seit 0.70.0): gespeichert werden Zahl, Grund, wer und wann.
- „Dateien ohne Ziel“ (seit 0.70.0) zeigt nur Ordner und die Zahl der Dateien darin, keine Dateinamen und keine Personen.
- Versucht eine angemeldete Person, eine Seite zu öffnen oder etwas zu ändern, wofür sie kein Recht hat, hält der Verlauf das fest: wer, wann und welche Adresse, ohne Suchbegriffe und Eingaben. Das dient nur dazu, Angriffe und Fehler bei den Rechten zu erkennen; ausgewertet wird es nicht je Person. Je Person und Adresse entsteht höchstens ein Eintrag je Minute.
- Die Bereichsansicht erklärt den Verantwortlichen, was passiert, warum gefragt wird und was mit Dateien geschieht, die nicht nach Teams umziehen. Ob jemand die Einführung gelesen hat, wird nicht gespeichert: Das merkt sich nur ein Cookie im eigenen Browser, ohne Bezug zur Person.
