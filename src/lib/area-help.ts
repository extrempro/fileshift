/**
 * Erklärtexte der Bereichsansicht: was geschieht, wie und warum
 * (docs/spec.md, Abschnitt 9). Keine Server-Abhängigkeiten.
 */
export type AreaStep = 1 | 2 | 3 | 4 | 5;

export interface StepHelp {
	label: string;
	/** Ein Satz für die Übersicht „So läuft der Umzug“ */
	short: string;
	/** Wozu der Schritt dient */
	why: string;
	/** Was mit der Antwort geschieht */
	then: string;
}

export const STEP_HELP: Record<AreaStep, StepHelp> = {
	1: {
		label: 'Struktur prüfen',
		short: 'Du siehst, wohin jeder eurer Ordner umzieht, und sagst, ob das passt.',
		why: 'Die IT hat aus den bisherigen Ordnern und Rechten einen Vorschlag gemacht. Ob er zu eurer Arbeit passt, wisst nur ihr.',
		then: 'Mit „Passt“ gilt der neue Ort als abgestimmt. Mit „Änderung wünschen“ bekommt die IT deine Nachricht und antwortet dir an derselben Stelle. Umgezogen wird dabei noch nichts.'
	},
	2: {
		label: 'Dateien bereinigen',
		short: 'Du siehst, welche Dateien so nicht umziehen können, und wie sich das beheben lässt.',
		why: 'Teams nimmt manche Namen und sehr lange Pfade nicht an. Solche Dateien würden beim Umzug fehlen.',
		then: 'Du änderst die Namen wie gewohnt auf dem Laufwerk. fileshift ändert dort nichts. Nach der nächsten Prüfung verschwinden behobene Einträge aus der Liste; mit „Jetzt neu prüfen“ geht das sofort.'
	},
	3: {
		label: 'Zugriff bestätigen',
		short: 'Du legst fest, wer am neuen Ort Zugriff hat.',
		why: 'In Teams gibt es keine Rechte auf einzelne Unterordner mehr. Wer im Team oder Kanal ist, sieht alles darin. Deshalb fragen wir einmal bewusst, wer dazugehört.',
		then: 'Die Liste wird gespeichert, sonst nichts. Die IT legt Team und Kanäle zuerst nur mit den Besitzern an. Alle anderen bekommen ihren Zugriff am Tag des Umzugs.'
	},
	4: {
		label: 'Alte Daten und Sonderfälle',
		short: 'Du entscheidest über Dateien, die nicht gut nach Teams passen, und über alte Bestände.',
		why: 'Manche Dateien funktionieren in Teams schlecht, zum Beispiel Datenbanken oder sehr große Dateien. Anderes wird vielleicht gar nicht mehr gebraucht.',
		then: 'Deine Entscheidung wird festgehalten. Verschoben oder gelöscht wird dadurch nichts; löschen kannst nur du selbst auf dem Laufwerk. Bis zum Umzug kannst du jede Entscheidung ändern.'
	},
	5: {
		label: 'Freigeben',
		short: 'Du bestätigst, dass alles stimmt. Danach bereitet die IT den Umzug vor.',
		why: 'Die IT braucht ein klares Zeichen, dass der Bereich so umziehen soll. Ohne Freigabe legt sie nichts an.',
		then: 'Nach der Freigabe sind deine Entscheidungen gesperrt, und die IT legt die Teams an. Du kannst die Freigabe zurücknehmen, solange die IT noch nichts angelegt hat.'
	}
};

/** Begriffe in einfachen Worten. */
export const TERMS: { term: string; meaning: string }[] = [
	{
		term: 'Team',
		meaning:
			'Ein gemeinsamer Ort in Microsoft Teams für eine Gruppe, mit Dateien, Unterhaltungen und Besprechungen.'
	},
	{
		term: 'Kanal',
		meaning: 'Ein Unterbereich im Team für ein Thema. Jeder Kanal hat seinen eigenen Dateiordner.'
	},
	{
		term: 'Privater Kanal',
		meaning: 'Ein Kanal, den nur ausgewählte Personen aus dem Team sehen.'
	},
	{
		term: 'Besitzer',
		meaning: 'Wer ein Team verwaltet: Mitglieder aufnehmen und entfernen, Einstellungen ändern.'
	},
	{
		term: 'Archiv',
		meaning: 'Ein Ablageort zum Nachschlagen für alte Bestände, ohne eigenes Team.'
	},
	{ term: 'Laufwerk', meaning: 'Die bisherige Ablage, die ihr als Netzlaufwerk kennt.' }
];

