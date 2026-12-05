# Gestaltung der Oberfläche

Diese Regeln gelten für alle Seiten. Ziel: Jede Seite ist gleich aufgebaut, und man sieht sofort, wo man steht und was als Nächstes zu tun ist.

## Aufbau jeder Seite

1. **Seitenkopf** (`<header class="page-head">`): Titel, ein Satz, worum es geht, höchstens eine Hauptaktion rechts.
2. **Als Nächstes** (`NextStep`): ein Satz und ein Link zum nächsten sinnvollen Schritt. Die IT-Übersicht und die Bereichsansicht berechnen ihn aus dem Stand (`src/lib/server/next-step.ts`, Checkliste des Bereichs). Auf der Seite je Bereich übernimmt das die Stationen-Leiste (`Stations`): acht Punkte (erledigt mit Haken, die aktuelle Station hervorgehoben), darunter der nächste Schritt mit „du bist dran“ oder „der Bereich ist dran“. Der Status steht nie nur als Farbe da, sondern immer als Wort. Die übrigen IT-Seiten haben oben die Hinweisbox (`PageGuide`) mit „Was du hier tust“, „Fertig, wenn“ und „Danach“.
3. **Inhalt in Karten** (`.card`): Titel links, Stand als Chip rechts (`.card-head`). Karten heben sich deutlich vom Hintergrund ab (dunklerer Seitengrund, kräftiger Rand, leichter Schatten); der Kopf ist mit einer Linie vom Inhalt getrennt. So bleibt bei langen Listen erkennbar, wo ein Eintrag endet und der nächste beginnt.

Die Seite steht in `<main class="page">`; die Abstände zwischen den Blöcken kommen von dort, nicht von der einzelnen Seite.

## Menü der IT

Das Menü bleibt beim Blättern stehen. Konto, Darstellung und „Abmelden“ kleben am unteren Rand; ist das Fenster niedriger als das Menü, lassen sich die Menüpunkte darüber für sich blättern.

Ordner und Dateien der Laufwerke stehen überall gleich da (`PathLabel`): Symbol für Ordner oder Datei, der Name, darunter „in Laufwerk › Ordner“; störende Stellen im Namen sind markiert (`MarkedName`). Keine Pfade in Schreibmaschinenschrift, die mitten im Wort umbrechen.

Ganz oben stehen Übersicht und Statistik. Danach folgt das Menü dem Ablauf: 1 Analyse (Prüfbericht, Berechtigungen), 2 Planung (Bereiche einrichten; Mapping-Liste und Seite je Bereich liegen dahinter), 3 Abstimmung (Rückfragen), 4 Umzug (Teams, Export), System (Quellen, Einstellungen). Zähler zeigen, wo etwas offen ist.

## Bausteine

Alle Bausteine stehen in `src/app.css` und `src/lib/components`. Seiten haben eigene Stile nur für die Anordnung.

| Baustein      | Wofür                                             | Wie                                                                 |
| ------------- | ------------------------------------------------- | ------------------------------------------------------------------- |
| Chip          | Stand eines Dings                                 | `Chip` mit `kind` und Wort; Zuordnung in `src/lib/chips.ts`         |
| Knopf         | Aktion                                            | `.btn` (Hauptaktion), `.btn-secondary`, `.btn-quiet`, `.btn-danger` |
| Feld          | Eingabe                                           | `label` mit Text oben, Hilfe darunter (`.hint`), Fehler mit `.err`  |
| Feldgruppe    | zusammengehörige Felder                           | `fieldset.card` mit `legend`                                        |
| Formular      | Felder untereinander oder nebeneinander           | `.stack` oder `.inline` (mit `.grow` für das breite Feld)           |
| Sichten       | Filter und Umschalter                             | `nav.tabs` mit Links, aktuelle Sicht über `aria-current`            |
| Hinweis       | Meldung nach einer Aktion, Warnung                | `.note` mit `ok`, `warn`, `bad`                                     |
| Fortschritt   | Mengen und Schritte                               | `.bar` für Mengen, `.segs` für die fünf Schritte                    |
| Personensuche | Person aus Entra wählen oder Namen frei eintippen | `PersonSearch`: Feld mit schwebender Trefferliste, ↑↓, Enter, Esc   |
| Erklärung     | „Warum fragen wir das?“                           | `Why` in den Schritten der Bereichsansicht                          |
| Symbol        | Menü, Chips, Knöpfe                               | `Icon` mit Namen aus `src/lib/icons.ts`                             |

## Stand: immer Farbe, Symbol und Wort

| Art    | Bedeutung                    | Symbol    |
| ------ | ---------------------------- | --------- |
| `open` | offen, noch nichts getan     | Kreis     |
| `work` | in Arbeit                    | Teilkreis |
| `wait` | wartet auf eine Entscheidung | Uhr       |
| `stop` | gesperrt, Blocker            | Dreieck   |
| `done` | fertig                       | Haken     |

