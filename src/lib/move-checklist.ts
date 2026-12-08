/**
 * Die Umzugs-Checkliste je Bereich: alles, was die IT nach der Freigabe tut, in fünf Phasen.
 * Was fileshift selbst erkennt, hakt es selbst ab; was außerhalb passiert, bestätigt die IT;
 * den Stand des Umzugs schaltet die IT mit einer Aufgabe weiter. Hier steht alles ohne Datenbank.
 */
import { formatDay, type MovePhase } from './move.ts';
import { purgeDueAt } from './purge.ts';

/** Aufgaben, die die IT bestätigt, weil sie außerhalb von fileshift passieren */
export const CONFIRM_KEYS = ['mm_scan', 'first_copy', 'delta_runs', 'last_run', 'cleanup'] as const;
export type ConfirmKey = (typeof CONFIRM_KEYS)[number];
export const isConfirmKey = (v: unknown): v is ConfirmKey =>
	typeof v === 'string' && (CONFIRM_KEYS as readonly string[]).includes(v);

/** Wohin eine Aufgabe führt */
export type TaskLink =
	| 'teams'
	| 'export'
	| 'exportDiff'
	| 'lock'
	| 'scan'
	| 'ablage'
	| 'reports'
	| 'cleanup'
	| 'check'
	| 'purge';

/** auto: fileshift erkennt es · confirm: die IT bestätigt · phase: Stand weiterschalten ·
 * flow: eigene Seite Schritt für Schritt · date: Tag des Umzugs eintragen */
export type TaskKind = 'auto' | 'confirm' | 'phase' | 'flow' | 'date';

export interface ChecklistFacts {
	phase: MovePhase;
	/** Der Bereich ist freigegeben. Vorher kann sich die Zuordnung noch ändern: Die Checkliste
	 * bleibt zu, und „nicht nötig“ entscheidet sie erst danach. */
	released: boolean;
	cutoverDate: Date | null;
	targets: number;
	targetsReady: number;
	exported: boolean;
	confirmed: Partial<Record<ConfirmKey, { at: Date; by: string | null }>>;
	writeLocked: boolean;
	/** Ein Scan ist nach dem Schreibschutz fertig geworden */
	scanAfterLock: boolean;
	/** Seit dem letzten Export ist nichts offen (null: unbekannt, noch nicht so weit) */
	compareClean: boolean | null;
	/** Ordner für die neue Ablage: wie viele, und ist das Verschieben abgeschlossen */
	ablageItems: number;
	ablageDone: boolean;
	/** Mitglieder, die noch nicht freigeschaltet sind (null: unbekannt) */
	membersPending: number | null;
	/** Laut Abgleich ist alles angekommen */
	reportsComplete: boolean;
	/** Jüngste Gegenprobe mit einem Bericht aus Migration Manager */
	reportCheck: { at: Date; clean: boolean } | null;
	/** Seit wann der Schreibschutz steht */
	lockedAt: Date | null;
	/** Einträge der Nacharbeit am Ziel */
	leftovers: number;
	doneAt: Date | null;
	purged: boolean;
}

export interface ChecklistTask {
	key: string;
	title: string;
	text: string;
	kind: TaskKind;
	done: boolean;
	/** Nach dem Erledigen: wann und durch wen, oder warum es nicht nötig war */
	doneNote: string;
	/** Steht noch etwas davor? Dann der Grund; sonst leer */
	blocked: string;
	link: TaskLink | null;
	/** Für kind „phase“: der Stand, auf den die Aufgabe schaltet */
	phase: MovePhase | null;
	/** Für kind „confirm“ */
	confirmKey: ConfirmKey | null;
	/** Darf jetzt erledigt werden (offen, nicht blockiert, nicht erledigt) */
	actionable: boolean;
	/** Vor der Freigabe schon erkannt, zählt aber noch nicht als erledigt (dann steht in
	 * `doneNote`, was erkannt wurde) */
	prepared: boolean;
}

export interface ChecklistPhase {
	key: 'provide' | 'copy' | 'cutover' | 'close' | 'cleanup';
	title: string;
	when: string;
	state: 'done' | 'now' | 'later';
	/** Phase „Aufräumen“: bis wann die alten Ordner stehen bleiben */
	waitingUntil: Date | null;
	tasks: ChecklistTask[];
}

/** Aufgaben, die es nur gibt, wenn etwas nach Teams oder ins Archiv kopiert wird */
const NO_COPY_TASKS = [
	'export',
	'mm_scan',
	'first_copy',
	'delta_runs',
	'compare',
	'last_run',
	'reports'
];

const RANK: Record<MovePhase, number> = { preparation: 0, quiet: 1, cutover: 2, done: 3 };

