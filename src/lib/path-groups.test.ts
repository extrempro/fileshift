import { describe, expect, it } from 'vitest';
import { groupLongPaths, MIN_NAME, shortenName, type LongPath } from './path-groups.ts';

/** Eintrag unterhalb des zugeordneten Ordners „Finanzen“. */
const item = (rel: string, excess: number): LongPath => ({
	path: `Finanzen/${rel}`,
	relLength: rel.length,
	excess
});

const LONG = 'Jahresabschlussunterlagen und Prüfberichte der Vorjahre';

describe('shortenName', () => {
	it('kürzt an einer Wortgrenze und lässt kein Füllwort am Ende stehen', () => {
		expect(shortenName(LONG, 30)).toBe('Jahresabschlussunterlagen');
		expect(shortenName('Unterlagen Vorjahre alt', 19)).toBe('Unterlagen Vorjahre');
	});
	it('schlägt nichts vor, wenn mitten im Wort geschnitten werden müsste', () => {
		expect(shortenName('Jahresabschlussunterlagen', 12)).toBe('');
	});
	it('schlägt nichts vor, wenn zu wenig übrig bliebe', () => {
		expect(shortenName('Unterlagen', MIN_NAME - 1)).toBe('');
		expect(shortenName('kurz', 10)).toBe('');
	});
});

describe('groupLongPaths', () => {
	it('findet den Ordner, der die meisten Einträge behebt', () => {
		const r = groupLongPaths([
			item(`${LONG}/2019/a.pdf`, 10),
			item(`${LONG}/2020/b.pdf`, 25),
			item(`${LONG}/c.pdf`, 3),
			item('Sonstiges/d.pdf', 4)
		]);
		expect(r.total).toBe(4);
		expect(r.groups).toHaveLength(1);
		expect(r.groups[0]).toMatchObject({
			folder: `Finanzen/${LONG}`,
			parent: 'Finanzen',
			name: LONG,
			fixes: 3,
			helps: 0,
			cut: 25
		});
		expect(r.groups[0].suggestion.length).toBeLessThanOrEqual(LONG.length - 25);
		// „Sonstiges“ lässt sich nicht weit genug kürzen
		expect(r.rest).toBe(1);
	});

	it('zählt den zugeordneten Ordner und alles darüber nicht mit', () => {
		const r = groupLongPaths([
			{ path: 'Ein sehr langer Abteilungsordner/kurz/a.pdf', relLength: 10, excess: 5 }
		]);
		expect(r.groups).toEqual([]);
		expect(r.rest).toBe(1);
	});

	it('kürzt keinen Namen unter die Mindestlänge', () => {
		const r = groupLongPaths([item('Unterlagen/a.pdf', 5)]);
		expect(r.groups).toEqual([]);
		expect(r.rest).toBe(1);
	});

	it('lässt Ordner aufeinander aufbauen, wenn einer allein nicht reicht', () => {
		const a = 'Erster ziemlich langer Ordnername'; // 33 Zeichen, 25 kürzbar
		const b = 'Zweiter ziemlich langer Ordnername'; // 34 Zeichen, 26 kürzbar
		const r = groupLongPaths([item(`${a}/${b}/x.pdf`, 40), item(`${a}/y.pdf`, 5)]);
		// a wird zweimal gekürzt: erst für y, dann zusammen mit b für x
		expect(r.groups.map((g) => [g.name, g.cut, g.fixes, g.helps])).toEqual([
			[a, 14, 2, 0],
			[b, 26, 0, 0]
		]);
		expect(r.rest).toBe(0);
		const tooLong = groupLongPaths([item(`${a}/${b}/x.pdf`, 60), item(`${a}/y.pdf`, 5)]);
		expect(tooLong.groups.map((g) => [g.name, g.cut, g.fixes, g.helps])).toEqual([[a, 25, 1, 1]]);
		expect(tooLong.rest).toBe(1);
		const enough = groupLongPaths([item(`${a}/${b}/x.pdf`, 30), item(`${a}/y.pdf`, 5)]);
		expect(enough.groups.map((g) => [g.name, g.cut, g.fixes, g.helps])).toEqual([
			[a, 5, 1, 0],
			[b, 25, 1, 0]
		]);
		expect(enough.rest).toBe(0);
	});

	it('begrenzt die Zahl der Gruppen', () => {
		const a = 'Erster ziemlich langer Ordnername';
		const b = 'Zweiter ziemlich langer Ordnername';
		const items = [item(`${a}/1.pdf`, 5), item(`${a}/2.pdf`, 6), item(`${b}/3.pdf`, 7)];
		expect(groupLongPaths(items).groups.map((g) => g.fixes)).toEqual([2, 1]);
		const one = groupLongPaths(items, 1);
		expect(one.groups).toHaveLength(1);
		expect(one.rest).toBe(1);
	});

	it('kürzt denselben Ordner weiter, statt einen dritten zu nennen', () => {
		const a = 'A'.repeat(88);
		const b = 'B'.repeat(96);
		const c = 'C'.repeat(60);
		const r = groupLongPaths([item(`${a}/${b}/x.pdf`, 8), item(`${a}/${b}/${c}/y.pdf`, 95)]);
		expect(r.groups).toHaveLength(2);
		expect(r.groups.reduce((n, g) => n + g.cut, 0)).toBe(95);
		expect(r.groups.reduce((n, g) => n + g.fixes, 0)).toBe(2);
		expect(r.rest).toBe(0);
	});

	it('nimmt bei Gleichstand den Ordner weiter oben', () => {
		const top = 'Oberer ziemlich langer Ordner1';
		const sub = 'Unterer ziemlich langer Ordner';
		const r = groupLongPaths([item(`${top}/${sub}/a.pdf`, 5)]);
		expect(r.groups[0].name).toBe(top);
	});

	it('kommt mit einer leeren Liste zurecht', () => {
		expect(groupLongPaths([])).toEqual({ groups: [], rest: 0, total: 0 });
	});

	it('schlägt den zugeordneten Ordner selbst und Ordner darüber nie vor', () => {
		// Zugeordnet ist „Abteilung/Ein sehr langer Name des Ordners“; gezählt wird nur der Teil darunter
		const path = 'Abteilung/Ein sehr langer Name des Ordners/Kurz/datei.txt';
		const r = groupLongPaths([{ path, relLength: 'Kurz/datei.txt'.length, excess: 5 }]);
		expect(r.groups).toEqual([]);
		expect(r.rest).toBe(1);
	});
});
