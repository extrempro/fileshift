/**
 * Erklärtexte der Bereichsansicht: was geschieht, wie und warum
 * (docs/spec.md, Abschnitt 9). Keine Server-Abhängigkeiten.
 */
import { AREA_RULES, decisionLabel, isAreaRule, shareName } from './findings.ts';

export type AreaStep = 1 | 2 | 3 | 4 | 5;

export interface StepHelp {
	label: string;
	/** Ein Satz für die Übersicht „So läuft der Umzug“ */
	short: string;
	/** Was in diesem Schritt zu tun ist, als Aufforderung */
	task: string;
	/** Woran man erkennt, dass der Schritt fertig ist: „Fertig ist der Schritt, wenn …“ */
	doneWhen: string;
	/** Wozu der Schritt dient */
	why: string;
	/** Was mit der Antwort geschieht */
	then: string;
}

export const STEP_HELP: Record<AreaStep, StepHelp> = {
	1: {
		label: 'Struktur prüfen',
		short: 'Du siehst, wohin jeder eurer Ordner umzieht, und sagst, ob das passt.',
		task: 'Sag für jeden Ordner, ob der neue Ort passt.',
		doneWhen:
			'bei jedem Ordner „Passt“ steht. Hast du eine Änderung gewünscht, antwortet dir die IT hier; danach wählst du „Passt“',
		why: 'Die IT hat vorgeschlagen, wohin eure Ordner kommen. Ob das zu eurer Arbeit passt, wisst nur ihr.',
		then: 'Mit „Passt“ ist der neue Ort abgemacht. Mit „Änderung wünschen“ bekommt die IT deine Nachricht und antwortet dir an derselben Stelle. Umgezogen wird dabei noch nichts.'
	},
	2: {
		label: 'Dateien bereinigen',
		short: 'Du siehst, welche Dateien so nicht umziehen können, und was du dagegen tust.',
		task: 'Benenne auf dem Laufwerk um, was so nicht umziehen kann. Bitte nichts verschieben.',
		doneWhen:
			'kein Eintrag mehr „muss behoben werden“ trägt. Nach dem Umbenennen wählst du „Jetzt neu prüfen“. Einträge mit „Hinweis“ darfst du stehen lassen',
		why: 'Teams nimmt manche Namen nicht an, zum Beispiel sehr lange Namen oder Namen mit bestimmten Zeichen. Solche Dateien würden nach dem Umzug fehlen.',
		then: 'Du änderst die Namen wie gewohnt auf dem Laufwerk; verschoben wird nichts. fileshift ändert dort nichts. Mit „Jetzt neu prüfen“ verschwindet aus der Liste, was behoben ist; sonst geschieht das in der nächsten Nacht.'
	},
	3: {
		label: 'Zugriff bestätigen',
		short: 'Du legst fest, wer am neuen Ort Zugriff hat.',
		task: 'Wähle für jede Person: Besitzer, Mitglied oder kein Zugriff. Dann speichern.',
		doneWhen:
			'für jede Person etwas gewählt und gespeichert ist und es an jedem Ort mindestens einen Besitzer gibt',
		why: 'In Teams gibt es keine eigenen Rechte für einzelne Unterordner mehr. Wer im Team oder Kanal ist, sieht alles darin. Deshalb fragen wir einmal bewusst, wer dazugehört.',
		then: 'Die Liste wird gespeichert, sonst geschieht noch nichts. Die IT legt Team und Kanäle zuerst nur für die Besitzer an. Alle anderen bekommen ihren Zugriff am Tag des Umzugs.'
	},
	4: {
		label: 'Sonderfälle',
		short: 'Du entscheidest über Dateien, die nicht gut nach Teams passen.',
		task: 'Entscheide für jede Gruppe, was mit den Dateien geschehen soll. Dann speichern.',
		doneWhen:
			'jede Gruppe entschieden und gespeichert ist. Kommen Dateien nicht mit nach Teams, legst du ganz unten noch fest, wer sie an ihrem neuen Ort öffnen darf',
		why: 'Manche Dateien lassen sich in Teams schlecht benutzen, zum Beispiel Datenbanken oder sehr große Dateien.',
		then: 'Deine Entscheidung wird festgehalten. Verschoben oder gelöscht wird dadurch nichts. Bis zur Freigabe kannst du jede Entscheidung ändern.'
	},
	5: {
		label: 'Freigeben',
		short: 'Du bestätigst, dass alles stimmt. Danach bereitet die IT den Umzug vor.',
		task: 'Gib den Bereich für den Umzug frei.',
		doneWhen: 'alle Verantwortlichen freigegeben haben',
		why: 'Die IT braucht ein klares Zeichen, dass der Bereich so umziehen soll. Ohne Freigabe legt sie nichts an.',
		then: 'Nach der Freigabe lassen sich deine Entscheidungen nicht mehr ändern, und die IT legt die Teams an. Du kannst die Freigabe zurücknehmen, solange die IT noch nichts angelegt hat. Ändert die IT später noch einen neuen Ort, bittet sie dich um eine neue Freigabe. Als Besitzer siehst du das neue Team schon vor dem Umzug in Teams. Du darfst dich dort umsehen. Arbeite aber noch nicht darin und leg dort nichts ab: Eure Dateien kommen erst mit dem Umzug.'
	}
};