Farbe allein trägt nie eine Bedeutung (WCAG 2.2 AA). Neue Zustände bekommen eine Zeile in `src/lib/chips.ts`, keinen eigenen Stil auf der Seite.

## Farben und Schrift

- Schrift Inter, Grundgröße 14 px; Titel 22 px, Kartentitel 15–16 px.
- Ein Blau als Akzent für Hauptaktionen und Links. Rot, Gelb und Grün nur für Stände.
- Dunkle Seitenleiste bei der IT, helle Kopfzeile in der Bereichsansicht.
- Hell, Dunkel und „Automatisch“; alle Farben kommen aus den Variablen in `src/app.css`.
- Knöpfe und Felder sind 40 px hoch.

## Bereichsansicht

- Oben stehen Bereich, Frist und Umzugstermin, darunter die fünf Schritte mit Stand.
- Beim ersten Besuch öffnet sich „So läuft der Umzug“; die Seite bleibt über den Link im Kopf erreichbar.
- Jeder Schritt erklärt in einem aufklappbaren Kasten, warum gefragt wird und was danach passiert. Die Texte stehen in `src/lib/area-help.ts`.
- Keine Fachbegriffe ohne Erklärung; Ansprache „du“.

## Prüfen

Jede geänderte Seite wird hell und dunkel angesehen, mit der Tastatur bedient und auf schmaler Breite geprüft.

## Seiten vor der Anmeldung

Anmelden, „Abgemeldet“ und „Kein Zugriff“ teilen sich einen Rahmen (`Entry.svelte`): links auf dunklem Grund Logo, ein Satz zum Umzug und die drei Schritte Ansehen, Entscheiden, Freigeben; rechts eine Karte mit genau einer Aktion. Auf schmalen Bildschirmen steht der dunkle Teil oben, ohne die Schritte. Kein Markenzeichen von Microsoft, keine Kontaktdaten: Die Seite ist ohne Anmeldung sichtbar.

## Formulare ohne Springen

- Jedes Formular mit `method="POST"` nutzt `use:enhance={stay}` (`src/lib/forms.ts`). Die Seite lädt nicht neu; Scrollposition, Eingaben und aufgeklappte Stellen bleiben. Führt die Aktion auf eine andere Seite, wird gewöhnlich dorthin gewechselt.
- Während des Speicherns ist der geklickte Knopf gesperrt und zeigt „…“ (`aria-busy`).
- Die Rückmeldung erscheint unten rechts (`Toaster`): Erfolg in einem Bereich mit `role="status"`, Fehler mit `role="alert"`. Erfolg verschwindet nach 6 Sekunden, ein Fehler nach 12; beides lässt sich schließen. Der Text kommt aus der Aktion (`message`, `…Message`, `error`, `…Error`). Die Meldung auf der Seite bleibt zusätzlich stehen, damit nichts verloren geht, wenn die Einblendung weg ist.
- `data-clear` am Formular leert nach Erfolg die Textfelder (zum Beispiel „Person zuweisen“).
- Ohne JavaScript schickt der Browser das Formular wie gewohnt ab; der Zustand der Seite steht dann in der Adresse.
- Ausnahmen: Anmelden, Abmelden, Wahl der Darstellung, Downloads.

## Menü der IT-Ansicht

Das Menü lässt sich einklappen (Knopf unten im Menü neben Darstellung und Abmelden, `aria-expanded`). Die Knöpfe dort zeigen nur Symbole und tragen ihren Namen als `aria-label` und Tooltip. Eingeklappt bleiben Darstellung (ein Knopf, der weiterschaltet), Abmelden und Ausklappen sichtbar. Eingeklappt zeigt das Menü nur die Symbole; die Namen bleiben für Screenreader erhalten und erscheinen als Tooltip. Die Vorliebe steht im Cookie `fileshift-menue` (nur „auf“ oder „zu“, keine Angaben zur Person), damit die Seite schon vom Server passend kommt. Auf schmalen Bildschirmen ist das Menü immer ausgeklappt.

## Nur die Seite scrollt

Innerhalb der Seite gibt es keine Bereiche mit eigener senkrechter Scrollleiste. Bei „Bereiche einrichten“ heißt das: Der Baum zeigt je Ordner eine Zeile (Haken, Name, Marken, Größe, Stand). Alles Weitere steht in einem Feld rechts, das am oberen Rand klebt und je nach Aktion wechselt: Liste der Bereiche, Auswahl (angehakte Ordner), geöffneter Bereich mit der Vorschau „So sieht es in Teams aus“ (je Team höchstens sechs Kanäle, der Rest klappt auf) oder Einzelheiten zum angeklickten Ordner samt Rolle (`RoleFields`). Lange Listen im Feld (weitere angehakte Ordner, Ordner des Bereichs) sind eingeklappt. Ausnahmen: breite Tabellen (waagerecht), das Menü, aufklappende Auswahllisten.
