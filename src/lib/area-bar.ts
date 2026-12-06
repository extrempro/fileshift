/**
 * Die Leiste über den Reitern „Bereich“ und „Umzug“: links, was der Bereich vorbereitet, rechts
 * die fünf Phasen der Umzugs-Checkliste, darunter genau ein nächster Schritt. Die rechte Hälfte
 * und der nächste Schritt nach der Freigabe kommen aus der Checkliste, damit beide nie
 * auseinanderlaufen. Reine Funktionen.
 */
import { formatDay, type MovePhase } from './move.ts';
import type { ChecklistPhase, ChecklistTask } from './move-checklist.ts';
import type { AreaStatus, NextLink } from './stations.ts';

export type BarState = 'done' | 'now' | 'later' | 'wait';

export interface BarStep {
	key: string;
	label: string;
	half: 'area' | 'it';
	state: BarState;
}

export type BarLink =
	| { kind: 'station'; link: NextLink }
	| { kind: 'task'; task: ChecklistTask; phase: ChecklistPhase['key'] }
	| null;

export interface AreaBar {
	steps: BarStep[];
	who: 'it' | 'area' | null;
	/** Kleine Zeile über dem nächsten Schritt */
	eyebrow: string;
	/** Der nächste Schritt in einem Satz */
	next: string;
	detail: string;
	link: BarLink;
	linkLabel: string;
}

export const LEFT_STEPS = [
	{ key: 'folders', label: 'Ordner' },
	{ key: 'owners', label: 'Verantwortliche' },
	{ key: 'agree', label: 'Abstimmung' },
	{ key: 'release', label: 'Freigabe' }
] as const;

export const RIGHT_STEPS: { key: ChecklistPhase['key']; label: string }[] = [
	{ key: 'provide', label: 'Bereitstellen' },
	{ key: 'copy', label: 'Kopieren' },
	{ key: 'cutover', label: 'Umzugstag' },
	{ key: 'close', label: 'Abschließen' },
	{ key: 'cleanup', label: 'Aufräumen' }
];

/** Knopf zu einer Aufgabe der Checkliste */
export const TASK_LINK_LABEL: Record<string, string> = {
	teams: 'Zu „Teams“',
	export: 'Liste herunterladen',
	exportDiff: 'Vergleich öffnen',
	lock: 'Schritt für Schritt öffnen',
	scan: 'Scan starten (Prüfbericht)',
	ablage: 'Schritt für Schritt öffnen',
	reports: 'Berichte öffnen',
	cleanup: 'Nacharbeit öffnen',
	check: 'Zu „Berichte“',
	purge: 'Schritt für Schritt öffnen'
};

const RANK: Record<MovePhase, number> = { preparation: 0, quiet: 1, cutover: 2, done: 3 };

/**
 * Die Leiste eines Bereichs. `phases` ist die Checkliste; ohne sie (etwa in Listen) wird die rechte
 * Hälfte grob aus dem Stand geschätzt.
 */
export function areaBar(
	status: AreaStatus,
	area: { released: boolean; phase: MovePhase },
	phases: ChecklistPhase[] | null
): AreaBar {
	const rank = RANK[area.phase];
	const started = area.released || rank >= 1;
	const left: BarStep[] = LEFT_STEPS.map((s) => {
		const st = status.stations.find((x) => x.key === s.key)?.state ?? 'later';
		return { key: s.key, label: s.label, half: 'area', state: started ? 'done' : st };
	});
	const right: BarStep[] = RIGHT_STEPS.map((s, i) => {
		const p = phases?.find((x) => x.key === s.key);
		let state: BarState;
		// Vor der Freigabe beginnt der Umzug nicht, auch wenn schon etwas angelegt ist
		if (!started) state = 'later';
		else if (p) state = p.waitingUntil ? 'wait' : p.state;
		else state = i < rank ? 'done' : i === rank ? 'now' : 'later';
		return { key: s.key, label: s.label, half: 'it', state };
	});
	const steps = [...left, ...right];

	// Vor der Freigabe: wer dran ist, wie bisher
	if (!started || !phases) {
		return {
			steps,
			who: status.who,
			eyebrow:
				status.who === 'it'
					? 'Als Nächstes · du bist dran'
					: status.who === 'area'
						? 'Als Nächstes · der Bereich ist dran'
						: 'Fertig',
			next: status.next,
			detail: '',
			link: status.link ? { kind: 'station', link: status.link } : null,
			linkLabel: status.linkLabel
		};
	}

	// Danach: die erste Aufgabe der Checkliste, die dran ist
	for (const p of phases) {
		const task = p.tasks.find((t) => t.actionable);
		if (task) {
			return {
				steps,
				who: 'it',
				eyebrow: `Nächste Aufgabe · ${p.title}`,
				next: task.title,
				detail: task.text,
				link: { kind: 'task', task, phase: p.key },
				linkLabel:
					task.link && task.kind !== 'confirm' && task.kind !== 'phase'
						? TASK_LINK_LABEL[task.link]
						: 'Zur Checkliste'
			};
		}
	}
	const waiting = phases.find((p) => p.waitingUntil);
	if (waiting?.waitingUntil) {
		return {
			steps,
			who: null,
			eyebrow: 'Nichts zu tun',
			next: `Die alten Ordner bleiben bis ${formatDay(waiting.waitingUntil)} schreibgeschützt stehen.`,
			detail: 'Dann erinnert fileshift ans Löschen, auch in der Übersicht.',
			link: null,
			linkLabel: ''
		};
	}
	if (phases.every((p) => p.state === 'done')) {
		return {
			steps,
			who: null,
			eyebrow: 'Fertig',
			next: 'Der Bereich ist umgezogen, die alten Ordner sind gelöscht.',
			detail: '',
			link: null,
			linkLabel: ''
		};
	}
	// Etwas ist blockiert, aber nichts ist frei: zur Checkliste
	const blocked = phases.flatMap((p) => p.tasks).find((t) => !t.done && t.blocked);
	return {
		steps,
		who: 'it',
		eyebrow: 'Als Nächstes',
		next: blocked ? `${blocked.title}: ${blocked.blocked}` : 'Sieh in der Checkliste nach.',
		detail: '',
		link: { kind: 'station', link: null },
		linkLabel: 'Zur Checkliste'
	};
}