/** Begriffe in einfachen Worten. */
export const TERMS: { term: string; meaning: string }[] = [
	{ term: 'Laufwerk', meaning: 'Die bisherige Ablage, die ihr als Netzlaufwerk kennt.' },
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
		term: 'Mitglied',
		meaning:
			'Wer im Team mitarbeitet. Mitglieder dürfen alle Dateien im Team öffnen und ändern. „Nur ansehen“ gibt es in Teams nicht.'
	},
	{
		term: 'Archiv',
		meaning: 'Ein Ablageort zum Nachschlagen für alte Ordner, ohne eigenes Team.'
	},
	{
		term: 'Freigeben',
		meaning: 'Du sagst der IT: So soll der Bereich umziehen. Erst danach legt die IT die Teams an.'
	},
	{
		term: 'Kopieren',
		meaning:
			'Die Zeit vor dem Umzugstag, in der die IT eure Dateien schon kopiert und Änderungen nachholt. Ihr arbeitet weiter.'
	},
	{
		term: 'Umzugstag',
		meaning:
			'Ab diesem Tag arbeitet ihr in Teams. Auf dem Laufwerk lässt sich dann nichts mehr ändern.'
	}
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
		what: 'Du gehst die fünf Schritte durch und gibst frei. Danach legt die IT die Teams an.',
		// Nur die zugeordneten Ordner tragen die Zuordnung; alles darunter ist vor der Kopie egal
		allowed:
			'Ihr arbeitet wie immer. Nur die Ordner aus Schritt 1 bitte nicht umbenennen oder verschieben.'
	},
	{
		key: 'quiet',
		label: 'Kopieren',
		what: 'Die IT kopiert eure Dateien an den neuen Ort und holt Änderungen bis zum Umzugstag nach.',
		// Die IT räumt am Ziel auf, was seit der ersten Kopie gelöscht oder umbenannt wurde
		allowed:
			'Ihr arbeitet ganz normal weiter, noch nicht in Teams. Nur die Ordner aus Schritt 1 bitte nicht umbenennen oder verschieben.'
	},
	{
		key: 'cutover',
		label: 'Umzugstag',
		what: 'Ab morgens ist das Laufwerk schreibgeschützt. Die IT holt die letzten Änderungen nach, danach bekommen alle ihren Zugriff in Teams.',
		allowed:
			'Sobald die IT fertig ist, arbeitet ihr in Teams. Plant an dem Tag nichts, was nicht warten kann. Auf dem Laufwerk könnt ihr danach noch nachsehen.'
	},
	{
		key: 'done',
		label: 'Danach',
		what: 'Die IT prüft, ob alles angekommen ist. Das alte Laufwerk wird später abgeschaltet.',
		allowed: 'Eure Dateien findest du in Teams im Kanal unter „Dateien“.'
	}
];

/**
 * Für Bereiche, die vor der Dateiliste von der ersten Kopie (0.68.0) kopiert wurden: Dort kann
 * die IT Gelöschtes und Umbenanntes am Ziel nicht aufräumen, also gilt die alte Bitte.
 */
