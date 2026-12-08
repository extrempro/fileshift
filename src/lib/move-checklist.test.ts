import { describe, expect, it } from 'vitest';
import { buildChecklist, isConfirmKey, type ChecklistFacts } from './move-checklist.ts';

const base: ChecklistFacts = {
	phase: 'preparation',
	released: true,
	cutoverDate: null,
	targets: 3,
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
const at = new Date('2027-01-10T08:00:00Z');
const task = (f: ChecklistFacts, key: string, now = at) =>
	buildChecklist(f, now)
		.flatMap((p) => p.tasks)
		.find((t) => t.key === key)!;
const states = (f: ChecklistFacts, now = at) => buildChecklist(f, now).map((p) => p.state);

describe('Umzugs-Checkliste', () => {
	it('beginnt mit „Bereitstellen“ und hält die späteren Phasen zu', () => {
		expect(states(base)).toEqual(['now', 'later', 'later', 'later', 'later']);
		expect(task(base, 'teams')).toMatchObject({ done: false, actionable: true, link: 'teams' });
		expect(task(base, 'date')).toMatchObject({ kind: 'date', actionable: true });
		expect(task(base, 'export').actionable).toBe(false);
	});

	it('zählt vor der Freigabe nichts als erledigt, zeigt aber, was schon vorbereitet ist', () => {
		const f = {
			...base,
			released: false,
			targetsReady: 3,
			cutoverDate: new Date('2027-01-15T00:00:00Z')
		};
		const list = buildChecklist(f, at);
		expect(list.map((p) => p.state)).toEqual(['later', 'later', 'later', 'later', 'later']);
		expect(task(f, 'teams')).toMatchObject({ done: false, prepared: true, actionable: false });
		expect(task(f, 'date')).toMatchObject({ done: false, prepared: true });
		expect(task(f, 'date').doneNote).toContain('15.01.2027');
		expect(list.flatMap((p) => p.tasks).filter((t) => t.done)).toHaveLength(0);
		// Nach der Freigabe zählt es sofort
		expect(task({ ...f, released: true }, 'teams')).toMatchObject({ done: true, prepared: false });
	});

	it('hakt ab, was fileshift erkennt, und öffnet die nächste Phase', () => {
		const f = { ...base, targetsReady: 3, cutoverDate: new Date('2027-01-15T00:00:00Z') };
		expect(states(f)).toEqual(['done', 'now', 'later', 'later', 'later']);
		expect(task(f, 'date').doneNote).toContain('15.01.2027');
		// Der Stand ist erst frei, wenn die Aufgaben darüber erledigt sind
		expect(task(f, 'quiet')).toMatchObject({
			actionable: false,
			blocked: 'Erst die Aufgaben darüber erledigen.'
		});
		expect(task(f, 'delta_runs').blocked).toBe('Erst den Stand weiterschalten.');
		const g = {
			...f,
			exported: true,
			confirmed: { mm_scan: { at, by: 'Ina Beispiel' } },
			reportCheck: { at, clean: true }
		};
		expect(task(g, 'mm_scan').doneNote).toMatch(/^Bestätigt von Ina Beispiel am /);
		expect(task(g, 'quiet')).toMatchObject({ actionable: true, phase: 'quiet', blocked: '' });
	});

	it('zählt Aufgaben vergangener Phasen als erledigt', () => {
		const f = { ...base, phase: 'cutover' as const, targetsReady: 3, cutoverDate: at };
		const list = buildChecklist(f, at);
		expect(list[1].tasks.every((t) => t.done)).toBe(true);
		expect(task(f, 'mm_scan').doneNote).toBe('Erledigt (der Umzug ist schon weiter)');
		expect(list[2].state).toBe('now');
		// Am Umzugstag: ohne Scan nach dem Schreibschutz kein Haken beim Vergleich
		expect(task({ ...f, compareClean: true }, 'compare').done).toBe(false);
		expect(task({ ...f, compareClean: true, scanAfterLock: true }, 'compare').done).toBe(true);
	});

	it('bleibt vor der Freigabe zu und entscheidet „nicht nötig“ erst danach', () => {
		const f = { ...base, released: false, targets: 0, cutoverDate: at };
		expect(states(f)).toEqual(['later', 'later', 'later', 'later', 'later']);
		expect(task(f, 'teams')).toMatchObject({ done: false, actionable: false });
		expect(task(f, 'ablage').done).toBe(false);
		expect(task(f, 'cleanup').done).toBe(false);
		// Was schon feststeht, ist vorbereitet, zählt aber noch nicht
		expect(task(f, 'date')).toMatchObject({ done: false, prepared: true });
		// Mit Freigabe öffnet sich die erste Phase, und „nicht nötig“ gilt
		expect(task({ ...f, released: true }, 'teams')).toMatchObject({
			done: true,
			doneNote: 'Nicht nötig'
		});
		expect(states({ ...f, released: true })[0]).toBe('done');
	});

	it('überspringt, was nicht nötig ist', () => {
		const f = { ...base, phase: 'cutover' as const, targets: 0, cutoverDate: at };
		expect(task(f, 'teams').doneNote).toBe('Nicht nötig');
		expect(task(f, 'ablage')).toMatchObject({ done: true, doneNote: 'Nicht nötig' });
		expect(task({ ...f, ablageItems: 4 }, 'ablage')).toMatchObject({ done: false, kind: 'flow' });
		expect(task(f, 'cleanup')).toMatchObject({ done: true, kind: 'auto' });
		expect(task({ ...f, leftovers: 2 }, 'cleanup')).toMatchObject({
			done: false,
			kind: 'confirm',
			confirmKey: 'cleanup'
		});
		expect(task({ ...f, membersPending: 0 }, 'members').done).toBe(true);
		expect(task({ ...f, membersPending: 5 }, 'members').text).toContain('Noch offen: 5');
	});

	it('öffnet „Aufräumen“ erst sechs Monate nach „abgeschlossen“', () => {
		const f = {
			...base,
			phase: 'done' as const,
			targetsReady: 3,
			cutoverDate: at,
			doneAt: new Date('2027-01-20T10:00:00Z')
		};
		const before = buildChecklist(f, new Date('2027-05-01T10:00:00Z'));
		expect(before.map((p) => p.state)).toEqual(['done', 'done', 'done', 'done', 'later']);
		expect(before[4].waitingUntil?.toISOString()).toBe('2027-07-20T10:00:00.000Z');
		const after = buildChecklist(f, new Date('2027-08-01T10:00:00Z'));
		expect(after[4].state).toBe('now');
		expect(after[4].tasks[0]).toMatchObject({ key: 'purge', actionable: true });
		expect(
			buildChecklist({ ...f, purged: true }, after ? new Date('2027-08-01T10:00:00Z') : at)[4].state
		).toBe('done');
	});

	it('hakt Kopie und letzten Lauf erst ab, wenn die Gegenprobe passt', () => {
		const copy = { ...base, targetsReady: 3, cutoverDate: at, exported: true };
		expect(task(copy, 'first_copy')).toMatchObject({ done: false, kind: 'auto', link: 'check' });
		expect(task({ ...copy, reportCheck: { at, clean: false } }, 'first_copy').text).toContain(
			'passt nicht'
		);
		expect(task({ ...copy, reportCheck: { at, clean: true } }, 'first_copy').done).toBe(true);
		const day = { ...copy, phase: 'cutover' as const, writeLocked: true, lockedAt: at };
		// Ein Bericht von vor dem Schreibschutz zählt für den letzten Lauf nicht
		expect(
			task({ ...day, reportCheck: { at: new Date(at.getTime() - 1000), clean: true } }, 'last_run')
				.done
		).toBe(false);
		expect(
			task({ ...day, reportCheck: { at: new Date(at.getTime() + 1000), clean: true } }, 'last_run')
				.done
		).toBe(true);
		expect(
			task({ ...day, reportCheck: { at: new Date(at.getTime() + 1000), clean: false } }, 'last_run')
				.text
		).toContain('passt nicht');
	});

	it('kennt nur die festen Aufgaben zum Bestätigen', () => {
		expect(isConfirmKey('last_run')).toBe(true);
		expect(isConfirmKey('lock')).toBe(false);
		expect(isConfirmKey('constructor')).toBe(false);
	});

	it('hält am Umzugstag die Reihenfolge: letzter Lauf und Ablage, Nacharbeit, Mitglieder', () => {
		const lockedAt = new Date('2027-01-15T06:00:00Z');
		const f: ChecklistFacts = {
			...base,
			phase: 'cutover',
			targetsReady: 3,
			cutoverDate: new Date('2027-01-15T00:00:00Z'),
			exported: true,
			writeLocked: true,
			lockedAt,
			scanAfterLock: true,
			compareClean: true,
			ablageItems: 1,
			leftovers: 4,
			membersPending: 7
		};
		expect(task(f, 'cleanup')).toMatchObject({ actionable: false });
		expect(task(f, 'cleanup').blocked).toContain('letzten Lauf');
		expect(task(f, 'members').blocked).toContain('Nacharbeit');
		const ran = { ...f, reportCheck: { at: new Date('2027-01-15T12:00:00Z'), clean: true } };
		// Der Bericht allein reicht nicht, die Ablage fehlt noch
		expect(task(ran, 'cleanup').actionable).toBe(false);
		const moved = { ...ran, ablageDone: true };
		expect(task(moved, 'cleanup')).toMatchObject({ actionable: true, blocked: '' });
		expect(task(moved, 'members').actionable).toBe(false);
		const cleaned = { ...moved, confirmed: { cleanup: { at: at, by: 'Ina Beispiel' } } };
		expect(task(cleaned, 'members')).toMatchObject({ actionable: true, blocked: '' });
		// Nichts zu entfernen: Die Mitglieder warten nicht
		expect(task({ ...moved, leftovers: 0 }, 'members').blocked).toBe('');
	});

	it('braucht ohne Ziel in Teams weder Export noch Läufe noch Abgleich', () => {
		const f: ChecklistFacts = {
			...base,
			targets: 0,
			cutoverDate: new Date('2027-01-15T00:00:00Z'),
			ablageItems: 2
		};
		for (const key of [
			'export',
			'mm_scan',
			'first_copy',
			'delta_runs',
			'compare',
			'last_run',
			'reports'
		])
			expect(task(f, key)).toMatchObject({
				done: true,
				doneNote: 'Nicht nötig: Nichts zieht nach Teams um.'
			});
		expect(states(f)).toEqual(['done', 'now', 'later', 'later', 'later']);
		expect(task(f, 'quiet').actionable).toBe(true);
		expect(task(f, 'ablage').done).toBe(false);
		// Vor der Freigabe steht es noch nicht fest
		expect(task({ ...f, released: false }, 'export').done).toBe(false);
	});
});
