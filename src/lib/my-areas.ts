/**
 * Mehrere Bereiche einer Person: Stand je Bereich für die Leiste „Deine Bereiche“ und die
 * Übersicht. Reine Funktionen ohne Server-Abhängigkeiten.
 */
import { STEP_HELP, type AreaStep } from './area-help.ts';
import { dueText } from './move.ts';

export interface MyAreaInput {
	areaId: string;
	areaName: string;
	role: string;
	/** Schritte 1 bis 4: erledigt oder nicht */
	steps: boolean[];
	released: boolean;
	dueDate: Date | null;
	dueFirst: Date | null;
	cutoverDate: Date | null;
}

export interface MyArea {
	areaId: string;
	areaName: string;
	role: string;
	/** Erledigte Schritte von fünf; die Freigabe ist der fünfte */
	done: number;
	released: boolean;
	/** Der erste offene Schritt; null, wenn freigegeben */
	next: { nr: AreaStep; label: string } | null;
	due: ReturnType<typeof dueText>;
	dueDate: Date | null;
	cutoverDate: Date | null;
}

export const STEPS_TOTAL = 5;

export function myArea(a: MyAreaInput, today = new Date()): MyArea {
	const done = [...a.steps.slice(0, 4), a.released];
	const first = done.indexOf(false);
	const nr = (first + 1) as AreaStep;
	return {
		areaId: a.areaId,
		areaName: a.areaName,
		role: a.role,
		done: done.filter(Boolean).length,
		released: a.released,
		next: a.released || first < 0 ? null : { nr, label: STEP_HELP[nr].label },
		due: dueText({ dueDate: a.dueDate, dueFirst: a.dueFirst, released: a.released }, today),
		dueDate: a.dueDate,
		cutoverDate: a.cutoverDate
	};
}

const time = (d: Date | null) => (d ? new Date(d).getTime() : Infinity);

/**
 * Reihenfolge der Übersicht: zuerst, wo noch etwas zu tun ist, die nächste Frist vorn (ohne
 * Frist danach); freigegebene Bereiche am Ende. Bei Gleichstand nach Namen.
 */
export function byUrgency(areas: MyArea[]): MyArea[] {
	return [...areas].sort(
		(a, b) =>
			Number(a.released) - Number(b.released) ||
			time(a.dueDate) - time(b.dueDate) ||
			a.areaName.localeCompare(b.areaName, 'de')
	);
}

/** Der Bereich, an dem es als Nächstes weitergeht: der dringendste offene außer `exceptId`. */
export function nextOpenArea(areas: MyArea[], exceptId: string): MyArea | null {
	return byUrgency(areas).find((a) => !a.released && a.areaId !== exceptId) ?? null;
}

/** So viele Reiter zeigt die Leiste höchstens; bei mehr nur offene und der aktuelle. */
export const TABS_MAX = 6;

/**
 * Die Reiter der Leiste, nach Namen (jeder Bereich hat seinen festen Platz). Sind es mehr als
 * `TABS_MAX`, bleiben der aktuelle und die offenen; `hidden` nennt, wie viele fehlen.
 */
export function areaTabs(areas: MyArea[], currentId: string): { tabs: MyArea[]; hidden: number } {
	const sorted = [...areas].sort((a, b) => a.areaName.localeCompare(b.areaName, 'de'));
	if (sorted.length <= TABS_MAX) return { tabs: sorted, hidden: 0 };
	const keep = sorted.filter((a) => a.areaId === currentId || !a.released);
	// Sind auch das zu viele: die dringendsten und der aktuelle
	const urgent = new Set(
		byUrgency(keep)
			.filter((a) => a.areaId !== currentId)
			.slice(0, TABS_MAX - 1)
			.map((a) => a.areaId)
	);
	const tabs = keep.filter((a) => a.areaId === currentId || urgent.has(a.areaId));
	return { tabs, hidden: sorted.length - tabs.length };
}

/** Stand in wenigen Wörtern, für Reiter und Karten. */
export function areaStateText(a: MyArea): string {
	if (a.released) return 'freigegeben';
	return `${a.done} von ${STEPS_TOTAL} Schritten`;
}
