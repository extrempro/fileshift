import { describe, expect, it } from 'vitest';
import {
	areaStateText,
	areaTabs,
	byUrgency,
	myArea,
	nextOpenArea,
	type MyAreaInput
} from './my-areas.ts';

const today = new Date('2026-12-05T10:00:00Z');
const input = (name: string, over: Partial<MyAreaInput> = {}): MyAreaInput => ({
	areaId: name.toLowerCase(),
	areaName: name,
	role: 'owner',
	steps: [true, false, false, false],
	released: false,
	dueDate: null,
	dueFirst: null,
	cutoverDate: null,
	...over
});
const area = (name: string, over: Partial<MyAreaInput> = {}) => myArea(input(name, over), today);

describe('Mehrere Bereiche', () => {
	it('nennt Stand und nächsten Schritt', () => {
		const a = area('Finanzen', { dueDate: new Date('2026-12-08T00:00:00Z') });
		expect(a).toMatchObject({
			done: 1,
			released: false,
			next: { nr: 2, label: 'Dateien bereinigen' }
		});
		expect(a.due.kind).toBe('soon');
		expect(areaStateText(a)).toBe('1 von 5 Schritten');
		// Alle vier Schritte fertig: Es fehlt die Freigabe
		expect(area('X', { steps: [true, true, true, true] }).next).toEqual({
			nr: 5,
			label: 'Freigeben'
		});
		const done = area('Lager', { steps: [true, true, true, true], released: true });
		expect(done).toMatchObject({ done: 5, next: null });
		expect(areaStateText(done)).toBe('freigegeben');
	});

	it('ordnet nach Dringlichkeit: offene zuerst, nächste Frist vorn, freigegebene am Ende', () => {
		const list = [
			area('Lager', { released: true, steps: [true, true, true, true] }),
			area('Technik'),
			area('Finanzen', { dueDate: new Date('2026-12-20T00:00:00Z') }),
			area('Einkauf', { dueDate: new Date('2026-12-08T00:00:00Z') })
		];
		expect(byUrgency(list).map((a) => a.areaName)).toEqual([
			'Einkauf',
			'Finanzen',
			'Technik',
			'Lager'
		]);
		expect(nextOpenArea(list, 'einkauf')?.areaName).toBe('Finanzen');
		expect(nextOpenArea([list[0]], 'x')).toBeNull();
	});

	it('zeigt bei wenigen Bereichen alle Reiter nach Namen', () => {
		const list = [area('Technik'), area('Einkauf'), area('Lager', { released: true })];
		expect(areaTabs(list, 'technik')).toEqual({
			tabs: [list[1], list[2], list[0]],
			hidden: 0
		});
	});

	it('lässt bei vielen Bereichen die freigegebenen weg, nie den aktuellen', () => {
		const list = [
			...['A', 'B', 'C', 'D'].map((n) => area(n, { released: true })),
			...['E', 'F', 'G'].map((n) => area(n))
		];
		const { tabs, hidden } = areaTabs(list, 'a');
		expect(tabs.map((a) => a.areaName)).toEqual(['A', 'E', 'F', 'G']);
		expect(hidden).toBe(3);
		// Mehr offene als Platz: der aktuelle und die dringendsten
		const many = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((n, i) =>
			area(n, { dueDate: new Date(Date.UTC(2026, 11, 30 - i)) })
		);
		const cut = areaTabs(many, 'a');
		expect(cut.tabs.map((a) => a.areaName)).toEqual(['A', 'D', 'E', 'F', 'G', 'H']);
		expect(cut.hidden).toBe(2);
	});
});
