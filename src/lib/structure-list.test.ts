import { describe, expect, it } from 'vitest';
import type { MappingTarget } from './mapping.ts';
import {
	bulkCount,
	needsDecision,
	placeOf,
	rowState,
	structureGroups,
	type StructureListRow
} from './structure-list.ts';

const target = (t: Partial<MappingTarget> = {}): MappingTarget => ({
	targetKind: 'team',
	teamName: 'Marketing',
	channelName: '',
	channelType: 'standard',
	targetFolder: '',
	...t
});
let n = 0;
const row = (path: string, t: Partial<MappingTarget> = {}, r: Partial<StructureListRow> = {}) =>
	({
		id: `m${++n}`,
		sourcePath: path,
		target: target(t),
		agreed: false,
		locked: false,
		openWish: false,
		wishes: [],
		...r
	}) satisfies StructureListRow;

describe('rowState', () => {
	it('unterscheidet offen, Wunsch, Antwort, bestätigt und in Arbeit', () => {
		expect(rowState(row('a'))).toBe('open');
		expect(rowState(row('a', {}, { openWish: true, wishes: [{ status: 'open' }] }))).toBe('wish');
		expect(rowState(row('a', {}, { wishes: [{ status: 'answered' }] }))).toBe('answered');
		expect(rowState(row('a', {}, { agreed: true, wishes: [{ status: 'answered' }] }))).toBe(
			'agreed'
		);
		expect(rowState(row('a', {}, { agreed: true, locked: true }))).toBe('locked');
	});

	it('zählt für „Alle passen“ nur Zeilen ohne Wunsch und ohne Antwort', () => {
		const rows = [
			row('a'),
			row('b'),
			row('c', {}, { wishes: [{ status: 'answered' }] }),
			row('d', {}, { openWish: true, wishes: [{ status: 'open' }] }),
			row('e', {}, { agreed: true })
		];
		expect(bulkCount(rows)).toBe(2);
		expect(rows.map(rowState).filter(needsDecision)).toHaveLength(3);
	});
});

describe('placeOf', () => {
	it('nennt Kanal, Art und Ordner kurz', () => {
		expect(placeOf(target({ channelName: 'Fotos' }), 'M/F').place).toBe('Kanal „Fotos“');
		expect(placeOf(target(), 'M').place).toBe('Kanal „Allgemein“');
		expect(
			placeOf(target({ channelName: 'Grafik', channelType: 'private', targetFolder: 'Alt' }), 'x')
		).toEqual({
			place: 'Privater Kanal „Grafik“, Ordner „Alt“',
			note: 'Nur ausgewählte Personen aus dem Team.'
		});
		// ohne Kanalnamen ist es „Allgemein“, auch wenn „privat“ gespeichert ist
		expect(placeOf(target({ channelType: 'private' }), 'x').place).toBe('Kanal „Allgemein“');
		expect(placeOf(target({ channelName: 'X', channelType: 'shared' }), 'x').note).toContain(
			'anderen Teams'
		);
		expect(placeOf(target({ targetKind: 'archive', targetFolder: 'Alt' }), 'x').place).toBe(
			'Ordner „Alt“'
		);
		expect(placeOf(target({ targetKind: 'nas' }), 'Marketing/Druck').place).toBe(
			'Eigener Ordner „Druck“'
		);
	});
});

describe('structureGroups', () => {
	it('ordnet Teams, Archive und die Ablage und stellt „Allgemein“ nach vorn', () => {
		const rows = [
			row('Presse/Spiegel', { teamName: 'Presse', channelName: 'Spiegel' }),
			row('Marketing/Altdaten', { targetKind: 'archive', teamName: 'Marketing Archiv' }),
			row('Marketing/Druck', { targetKind: 'nas', teamName: '' }),
			row('Marketing/Kampagnen', { channelName: 'Kampagnen' }),
			row('Marketing', {}),
			row('Presse/Termine', { teamName: ' presse ', channelName: 'Termine' })
		];
		const g = structureGroups(rows, 'Ablage');
		expect(g.map((x) => [x.kind, x.name, x.rows.map((r) => r.row.sourcePath)])).toEqual([
			['team', 'Marketing', ['Marketing', 'Marketing/Kampagnen']],
			['team', 'Presse', ['Presse/Spiegel', 'Presse/Termine']],
			['archive', 'Marketing Archiv', ['Marketing/Altdaten']],
			['share', 'Ablage', ['Marketing/Druck']]
		]);
		expect(g[0].emptyChannels).toEqual([]);
		expect(g[1].emptyChannels).toEqual(['Allgemein']);
		expect(g[2].emptyChannels).toEqual([]);
	});

	it('liefert ohne Zeilen keine Gruppen', () => {
		expect(structureGroups([], 'Ablage')).toEqual([]);
	});
});
