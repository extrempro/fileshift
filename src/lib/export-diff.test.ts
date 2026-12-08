import { describe, expect, it } from 'vitest';
import {
	deltaCsv,
	diffExport,
	hasChanges,
	parseSnapshotRows,
	staleTargets,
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

describe('Frühere Ziele', () => {
	const site = 'https://example.sharepoint.com/sites/Finanzen';
	const row = (sourcePath: string, folder: string, at = site): SnapshotRow => ({
		source: `\\\\nas-a\\abt\\${sourcePath}`,
		site: at,
		library: 'Freigegebene Dokumente',
		folder,
		sourceName: 'Abteilungen',
		sourcePath
	});
	const cur = (r: SnapshotRow, target = 'Team Finanzen, Kanal Löhne') => ({ ...r, target });

	it('findet Ziele, die heute keine Zeile mehr haben, einmal je Ziel', () => {
		const first = [row('Finanzen/Löhne', 'General/Löhne'), row('Finanzen/Alt', 'General/Alt')];
		const second = [row('Finanzen/Löhne', 'General/Löhne'), row('Finanzen/Alt', 'General/Alt')];
		const today = [cur(row('Finanzen/Löhne', 'Löhne/Löhne'), 'Privater Kanal Löhne')];
		const stale = staleTargets([first, second], today, []);
		expect(stale).toEqual([
			{
				sourceName: 'Abteilungen',
				sourcePath: 'Finanzen/Löhne',
				site,
				folder: 'General/Löhne',
				now: 'Privater Kanal Löhne',
				conflict: false
			},
			{
				sourceName: 'Abteilungen',
				sourcePath: 'Finanzen/Alt',
				site,
				folder: 'General/Alt',
				now: null,
				conflict: false
			}
		]);
		// Gleiches Ziel wie heute: nichts zu tun (auch in anderer Schreibweise)
		expect(
			staleTargets([first], [cur(row('Finanzen/Löhne', 'general/löhne')), cur(first[1])], [])
		).toEqual([]);
	});

	it('entfernt nie, was das heutige Ziel eines anderen Bereichs berührt', () => {
		// Der Ordner gehört jetzt einem anderen Bereich und behält dort sein Ziel
		const old = [row('Finanzen/Löhne', 'General/Löhne'), row('Finanzen/Alt', 'General/Alt')];
		const stale = staleTargets(
			[old],
			[],
			[],
			[{ site: site.toUpperCase(), folder: 'general/löhne' }]
		);
		expect(stale.map((t) => [t.sourcePath, t.conflict])).toEqual([
			['Finanzen/Löhne', true],
			['Finanzen/Alt', false]
		]);
	});

	it('entfernt nie Kanalordner, ganze Bibliotheken oder was ein heutiges Ziel berührt', () => {
		const old = [
			row('A', 'General'),
			row('B', ''),
			row('C', 'General/Sammel'),
			row('D', 'X', `${site}2`)
		];
		const today = [cur(row('C2', 'General/Sammel/Neu'))];
		const stale = staleTargets([old], today, [{ site, folder: 'General' }]);
		expect(stale.map((t) => [t.sourcePath, t.conflict])).toEqual([
			['A', true],
			['B', true],
			['C', true],
			['D', false]
		]);
	});
});
