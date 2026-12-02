# fileshift – Unterlage für den Betriebsrat

Stand: Etappe 1 · Diese Unterlage beschreibt, welche Daten fileshift verarbeitet und wofür.

## Wozu dient fileshift?

fileshift unterstützt den Umzug der Abteilungs- und Transferlaufwerke nach Microsoft Teams. Es zeigt, wie die Laufwerke aufgebaut sind, welche Dateien Probleme machen würden, schlägt eine neue Ablage in Teams vor und hilft, diese mit den zuständigen Personen der Abteilungen abzustimmen. Nach dem Umzug wird fileshift nicht mehr gebraucht.

## Wer nutzt fileshift?

- **IT** (Rolle IT-Verwaltung bzw. IT-Lesen): plant und steuert den Umzug.
- **Verantwortliche und Vertretungen** je Bereich: prüfen ihren Bereich, entscheiden über Zugriffe und geben ihn frei. Sie sehen nur ihren eigenen Bereich.

## Welche Daten verarbeitet fileshift?

| Daten                                                              | Herkunft                    | Zweck                                                            |
| ------------------------------------------------------------------ | --------------------------- | ---------------------------------------------------------------- |
| Name, Anmeldename, Abteilung, Kennung im Verzeichnis               | Entra ID / Active Directory | Anmeldung, Zuordnung von Rechten, Vorschläge für Team-Mitglieder |
| Ordner- und Dateinamen, Größe, Änderungsdatum                      | Laufwerke der NAS           | Analyse, Prüfung, Planung des Umzugs                             |
| Bisherige Zugriffsrechte auf Ordner                                | Laufwerke der NAS           | Vorschläge, wer im neuen Team Zugriff bekommt                    |
| Ob eine Person einen Bereich in den letzten 12 Monaten genutzt hat | Zugriffsprotokoll der NAS   | Vorschläge für Team-Mitglieder und Zuständige                    |
| Entscheidungen, Freigaben, Rückfragen                              | Eingaben in fileshift       | Nachvollziehbarkeit des Umzugs                                   |

**Nicht** verarbeitet werden Dateiinhalte. (Ausnahme: Excel-Dateien werden auf Verknüpfungen zu anderen Laufwerken geprüft, ohne dass Inhalte gespeichert werden.)

## Zugriffsprotokoll: keine Leistungs- oder Verhaltenskontrolle

- Aus dem Zugriffsprotokoll wird nur zusammengefasst ausgewertet, **ob** eine Person einen Bereich genutzt hat, sowie der Anteil der Zugriffe je Ordner.
- Einzelne Zugriffe (wer hat wann welche Datei geöffnet) werden **nicht** angezeigt und nicht gespeichert.
- Die Auswertung dient ausschließlich der Planung des Umzugs. Sie wird nicht für Beurteilungen von Beschäftigten genutzt.

## Aufbewahrung und Löschung

- Scan-Rohdaten werden nach Abschluss einer Welle auf Zusammenfassungen reduziert.
- Nach Ende des Projekts werden alle personenbezogenen Daten gelöscht; es bleibt nur ein Abschlussbericht ohne Personenbezug zur Nutzung.
- Der Verlauf (wer hat was entschieden) bleibt bis zum Projektende erhalten.

## Technik und Schutz

- Betrieb im eigenen Rechenzentrum, Anmeldung nur mit dem Microsoft-Konto.
- fileshift liest die alten Laufwerke nur und verändert sie nicht.
- Zugriff auf Bereiche wird serverseitig geprüft; jede Änderung wird protokolliert.
