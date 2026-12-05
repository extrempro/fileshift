/**
 * Stand aller Bereiche einer Person, für die Leiste „Deine Bereiche“ und die Übersicht.
 * Jede Angabe stammt aus den Funktionen der Bereichsansicht; hier wird nur gebündelt.
 */
import { myArea, type MyArea } from '../my-areas.ts';
import { areaChecklist } from './area-release.ts';
import type { AreaMembership } from './auth/access.ts';
import { moveOfArea } from './move.ts';

/**
 * Die Schritte eines Bereichs zu berechnen liest seine Funde. Auf jeder Seite der
 * Bereichsansicht stehen die anderen Bereiche nur als Reiter da: Dafür reicht ein Stand, der
 * höchstens eine halbe Minute alt ist. Der Bereich, in dem jemand gerade arbeitet, kommt immer
 * frisch (`fresh`).
 */
const TTL_MS = 30_000;
const MAX_ENTRIES = 500;
const remembered = new Map<string, { at: number; steps: boolean[] }>();

async function stepsOf(areaId: string): Promise<boolean[]> {
	const hit = remembered.get(areaId);
	if (hit && Date.now() - hit.at < TTL_MS) return hit.steps;
	const steps = (await areaChecklist(areaId)).steps.map((s) => s.ok);
	if (remembered.size >= MAX_ENTRIES) remembered.clear();
	remembered.set(areaId, { at: Date.now(), steps });
	return steps;
}

/** Für Tests: gemerkte Stände vergessen. */
export function forgetMyAreas() {
	remembered.clear();
}

const PARALLEL = 4;

/**
 * Stand je Bereich. `fresh`: der Bereich, dessen Schritte der Aufrufer gerade selbst berechnet
 * hat; sie werden übernommen und gemerkt.
 */
export async function myAreas(
	memberships: AreaMembership[],
	fresh?: { areaId: string; steps: boolean[] }
): Promise<MyArea[]> {
	if (fresh) remembered.set(fresh.areaId, { at: Date.now(), steps: fresh.steps });
	const one = async (m: AreaMembership) => {
		const [steps, move] = await Promise.all([stepsOf(m.areaId), moveOfArea(m.areaId)]);
		return myArea({
			areaId: m.areaId,
			areaName: m.areaName,
			role: m.role,
			steps,
			released: move?.released ?? false,
			dueDate: move?.dueDate ?? null,
			dueFirst: move?.dueFirst ?? null,
			cutoverDate: move?.cutoverDate ?? null
		});
	};
	// Wenige auf einmal: Die Datenbank hat nur wenige Verbindungen
	const out: MyArea[] = [];
	for (let i = 0; i < memberships.length; i += PARALLEL)
		out.push(...(await Promise.all(memberships.slice(i, i + PARALLEL).map(one))));
	return out;
}