export const QUIET_ALLOWED_WITHOUT_CLEANUP =
	'Ihr arbeitet weiter, noch nicht in Teams. Bitte nichts umbenennen, verschieben oder löschen: Umbenanntes und Verschobenes liegt sonst doppelt in Teams, Gelöschtes ist dort wieder da.';

/** Was nicht nach Teams umzieht, in einfachen Worten. */
export const NOT_MOVING: { title: string; text: string }[] = [
	{
		title: 'Dateien, die Teams nicht annimmt',
		text: 'Einzelne Dateien, die größer als 250 GB sind.'
	},
	{
		title: 'Dateien, die sich in Teams schlecht benutzen lassen',
		text: 'Zum Beispiel Access-Datenbanken, alte E-Mail-Archive aus Outlook, Programme und sehr große Dateien wie Videos oder Sicherungskopien.'
	},
	{
		title: 'Hilfsdateien des Computers',
		text: 'Dateien, die Windows oder der Mac nebenbei selbst anlegen. Sie bleiben von allein zurück; in Teams braucht sie niemand.'
	}
];

/** Was nicht nach Teams umzieht; die neue Ablage trägt den Namen, den die IT eingetragen hat. */
export function notMoving(customShareName = ''): { title: string; text: string }[] {
	return NOT_MOVING.map((n, i) =>
		i === 0 ? { ...n, text: `${n.text} Sie kommen in „${shareName(customShareName)}“.` } : n
	);
}

/** Was jede Entscheidung in Schritt 4 konkret bedeutet. */
export function decisionHelp(
	customShareName = ''
): { label: string; where: string; when: string }[] {
	return [
		{
			label: decisionLabel('move'),
			where: 'An den neuen Ort in Teams, wie alle anderen Dateien.',
			when: 'Am Tag des Umzugs.'
		},
		{
			label: decisionLabel('move_rework'),
			where: 'An den neuen Ort in Teams.',
			when: 'Am Tag des Umzugs. Danach richtet ihr die Dateien am neuen Ort neu ein; die IT hilft, wenn ihr nicht weiterkommt.'
		},
		{
			label: decisionLabel('keep_nas', customShareName),
			where:
				'Nicht nach Teams, sondern in einen eigenen Ordner eures Bereichs auf dem Speicher der IT. Du legst fest, wer die Dateien dort öffnen oder ändern darf.',
			when: 'Die IT verschiebt die Dateien am Tag des Umzugs dorthin.'
		}
	];
}

/** Ein Schritt mit seinem Stand, wie ihn die Bereichsansicht kennt. */
export interface GuideStep {
	ok: boolean;
	detail: string;
}

export interface Guide {
	/** todo: hier ist etwas zu tun · done: erledigt · blocked: geht noch nicht · released: freigegeben */
	state: 'todo' | 'done' | 'blocked' | 'released';
	eyebrow: string;
	title: string;
	text: string;
	/** Stand in Zahlen, zum Beispiel „2 von 5 Ordnern bestätigt“ */
	detail: string;
	/** Wohin es weitergeht; null, wenn es nichts mehr zu tun gibt */
	next: AreaStep | null;
	/** Ob „Weiter“ die Hauptaktion ist (dieser Schritt ist fertig) */
	nextPrimary: boolean;
	prev: AreaStep | null;
}

/** Der erste Schritt, der noch nicht fertig ist; 5, wenn nur noch die Freigabe fehlt. */
export function firstOpenStep(steps: GuideStep[]): AreaStep {
	const i = steps.findIndex((s) => !s.ok);
	return (i < 0 ? 5 : i + 1) as AreaStep;
}

/**
 * Die Führung durch die Schritte: was hier zu tun ist, woran man „fertig“ erkennt
 * und wohin es danach geht. `steps` sind die Schritte 1 bis 4.
 */