export interface TimelinePhase {
	key: 'preparation' | 'quiet' | 'cutover' | 'done';
	label: string;
	/** Was in dieser Zeit geschieht */
	what: string;
	/** Was auf dem Laufwerk erlaubt ist */
	allowed: string;
}

export const TIMELINE: TimelinePhase[] = [
	{
		key: 'preparation',
		label: 'Vorbereitung',
		what: 'Du gehst die fünf Schritte durch und gibst frei.',
		allowed: 'Auf dem Laufwerk ist alles wie immer erlaubt, auch Aufräumen und Umbenennen.'
	},
	{
		key: 'quiet',
		label: 'Ruhephase',
		what: 'Die IT kopiert eure Dateien zum ersten Mal an den neuen Ort.',
		allowed: 'Weiterarbeiten ja. Bitte nichts mehr umbenennen, verschieben oder löschen.'
	},
	{
		key: 'cutover',
		label: 'Umzug',
		what: 'Das Laufwerk wird schreibgeschützt, die letzten Änderungen werden nachgezogen, alle bekommen Zugriff in Teams.',
		allowed: 'Ab jetzt arbeitet ihr in Teams. Das Laufwerk lässt sich nur noch lesen.'
	},
	{
		key: 'done',
		label: 'Danach',
		what: 'Die IT prüft, ob alles angekommen ist. Das alte Laufwerk wird später abgeschaltet.',
		allowed: 'Dateien findest du in Teams im Kanal unter „Dateien“.'
	}
];

/** Was nicht nach Teams umzieht, in einfachen Worten. */
export const NOT_MOVING: { title: string; text: string }[] = [
	{
		title: 'Dateien, die Teams nicht annimmt',
		text: 'Einzelne Dateien über 250 GB und Dateien, deren Pfad auch nach dem Kürzen zu lang ist.'
	},
	{
		title: 'Dateien, die in Teams schlecht funktionieren',
		text: 'Zum Beispiel Access-Datenbanken, Outlook-Archive, Programme und sehr große Dateien wie Videos oder Sicherungen.'
	},
	{
		title: 'Alte Bestände',
		text: 'Ordner, in denen seit Jahren fast nichts geändert wurde. Ob sie mitkommen, entscheidest du.'
	},
	{
		title: 'Technische Hilfsdateien',
		text: 'Temporäre Dateien und Systemdateien bleiben automatisch zurück. Sie werden in Teams nicht gebraucht.'
	}
];

/** Was jede Entscheidung in Schritt 4 konkret bedeutet. */
export const DECISION_HELP: { label: string; where: string; when: string }[] = [
	{
		label: 'Zieht mit um',
		where: 'An den neuen Ort in Teams, wie alle anderen Dateien.',
		when: 'Am Tag des Umzugs.'
	},
	{
		label: 'Zieht mit um, danach ist etwas zu tun',
		where: 'An den neuen Ort in Teams.',
		when: 'Nach dem Umzug erinnert dich fileshift, was noch einzurichten ist.'
	},
	{
		label: 'Kommt woanders hin',
		where: 'An einen Ort, den die IT mit dir abstimmt, zum Beispiel ins Postfach.',
		when: 'Die IT meldet sich vor dem Umzug bei dir.'
	},
	{
		label: 'Bleibt auf dem Laufwerk',
		where:
			'In einen eigenen Ordner eures Bereichs auf dem bisherigen Speicher. Du legst fest, wer dort lesen oder ändern darf.',
		when: 'Die IT verschiebt die Dateien am Tag des Umzugs dorthin.'
	},
	{
		label: 'Wird nicht mehr gebraucht',
		where: 'Nirgendwohin: Ihr löscht die Dateien selbst auf dem Laufwerk.',
		when: 'Vor dem Umzug. fileshift und die IT löschen nichts für euch.'
	}
];

export const MAX_HELP_TEXT = 600;
