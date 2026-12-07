import { MAX_TARGET_PATH } from './mapping.ts';

// Die Einführung für Verantwortliche („So läuft der Umzug“): Texte aus den echten Zahlen des
// Bereichs. Reine Funktionen, damit Seite und Tests dasselbe rechnen.

export interface IntroFacts {
	/** Ordner des Bereichs (Zeilen der Zuordnung) */
	folders: number;
	/** verschiedene Teams unter den Zielen */
	teams: number;
	/** verschiedene Archive unter den Zielen */
	archives: number;
	/** Ordner, die in die Ablage außerhalb von Teams kommen */
	share: number;
	/** bis zu drei Beispiele „Ordner → Kanal“ für die Grafik */
	examples: { folder: string; channel: string }[];
}

const count = (n: number, one: string, many: string) =>
	`${n === 1 ? 'ein' : n} ${n === 1 ? one : many}`;

/** „kommen in 2 Teams und ein Archiv“ – leer, wenn noch nichts zugeordnet ist. */
export function targetsText(f: IntroFacts): string {
	const parts: string[] = [];
	if (f.teams > 0) parts.push(count(f.teams, 'Team', 'Teams'));
	if (f.archives > 0) parts.push(count(f.archives, 'Archiv', 'Archive'));
	if (f.share > 0) parts.push('die Ablage außerhalb von Teams');
	if (parts.length === 0) return '';
	const list =
		parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} und ${parts.at(-1)}`;
	return `kommen in ${list}`;
}

/** Ganze Tage bis zu einem Datum (heute = 0), nach dem Kalender, nicht nach Stunden. */
export function daysUntil(day: Date, now: Date): number {
	const start = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
	const end = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
	return Math.round((end - start) / 86_400_000);
}

export function daysLeftText(day: Date, now: Date): string {
	const d = daysUntil(day, now);
	if (d < 0) return d === -1 ? 'seit gestern vorbei' : `seit ${-d} Tagen vorbei`;
	if (d === 0) return 'heute';
	return d === 1 ? 'noch 1 Tag' : `noch ${d} Tage`;
}

/**
 * „Was auf dich wartet“: je Schritt 1 bis 4 die offene Zahl mit kurzem Text („8 Einträge
 * bereinigen“), ein fertiger Schritt als erledigt. Ohne Zahl (die IT ist am Zug, oder es gibt
 * noch nichts zu prüfen) steht der Satz aus der Schrittleiste da.
 */
export function waiting(
	steps: {
		nr: number;
		ok: boolean;
		detail: string;
		todo?: { count: number; text: string } | null;
	}[]
): { nr: number; count: number | null; text: string; done: boolean }[] {
	return steps
		.filter((s) => s.nr >= 1 && s.nr <= 4)
		.map((s) =>
			s.ok
				? { nr: s.nr, count: null, text: 'erledigt', done: true }
				: s.todo
					? { nr: s.nr, count: s.todo.count, text: s.todo.text, done: false }
					: { nr: s.nr, count: null, text: s.detail, done: false }
		);
}

export const INTRO_PARTS = [
	'Worum es geht',
	'Teams kurz erklärt',
	'Was Teams nicht kann',
	'Dein Bereich',
	'Was du tust',
	'Was danach passiert',
	'Los geht’s'
] as const;

/** „Teams kurz erklärt“: die Begriffe, die in den Schritten vorkommen. */
export const TEAM_TERMS: { term: string; text: string }[] = [
	{
		term: 'Team',
		text: 'Das Haus eures Bereichs. Wer Mitglied ist, kommt in alle offenen Kanäle.'
	},
	{
		term: 'Kanal',
		text: 'Ein Zimmer im Team mit eigenen Dateien, etwa für ein Thema oder eine Gruppe.'
	},
	{
		term: 'Privater Kanal',
		text: 'Ein abgeschlossenes Zimmer: nur für ausgewählte Personen aus dem Team.'
	},
	{
		term: 'Besitzer und Mitglied',
		text: 'Besitzer verwalten das Team. Mitglieder dürfen alle Dateien öffnen und ändern. „Nur ansehen“ gibt es in Teams nicht.'
	},
	{
		term: 'Archiv',
		text: 'Ein Ablageort zum Nachschlagen für alte Ordner, ohne eigenes Team.'
	},
	{
		term: 'Ablage außerhalb von Teams',
		text: 'Ein eigener Ordner eures Bereichs für das, was nicht gut nach Teams passt.'
	}
];

/**
 * „Was Teams nicht kann“: dieselben Grenzen, die der Scan prüft (Pfadlänge, Zeichen und Namen,
 * Dateigröße, Dateitypen; siehe scan/rules.ts), mit dem Schritt, in dem sie den Bereich betreffen.
 */
export const TEAM_LIMITS: { value: string; title: string; text: string; step: 2 | 3 | 4 }[] = [
	{
		value: String(MAX_TARGET_PATH),
		title: 'Zeichen für den ganzen Weg',
		text: 'Ordnernamen und Dateiname zusammen, ab dem Kanal. Zu lange Wege müsst ihr kürzen.',
		step: 2
	},
	{
		value: '" * : < >',
		title: 'Bestimmte Zeichen und Namen',
		text: 'Auch ? / \\ |, Leerzeichen am Anfang oder Ende und Namen wie CON, PRN oder AUX gehen nicht.',
		step: 2
	},
	{
		value: '250 GB',
		title: 'je Datei höchstens',
		text: 'Größere Dateien nimmt Teams nicht an.',
		step: 4
	},
	{
		value: '.accdb .pst',
		title: 'Dateien, die in Teams schlecht laufen',
		text: 'Access-Datenbanken, Outlook-Archive, OneNote-Dateien, CAD-Zeichnungen und Programme. Ihr entscheidet, ob sie in die Ablage außerhalb von Teams kommen.',
		step: 4
	},
	{
		value: 'je Kanal',
		title: 'Rechte statt je Ordner',
		text: 'Wer einen Kanal öffnen darf, sieht alle Dateien darin. Ordner mit eigenen Rechten werden eigene Kanäle.',
		step: 3
	}
];
