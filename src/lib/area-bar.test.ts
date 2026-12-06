import { describe, expect, it } from 'vitest';
import { LEFT_STEPS, RIGHT_STEPS, TASK_LINK_LABEL, areaBar } from './area-bar.ts';
import { parseDay } from './move.ts';
import { buildChecklist, type ChecklistFacts } from './move-checklist.ts';
import { STATUS_WORDS, areaStatus, type StationInput } from './stations.ts';

const step = (nr: number, ok: boolean) => ({ nr, label: `Schritt ${nr}`, ok, detail: '' });
const station: StationInput = {
	mappings: 2,
	owners: 1,
	ownersReleased: 0,
	steps: [step(1, true), step(2, true), step(3, true), step(4, true)],
	released: true,
	targets: 2,
	targetsReady: 0,
	phase: 'preparation',
	cutoverDate: null,
	openRequests: 0,
	writeLocked: false
};
const facts: ChecklistFacts = {
	phase: 'preparation',
	released: true,
	cutoverDate: null,
	targets: 2,
	targetsReady: 0,
	exported: false,
	confirmed: {},
	writeLocked: false,
	scanAfterLock: false,
	compareClean: null,
	ablageItems: 0,
	ablageDone: false,
	membersPending: null,
	reportsComplete: false,
	reportCheck: null,
	lockedAt: null,
	leftovers: 0,
	doneAt: null,
	purged: false
};
const now = new Date('2027-01-10T08:00:00Z');
const bar = (s: Partial<StationInput>, f: Partial<ChecklistFacts> | null, at = now) => {
	const st = { ...station, ...s };
	const phases = f ? buildChecklist({ ...facts, ...f }, at) : null;
	return areaBar(areaStatus(st, at), { released: st.released, phase: st.phase }, phases);
};
const states = (b: ReturnType<typeof areaBar>) => b.steps.map((s) => s.state);

describe('areaBar', () => {
	it('hat links die vier Schritte des Bereichs und rechts die fünf Phasen', () => {
		const b = bar({}, {});
		expect(b.steps.map((s) => s.label)).toEqual([
			...LEFT_STEPS.map((s) => s.label),
			...RIGHT_STEPS.map((s) => s.label)
		]);
		expect(b.steps.filter((s) => s.half === 'area')).toHaveLength(4);
	});

	it('nutzt rechts dieselben Namen wie die Statuswörter', () => {
		const words = STATUS_WORDS.map((w) => w.label);
		for (const label of ['Bereitstellen', 'Kopieren', 'Umzugstag']) expect(words).toContain(label);
	});

	it('zeigt vor der Freigabe nur den Bereich und dessen nächsten Schritt', () => {
		const b = bar(
			{ released: false, steps: [step(1, true), step(2, false)], targetsReady: 2 },
			{ released: false, targetsReady: 2, cutoverDate: now }
		);
		expect(states(b)).toEqual([
			'done',
			'done',
			'now',
			'later',
			'later',
			'later',
			'later',
			'later',
			'later'
		]);
		expect(b).toMatchObject({ who: 'area', eyebrow: 'Als Nächstes · der Bereich ist dran' });
		expect(b.link).toBeNull();
	});

	it('nimmt nach der Freigabe die erste offene Aufgabe der Checkliste', () => {
		const b = bar({}, {});
		expect(states(b).slice(0, 5)).toEqual(['done', 'done', 'done', 'done', 'now']);
		expect(b.eyebrow).toBe('Nächste Aufgabe · Bereitstellen');
		expect(b.link).toMatchObject({ kind: 'task', phase: 'provide', task: { link: 'teams' } });
		expect(b.linkLabel).toBe(TASK_LINK_LABEL.teams);
	});

	it('führt bei Bestätigungen zur Checkliste statt zu einer anderen Seite', () => {
		const b = bar(
			{ targetsReady: 2, cutoverDate: parseDay('2027-01-20') },
			{ targetsReady: 2, cutoverDate: parseDay('2027-01-20'), exported: true }
		);
		expect(b.link).toMatchObject({
			kind: 'task',
			phase: 'copy',
			task: { key: 'mm_scan', kind: 'confirm' }
		});
		expect(b.linkLabel).toBe('Zur Checkliste');
	});

	it('wartet nach „abgeschlossen“ ruhig bis zum Löschen', () => {
		const done = {
			phase: 'done' as const,
			targetsReady: 2,
			cutoverDate: now,
			doneAt: new Date('2027-01-20T10:00:00Z')
		};
		const b = bar(
			{ phase: 'done', targetsReady: 2, writeLocked: true },
			done,
			new Date('2027-05-01T10:00:00Z')
		);
		expect(b.steps.at(-1)!.state).toBe('wait');
		expect(b).toMatchObject({ who: null, eyebrow: 'Nichts zu tun', link: null });
		expect(b.next).toContain('20.07.2027');
		const purged = bar(
			{ phase: 'done', targetsReady: 2, writeLocked: true },
			{ ...done, purged: true },
			new Date('2027-08-01T10:00:00Z')
		);
		expect(purged.eyebrow).toBe('Fertig');
		expect(states(purged).every((s) => s === 'done')).toBe(true);
	});

	it('schätzt die rechte Hälfte aus dem Stand, wenn keine Checkliste da ist', () => {
		const b = bar({ phase: 'quiet', targetsReady: 2 }, null);
		expect(states(b).slice(4)).toEqual(['done', 'now', 'later', 'later', 'later']);
	});
});