export function stepGuide(input: {
	here: AreaStep;
	steps: GuideStep[];
	released: boolean;
	locked: boolean;
	canRelease: boolean;
}): Guide {
	const { here, steps, released, locked, canRelease } = input;
	const target = firstOpenStep(steps);
	const prev = here > 1 ? ((here - 1) as AreaStep) : null;
	const name = (nr: AreaStep) => `Schritt ${nr}: ${STEP_HELP[nr].label}`;

	if (released || locked) {
		return {
			state: 'released',
			eyebrow: `Schritt ${here} von 5`,
			title: released
				? 'Der Bereich ist freigegeben. Du musst jetzt nichts mehr tun.'
				: 'Es fehlen noch Freigaben der anderen Verantwortlichen.',
			text: released
				? 'Die IT bereitet den Umzug vor und meldet sich mit dem Termin. Ändern lässt sich erst wieder etwas, wenn eine verantwortliche Person die Freigabe in Schritt 5 zurücknimmt.'
				: 'Der Bereich gilt erst als freigegeben, wenn alle Verantwortlichen freigegeben haben. Bis dahin lässt sich nichts ändern, außer jemand nimmt seine Freigabe in Schritt 5 zurück.',
			detail: '',
			next: null,
			nextPrimary: false,
			prev
		};
	}

	if (here === 5) {
		if (target === 5) {
			return {
				state: 'todo',
				eyebrow: 'Schritt 5 von 5 · letzter Schritt',
				title: canRelease
					? 'Alles ist vorbereitet. Jetzt kannst du freigeben.'
					: 'Alles ist vorbereitet. Jetzt fehlt nur noch die Freigabe.',
				text: canRelease
					? 'Setz unten den Haken und wähle „Bereich freigeben“. Damit bist du fertig.'
					: 'Freigeben kann nur, wer verantwortlich ist. Sag der verantwortlichen Person Bescheid.',
				detail: '',
				next: null,
				nextPrimary: false,
				prev
			};
		}
		const open = steps
			.map((s, i) => (s.ok ? '' : name((i + 1) as AreaStep)))
			.filter(Boolean)
			.join(' · ');
		return {
			state: 'blocked',
			eyebrow: 'Schritt 5 von 5',
			title: 'Freigeben geht noch nicht.',
			text: `Vorher muss noch fertig werden: ${open}.`,
			detail: '',
			next: target,
			nextPrimary: true,
			prev
		};
	}

	const s = steps[here - 1];
	if (s.ok) {
		return {
			state: 'done',
			eyebrow: `Schritt ${here} von 5 · erledigt`,
			title: 'Dieser Schritt ist erledigt.',
			text:
				target === 5
					? canRelease
						? 'Die Schritte 1 bis 4 sind fertig. Jetzt kannst du den Bereich freigeben.'
						: 'Die Schritte 1 bis 4 sind fertig. Jetzt kann die verantwortliche Person freigeben.'
					: `Offen ist noch ${name(target)}.`,
			detail: s.detail,
			next: target,
			nextPrimary: true,
			prev
		};
	}
	return {
		state: 'todo',
		eyebrow: `Schritt ${here} von 5 · hier ist noch etwas zu tun`,
		title: STEP_HELP[here].task,
		text: `Fertig ist der Schritt, wenn ${STEP_HELP[here].doneWhen}.`,
		detail: s.detail,
		next: (here + 1) as AreaStep,
		nextPrimary: false,
		prev
	};
}

/**
 * Bitte um Hilfe zu einem Schritt: Im Feld `reference` der Rückfrage steht „step:3“,
 * „step:0“ heißt „allgemein“. Bitten zu einer Art von Funden tragen den Namen der Regel.
 */
export const HELP_STEPS = [0, 1, 2, 3, 4, 5] as const;

export function stepReference(step: number): string | null {
	return (HELP_STEPS as readonly number[]).includes(step) ? `step:${step}` : null;
}

/** Die Schrittnummer aus dem Bezug einer Rückfrage; null, wenn es keiner ist. */
export function referenceStep(reference: string | null): number | null {
	const m = /^step:([0-5])$/.exec(reference ?? '');
	return m ? Number(m[1]) : null;
}

export function helpStepLabel(step: number): string {
	return step >= 1 && step <= 5
		? `Schritt ${step}: ${STEP_HELP[step as AreaStep].label}`
		: 'Allgemeine Frage zum Umzug';
}

/** Worum es in einer Bitte um Hilfe geht, aus ihrem Bezug gelesen. */
export function helpReferenceLabel(reference: string | null): string {
	const step = referenceStep(reference);
	if (step !== null) return helpStepLabel(step);
	const rule = reference && isAreaRule(reference) ? AREA_RULES[reference] : undefined;
	return rule ? `${helpStepLabel(2)} – ${rule.title}` : helpStepLabel(0);
}

export const MAX_HELP_TEXT = 600;
