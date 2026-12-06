/**
 * Die acht Stationen eines Bereichs auf dem Weg nach Teams, sein Status in einem Wort und
 * was als Nächstes zu tun ist. Dieselben Wörter gelten überall in der IT-Ansicht.
 * Reine Funktionen ohne Server-Abhängigkeiten.
 */
import type { ChipKind } from './icons.ts';
import { formatDay, type MovePhase } from './move.ts';
import { purgeDueAt } from './purge.ts';

export type StationKey =
	'folders' | 'owners' | 'agree' | 'release' | 'teams' | 'copy' | 'cutover' | 'done';

export const STATIONS: { key: StationKey; label: string; who: 'it' | 'area' }[] = [
	{ key: 'folders', label: 'Ordner zugeordnet', who: 'it' },
	{ key: 'owners', label: 'Verantwortliche eingetragen', who: 'it' },
	{ key: 'agree', label: 'Bereich stimmt ab', who: 'area' },
	{ key: 'release', label: 'Freigegeben', who: 'area' },
	{ key: 'teams', label: 'Teams angelegt', who: 'it' },
	{ key: 'copy', label: 'Erste Kopie', who: 'it' },
	{ key: 'cutover', label: 'Umgezogen', who: 'it' },
	{ key: 'done', label: 'Abgeschlossen', who: 'it' }
];

/** Der Status eines Bereichs in einem Wort; die Reihenfolge ist die der Stationen. */
export const STATUS_WORDS = [
	{
		key: 'folders',
		label: 'Ordner fehlen',
		meaning: 'Dem Bereich ist noch kein Ordner zugeordnet.'
	},
	{
		key: 'owners',
		label: 'Verantwortliche fehlen',
		meaning: 'Niemand ist als verantwortlich eingetragen.'
	},
	{
		key: 'agree',
		label: 'in Abstimmung',
		meaning: 'Der Bereich arbeitet an seinen Schritten 1 bis 4.'
	},
	{
		key: 'release',
		label: 'wartet auf Freigabe',
		meaning: 'Die Schritte sind fertig; die Freigabe fehlt noch.'
	},
	{
		key: 'teams',
		label: 'Teams anlegen',
		meaning: 'Freigegeben. Die IT legt Teams, Kanäle und Archive an.'
	},
	{
		key: 'copy',
		label: 'bereit zum Kopieren',
		meaning: 'Alles steht. Termin festlegen und die erste Kopie starten.'
	},
	{
		key: 'cutover',
		label: 'Ruhephase',
		meaning: 'Die erste Kopie läuft oder ist fertig; der Tag des Umzugs steht bevor.'
	},
	{
		key: 'done',
		label: 'Tag des Umzugs',
		meaning: 'Letzter Lauf, Zugriffe freischalten, Berichte prüfen.'
	},
	{ key: 'finished', label: 'abgeschlossen', meaning: 'Der Bereich ist umgezogen.' }
] as const;

export interface StationInput {
	mappings: number;
	owners: number;
	ownersReleased: number;
	/** Schritte 1 bis 4 der Bereichsansicht */
	steps: { nr: number; label: string; ok: boolean; detail: string }[];
	released: boolean;
	/** Ordner, die ein Team oder Archiv brauchen, und wie viele davon schon angelegt sind */
	targets: number;
	targetsReady: number;
	phase: MovePhase;
	cutoverDate: Date | null;
	/** Offene Rückfragen des Bereichs an die IT */
	openRequests: number;
	/** Der Schreibschutz der alten Ordner ist gesetzt und geprüft */
	writeLocked: boolean;
	/** Seit wann der Stand „abgeschlossen“ ist */
	doneAt?: Date | null;
	/** Die alten Ordner sind gelöscht */
	purged?: boolean;
}

export type NextLink =
	| 'setup'
	| 'people'
	| 'requests'
	| 'teams'
	| 'dates'
	| 'export'
	| 'lock'
	| 'reports'
	| 'purge'
	| null;

