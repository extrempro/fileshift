import { describe, expect, it } from 'vitest';
import {
	deltaCsv,
	diffExport,
	hasChanges,
	parseSnapshotRows,
	type SnapshotRow
} from './export-diff.ts';

const row = (
	source: string,
	folder = 'Allgemein',
	site = 'https://example.sharepoint.com/sites/fin'
): SnapshotRow => ({
	source,
	site,
	library: 'Documents',
	folder,
	sourceName: 'Abteilungen',
	sourcePath: source.split('\\').pop()!
});

describe('Vergleich mit dem Export', () => {
	it('findet neue, geänderte und weggefallene Zeilen', () => {
		const before = [row('\\\\nas-a\\abt\\A'), row('\\\\nas-a\\abt\\B'), row('\\\\nas-a\\abt\\C')];
		const now = [
			row('\\\\nas-a\\abt\\A'),
			row('\\\\nas-a\\abt\\B', 'Allgemein/B'),
			row('\\\\nas-a\\abt\\D')
		];
		const d = diffExport(before, now);
		expect(d.added.map((r) => r.sourcePath)).toEqual(['D']);
		expect(d.changed.map((c) => [c.before.folder, c.after.folder])).toEqual([
			['Allgemein', 'Allgemein/B']
		]);
		expect(d.removed.map((r) => r.sourcePath)).toEqual(['C']);
		expect(hasChanges(d)).toBe(true);
	});

	it('sieht Groß- und Kleinschreibung im Quellpfad als gleich an (Windows)', () => {
		const d = diffExport([row('\\\\nas-a\\abt\\Akten')], [row('\\\\NAS-A\\abt\\akten')]);
		expect(hasChanges(d)).toBe(false);
	});

	it('gibt in der Zusatzliste nur neue und geänderte Zeilen aus', () => {
		const d = diffExport(
			[row('\\\\nas-a\\abt\\B'), row('\\\\nas-a\\abt\\C')],
			[row('\\\\nas-a\\abt\\B', 'Neu'), row('\\\\nas-a\\abt\\D')]
		);
		const lines = deltaCsv(d).trim().split(/\r?\n/);
		expect(lines[0]).toBe('FileSharePath,,,SharePointSite,DocLibrary,DocSubFolder');
		expect(lines).toHaveLength(3);
		expect(lines.join('\n')).toContain('\\\\nas-a\\abt\\D');
		expect(lines.join('\n')).toContain('Neu');
		expect(lines.join('\n')).not.toContain('\\\\nas-a\\abt\\C');
	});

	it('liest gemerkte Zeilen robust', () => {
		expect(parseSnapshotRows(null)).toEqual([]);
		expect(parseSnapshotRows([{ source: 'x' }, { site: 'y' }, 3])).toEqual([
			{ source: 'x', site: '', library: '', folder: '', sourceName: '', sourcePath: '' }
		]);
	});
});