type Draft = Omit<ChecklistTask, 'blocked' | 'actionable' | 'prepared'> & {
	/** Aufgaben derselben Phase, die vorher erledigt sein müssen, mit dem Grund dafür */
	after?: { keys: string[]; why: string };
};

const when = (d: Date) =>
	`${formatDay(d)}, ${new Date(d).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })}`;

/** Die ganze Checkliste aus dem Stand des Bereichs. */
export function buildChecklist(f: ChecklistFacts, now = new Date()): ChecklistPhase[] {
	const rank = RANK[f.phase];
	const confirmed = (key: ConfirmKey, past: boolean): Pick<Draft, 'done' | 'doneNote'> => {
		const c = f.confirmed[key];
		if (c)
			return { done: true, doneNote: `Bestätigt${c.by ? ` von ${c.by}` : ''} am ${when(c.at)}` };
		return past
			? { done: true, doneNote: 'Erledigt (der Umzug ist schon weiter)' }
			: { done: false, doneNote: '' };
	};
	const auto = (
		done: boolean,
		note = 'Erkannt von fileshift'
	): Pick<Draft, 'done' | 'doneNote'> => ({
		done,
		doneNote: done ? note : ''
	});
	const task = (t: Partial<Draft> & Pick<Draft, 'key' | 'title' | 'text' | 'kind'>): Draft => ({
		done: false,
		doneNote: '',
		link: null,
		phase: null,
		confirmKey: null,
		...t
	});
	const due = purgeDueAt(f.doneAt);
	// Ein Stand nach der Vorbereitung zählt wie freigegeben (er kann mit Grund gesetzt sein)
	const started = f.released || rank >= 1;
	// Für den letzten Lauf zählt nur ein Bericht nach dem Schreibschutz
	const lastCheck =
		f.reportCheck && f.lockedAt && f.reportCheck.at.getTime() > f.lockedAt.getTime()
			? f.reportCheck
			: null;

	const drafts: { key: ChecklistPhase['key']; title: string; when: string; tasks: Draft[] }[] = [
		{
			key: 'provide',
			title: 'Bereitstellen',
			when: 'Direkt nach der Freigabe.',
			tasks: [
				task({
					key: 'teams',
					title: 'Teams, Kanäle und Archive anlegen',
					text:
						f.targets > 0
							? `fileshift legt sie über Microsoft 365 an, ohne Mitglieder: ${f.targetsReady} von ${f.targets} Ordnern haben ihr Ziel.`
							: started
								? 'Der Bereich braucht keine Teams und Archive.'
								: 'Steht nach der Freigabe fest.',
					kind: 'auto',
					link: 'teams',
					...auto(
						(started && f.targets === 0) ||
							(f.targets > 0 && f.targetsReady >= f.targets) ||
							rank >= 1,
						f.targets === 0 ? 'Nicht nötig' : 'Erkannt von fileshift'
					)
				}),
				task({
					key: 'date',
					title: 'Tag des Umzugs eintragen',
					text: 'Ohne Datum geht die erste Kopie nicht.',
					kind: 'date',
					...auto(!!f.cutoverDate, f.cutoverDate ? formatDay(f.cutoverDate) : '')
				})
			]
		},
		{
			key: 'copy',
			title: 'Kopieren',
			when: 'Einige Tage bis Wochen vor dem Tag des Umzugs. Der Bereich arbeitet normal weiter.',
			tasks: [
				task({
					key: 'export',
					title: 'Liste für Migration Manager herunterladen',
					text: 'In Migration Manager unter „Massen-Upload“ hochladen. fileshift merkt sich, was darin steht, und hält die Dateiliste fest; der Scan darf dafür höchstens einen Tag alt sein.',
					kind: 'auto',
					link: 'export',
					...auto(f.exported || rank >= 1)
				}),
				task({
					key: 'mm_scan',
					title: 'Scan-Lauf in Migration Manager',
					text: 'Prüft nur: Erreicht der Agent die Quellen, stimmen Site und Bibliothek?',
					kind: 'confirm',
					confirmKey: 'mm_scan',
					...confirmed('mm_scan', rank >= 1)
				}),
				task({
					key: 'first_copy',
					title: 'Erste Kopie starten und Bericht hochladen',
					text:
						f.reportCheck && !f.reportCheck.clean
							? 'Die Gegenprobe passt nicht: In Migration Manager fehlen Aufgaben, sind doppelt, fremd oder haben ein anderes Ziel. Sieh unter „Berichte“ nach.'
							: 'Sobald die Kopie läuft, die Zusammenfassung aus Migration Manager hochladen. fileshift prüft, ob dort genau die Liste dieses Bereichs angekommen ist.',
					kind: 'auto',
					link: 'check',
					...auto((f.reportCheck?.clean ?? false) || rank >= 1, 'Gegenprobe passt')
				}),
				task({
					key: 'quiet',
					title: 'Stand auf „Ruhephase“ setzen',
					text: 'Ab jetzt kann der Bereich seine Freigabe nicht mehr zurücknehmen.',
					kind: 'phase',
					phase: 'quiet',
					...auto(rank >= 1, 'Stand gesetzt')
				}),
				task({
					key: 'delta_runs',
					title: 'Weitere Läufe bis zum Umzugstag einplanen',
					text: 'Dieselben Aufgaben noch einmal, zum Beispiel jede Nacht. Sie kopieren nur Neues und Geändertes; keine neue Liste nötig.',
					kind: 'confirm',
					confirmKey: 'delta_runs',
					...confirmed('delta_runs', rank >= 2)
				})
			]
		},
		{
			key: 'cutover',
			title: 'Umzugstag',
			when: f.cutoverDate
				? `${formatDay(f.cutoverDate)}. Ab hier schreibt niemand mehr in die alten Ordner.`
				: 'Ab hier schreibt niemand mehr in die alten Ordner.',
			tasks: [
				task({
					key: 'lock',
					title: 'Schreibschutz der alten Ordner',
					text: 'Fünf Schritte mit Skript auf der NAS. Die Seite führt am Ende hierher zurück.',
					kind: 'flow',
					link: 'lock',
					...auto(f.writeLocked || rank >= 3, 'Gesetzt und geprüft')
				}),
				task({
					key: 'cutover',
					title: 'Stand auf „Tag des Umzugs“ setzen',
					text: 'Geht erst, wenn der Schreibschutz geprüft ist.',
					kind: 'phase',
					phase: 'cutover',
					...auto(rank >= 2, 'Stand gesetzt')
				}),
				task({
					key: 'scan',
					title: 'Neuen Scan starten',
					text: 'Nach dem Schreibschutz zeigt er den endgültigen Stand. Abgehakt, wenn ein Scan nach dem Schreibschutz fertig ist.',
					kind: 'auto',
					link: 'scan',
					...auto(f.scanAfterLock || rank >= 3)
				}),
				task({
					key: 'compare',
					title: 'Mit dem Export vergleichen',
					text: 'Neu, anders, weggefallen und neue Ordner ohne Zuordnung. Abgehakt, wenn nichts mehr offen ist; sonst gibt es eine Zusatzliste.',
					kind: 'auto',
					link: 'exportDiff',
					...auto((f.compareClean === true && f.scanAfterLock) || rank >= 3)
				}),
				task({
					key: 'last_run',
					title: 'Letzter Lauf und Bericht hochladen',
					text:
						lastCheck && !lastCheck.clean
							? 'Die Gegenprobe passt nicht. Sieh unter „Berichte“ nach, was in Migration Manager fehlt oder zu viel ist.'
							: 'Alle Aufgaben in Migration Manager noch einmal, dazu die aus der Zusatzliste. Danach die Zusammenfassung hochladen; fileshift prüft sie gegen die Liste.',
					kind: 'auto',
					link: 'check',
					...auto((lastCheck?.clean ?? false) || rank >= 3, 'Gegenprobe passt')
				}),
				task({
					key: 'ablage',
					title: 'Neue Ablage: Ordner verschieben',
					text:
						f.ablageItems > 0
							? `${f.ablageItems} ${f.ablageItems === 1 ? 'Eintrag kommt' : 'Einträge kommen'} in die Ablage außerhalb von Teams. Sieben Schritte mit Skript.`
							: started
								? 'Der Bereich hat nichts für die Ablage außerhalb von Teams.'
								: 'Steht nach der Freigabe fest.',
					kind: 'flow',
					link: 'ablage',
					...auto(
						(started && f.ablageItems === 0) || f.ablageDone || rank >= 3,
						f.ablageItems === 0 ? 'Nicht nötig' : 'Abgeschlossen'
					)
				}),
				task({
					key: 'cleanup',
					title: 'Nacharbeit am Ziel entfernen',
					text:
						f.leftovers > 0
							? `${f.leftovers} ${f.leftovers === 1 ? 'Eintrag liegt' : 'Einträge liegen'} am Ziel, ${f.leftovers === 1 ? 'gehört' : 'gehören'} aber nicht dorthin: mitkopiert oder seit der ersten Kopie gelöscht, umbenannt oder verschoben. Nach dem letzten Lauf entfernen und hier bestätigen.`
							: started
								? 'Am Ziel liegt nichts, was nicht dorthin gehört.'
								: 'Steht nach der Freigabe fest.',
					kind: f.leftovers > 0 ? 'confirm' : 'auto',
					link: f.leftovers > 0 ? 'cleanup' : null,
					// Vorher fehlt in der Liste, was seit der ersten Kopie gelöscht wurde, und der letzte Lauf
					// kopiert Entferntes wieder mit, etwa Ordner für die Ablage
					after: {
						keys: ['scan', 'last_run', 'ablage'],
						why: 'Erst nach dem Scan nach dem Schreibschutz, dem letzten Lauf und der neuen Ablage: Vorher ist die Liste nicht vollständig, und der letzte Lauf kopiert Entferntes wieder mit.'
					},
					confirmKey: f.leftovers > 0 ? 'cleanup' : null,
					...(f.leftovers > 0 ? confirmed('cleanup', rank >= 3) : auto(started, 'Nicht nötig'))
				}),
				task({
					key: 'members',
					title: 'Mitglieder freischalten',
					text:
						f.membersPending === null
							? 'Erst jetzt sehen die Leute ihre Teams.'
							: f.membersPending > 0
								? `Erst jetzt sehen die Leute ihre Teams. Noch offen: ${f.membersPending}.`
								: 'Erst jetzt sehen die Leute ihre Teams.',
					kind: 'auto',
					link: 'teams',
					after: {
						keys: ['cleanup'],
						why: 'Erst nach der Nacharbeit am Ziel: Sonst sehen die Leute, was dort nicht hingehört.'
					},
					...auto(f.membersPending === 0 || rank >= 3)
				})
			]
		},
		{
			key: 'close',
			title: 'Abschließen',
			when: 'In den Tagen nach dem Umzug.',
			tasks: [
				task({
					key: 'reports',
					title: 'Berichte hochladen und Abgleich prüfen',
					text: 'Abgehakt, wenn laut Abgleich alles angekommen ist.',
					kind: 'flow',
					link: 'reports',
					...auto(f.reportsComplete || rank >= 3)
				}),
				task({
					key: 'done',
					title: 'Stand auf „abgeschlossen“ setzen',
					text: 'Ab jetzt laufen sechs Monate, bis die alten Ordner gelöscht werden.',
					kind: 'phase',
					phase: 'done',
					...auto(rank >= 3, f.doneAt ? `Abgeschlossen am ${formatDay(f.doneAt)}` : 'Stand gesetzt')
				})
			]
		},
		{
			key: 'cleanup',
			title: 'Aufräumen',
			when: due
				? `Ab ${formatDay(due)}, sechs Monate nach „abgeschlossen“.`
				: 'Sechs Monate nach „abgeschlossen“.',
			tasks: [
				task({
					key: 'purge',
					title: 'Alte Ordner löschen',
					text: 'Fünf Schritte mit Skript; gelöscht wird nur, was der Schreibschutz gesperrt hat.',
					kind: 'flow',
					link: 'purge',
					...auto(f.purged, 'Gelöscht')
				})
			]
		}
	];

	// Zieht nichts nach Teams um (nur neue Ablage), gibt es nichts zu kopieren und abzugleichen
	if (started && f.targets === 0) {
		for (const p of drafts) {
			p.tasks = p.tasks.map((t) =>
				NO_COPY_TASKS.includes(t.key) && !t.done
					? { ...t, done: true, doneNote: 'Nicht nötig: Nichts zieht nach Teams um.' }
					: t
			);
		}
	}

	// Vor der Freigabe ist keine Phase dran
	let previousDone = started;
	return drafts.map((p) => {
		const before = previousDone;
		const waiting =
			p.key === 'cleanup' && !(rank >= 3 && due && due.getTime() <= now.getTime()) && !f.purged;
		const open = previousDone && !waiting;
		const phaseAt = p.tasks.findIndex((t) => t.kind === 'phase');
		const tasks = p.tasks.map((raw, i): ChecklistTask => {
			// Vor der Freigabe ist nichts erledigt, auch wenn fileshift schon etwas erkennt: Die
			// Zuordnung kann sich noch ändern
			const prepared = !started && raw.done;
			const t = prepared ? { ...raw, done: false } : raw;
			let blocked = '';
			if (!t.done) {
				if (t.kind === 'phase') {
					if (p.tasks.slice(0, i).some((o) => !o.done))
						blocked = 'Erst die Aufgaben darüber erledigen.';
				} else if (phaseAt >= 0 && i > phaseAt && !p.tasks[phaseAt].done) {
					blocked = 'Erst den Stand weiterschalten.';
				} else if (t.after?.keys.some((k) => !p.tasks.find((o) => o.key === k)?.done)) {
					blocked = t.after.why;
				}
			}
			// eslint-disable-next-line @typescript-eslint/no-unused-vars
			const { after, ...rest } = t;
			return { ...rest, blocked, actionable: open && !t.done && !blocked, prepared };
		});
		const allDone = tasks.every((t) => t.done);
		const state: ChecklistPhase['state'] = allDone ? 'done' : open ? 'now' : 'later';
		previousDone = previousDone && allDone;
		return {
			key: p.key,
			title: p.title,
			when: p.when,
			state,
			waitingUntil: p.key === 'cleanup' && waiting && before ? due : null,
			tasks
		};
	});
}