export interface AreaStatus {
	stations: { key: StationKey; label: string; state: 'done' | 'now' | 'later' }[];
	/** Die Station, an der der Bereich steht; null, wenn alles erledigt ist */
	current: StationKey | null;
	/** Status in einem Wort */
	word: string;
	chip: ChipKind;
	/** Wer als Nächstes dran ist */
	who: 'it' | 'area' | null;
	/** Was als Nächstes zu tun ist, in einem Satz */
	next: string;
	link: NextLink;
	linkLabel: string;
}

const PHASE_RANK: Record<MovePhase, number> = { preparation: 0, quiet: 1, cutover: 2, done: 3 };

export function areaStatus(a: StationInput, now = new Date()): AreaStatus {
	const rank = PHASE_RANK[a.phase];
	const stepsDone = a.steps.length > 0 && a.steps.every((s) => s.ok);
	const done: Record<StationKey, boolean> = {
		folders: a.mappings > 0,
		owners: a.owners > 0,
		agree: stepsDone,
		release: a.released,
		teams: a.released && a.targetsReady >= a.targets,
		copy: rank >= 1,
		cutover: rank >= 2,
		done: rank >= 3
	};
	// Die erste offene Station zählt; spätere gelten erst, wenn alles davor erledigt ist
	const current = STATIONS.find((s) => !done[s.key])?.key ?? null;
	const index = current ? STATIONS.findIndex((s) => s.key === current) : STATIONS.length;
	const stations = STATIONS.map((s, i) => ({
		key: s.key,
		label: s.label,
		state: i < index ? ('done' as const) : i === index ? ('now' as const) : ('later' as const)
	}));
	const base = { stations, current };
	const word = (key: (typeof STATUS_WORDS)[number]['key']) =>
		STATUS_WORDS.find((w) => w.key === key)!.label;

	// Sechs Monate nach „abgeschlossen“ geht die Erinnerung vor, auch wenn eine frühere Station
	// übersprungen wurde (Stand mit Grund gesetzt): Sonst ginge sie unter
	const due = a.phase === 'done' ? purgeDueAt(a.doneAt ?? null) : null;
	if (!a.purged && due && due.getTime() <= now.getTime())
		return {
			...base,
			word: word('finished'),
			chip: 'wait',
			who: 'it',
			next: `Die sechs Monate sind um (seit ${formatDay(due)}): Lösch die alten Ordner des Bereichs auf der NAS.`,
			link: 'purge',
			linkLabel: 'Alte Ordner löschen'
		};

	switch (current) {
		case 'folders':
			return {
				...base,
				word: word('folders'),
				chip: 'stop',
				who: 'it',
				next: 'Ordne dem Bereich im Ordnerbaum Ordner zu.',
				link: 'setup',
				linkLabel: 'Ordner zuordnen'
			};
		case 'owners':
			return {
				...base,
				word: word('owners'),
				chip: 'stop',
				who: 'it',
				next: 'Trag ein, wer für den Bereich verantwortlich ist. Erst dann kann er abstimmen.',
				link: 'people',
				linkLabel: 'Verantwortliche eintragen'
			};
		case 'agree': {
			// Eine offene Rückfrage hält den Bereich auf: Dann ist die IT dran
			if (a.openRequests > 0) {
				return {
					...base,
					word: word('agree'),
					chip: 'wait',
					who: 'it',
					next: `${a.openRequests} ${a.openRequests === 1 ? 'Rückfrage des Bereichs wartet' : 'Rückfragen des Bereichs warten'} auf deine Antwort.`,
					link: 'requests',
					linkLabel: 'Rückfragen ansehen'
				};
			}
			const open = a.steps.find((s) => !s.ok);
			return {
				...base,
				word: word('agree'),
				chip: 'work',
				who: 'area',
				next: open
					? `Der Bereich ist bei Schritt ${open.nr} „${open.label}“: ${open.detail}`
					: 'Der Bereich arbeitet an seinen Schritten.',
				link: null,
				linkLabel: ''
			};
		}
		case 'release':
			return {
				...base,
				word: word('release'),
				chip: 'wait',
				who: 'area',
				next:
					a.owners > 1
						? `Die Schritte sind fertig. Freigegeben haben ${a.ownersReleased} von ${a.owners} Verantwortlichen.`
						: 'Die Schritte sind fertig. Die Freigabe durch die verantwortliche Person fehlt noch.',
				link: null,
				linkLabel: ''
			};
		case 'teams':
			return {
				...base,
				word: word('teams'),
				chip: 'open',
				who: 'it',
				next: `Leg Teams, Kanäle und Archive an: ${a.targetsReady} von ${a.targets} Ordnern haben ihr Ziel.`,
				link: 'teams',
				linkLabel: 'Teams anlegen'
			};
		case 'copy':
			return a.cutoverDate
				? {
						...base,
						word: word('copy'),
						chip: 'open',
						who: 'it',
						next: `Lade die Liste für Migration Manager herunter, starte die erste Kopie und setz den Stand auf „Ruhephase“. Tag des Umzugs: ${formatDay(a.cutoverDate)}.`,
						link: 'export',
						linkLabel: 'Liste für Migration Manager'
					}
				: {
						...base,
						word: word('copy'),
						chip: 'open',
						who: 'it',
						next: 'Leg den Tag des Umzugs fest. Danach kann die erste Kopie laufen.',
						link: 'dates',
						linkLabel: 'Tag des Umzugs eintragen'
					};
		case 'cutover':
			if (!a.writeLocked)
				return {
					...base,
					word: word('cutover'),
					chip: 'wait',
					who: 'it',
					next: `Am Tag des Umzugs (${formatDay(a.cutoverDate)}) zuerst: Schreibschutz der alten Ordner setzen und prüfen. Erst danach lässt sich der Stand auf „Tag des Umzugs“ setzen.`,
					link: 'lock',
					linkLabel: 'Schreibschutz setzen'
				};
			return {
				...base,
				word: word('cutover'),
				chip: 'wait',
				who: 'it',
				next: 'Der Schreibschutz steht. Setz den Stand auf „Tag des Umzugs“, dann: neu scannen, auf der Exportseite mit dem Export vergleichen (Zusatzliste), letzter Lauf, neue Ablage verschieben, Mitglieder freischalten.',
				link: 'dates',
				linkLabel: 'Stand setzen'
			};
		case 'done':
			return {
				...base,
				word: word('done'),
				chip: 'work',
				who: 'it',
				next: 'Lade die Berichte aus Migration Manager hoch und prüfe den Abgleich. Ist alles angekommen, setz den Stand auf „abgeschlossen“.',
				link: 'reports',
				linkLabel: 'Berichte und Abgleich'
			};
		default:
			return {
				...base,
				word: word('finished'),
				chip: 'done',
				who: null,
				next: a.purged
					? 'Der Bereich ist umgezogen, die alten Ordner sind gelöscht. Hier ist nichts mehr zu tun.'
					: due
						? `Der Bereich ist umgezogen. Die alten Ordner bleiben bis ${formatDay(due)} schreibgeschützt stehen; dann erinnert fileshift ans Löschen.`
						: 'Der Bereich ist umgezogen. Hier ist nichts mehr zu tun.',
				link: null,
				linkLabel: ''
			};
	}
}

export type WorkFilter = 'all' | 'it' | 'area' | 'overdue';

export const WORK_FILTERS: { key: WorkFilter; label: string }[] = [
	{ key: 'all', label: 'Alle' },
	{ key: 'it', label: 'Liegt bei mir' },
	{ key: 'area', label: 'Wartet auf den Bereich' },
	{ key: 'overdue', label: 'Überfällig' }
];

export const isWorkFilter = (v: unknown): v is WorkFilter =>
	typeof v === 'string' && WORK_FILTERS.some((f) => f.key === v);

/** Passt ein Bereich zum Filter? `overdue`: Frist überschritten und noch nicht freigegeben. */
export function matchesFilter(
	filter: WorkFilter,
	row: { who: 'it' | 'area' | null; overdue: boolean }
): boolean {
	if (filter === 'all') return true;
	if (filter === 'overdue') return row.overdue;
	return row.who === filter;
}
