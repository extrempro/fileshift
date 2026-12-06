import { describe, expect, it } from 'vitest';
import {
	checkReport,
	destinationMatches,
	parseReportCheck,
	reportCheckClean
} from './report-check.ts';

const SITE = 'https://example.sharepoint.com/sites/Finanzen';
const exp = (path: string, folder = 'General') => ({
	source: `\\\\nas-a\\abt\\${path}`,
	site: SITE,
	folder
});

describe('Ziel einer Aufgabe', () => {
	it('vergleicht Site und Ordner, nicht den Namen der Bibliothek', () => {
		expect(destinationMatches(`${SITE}/Shared Documents/General`, SITE, 'General')).toBe(true);
		expect(destinationMatches(`${SITE}/Shared%20Documents/General/`, SITE, 'General')).toBe(true);
		expect(destinationMatches(`${SITE}/Dokumente/general/Alt`, SITE, 'General/Alt')).toBe(true);
		expect(destinationMatches(`${SITE}/Shared Documents`, SITE, '')).toBe(true);
		expect(destinationMatches(`${SITE}/Shared Documents/General`, SITE, 'Anderer Kanal')).toBe(
			false
		);
		expect(destinationMatches(`${SITE}/Shared Documents/General/Unter`, SITE, 'General')).toBe(
			false
		);
		expect(
			destinationMatches(
				'https://example.sharepoint.com/sites/Einkauf/Shared Documents/General',
				SITE,
				'General'
			)
		).toBe(false);
		expect(destinationMatches(`${SITE}2/Shared Documents/General`, SITE, 'General')).toBe(false);
	});
});

describe('Gegenprobe', () => {
	it('passt, wenn genau die Liste angekommen ist', () => {
		const c = checkReport(
			[exp('A'), exp('B', 'General/B')],
			[
				{ source: '\\\\nas-a\\abt\\A', destination: `${SITE}/Shared Documents/General` },
				{ source: '\\\\NAS-A\\abt\\b\\', destination: `${SITE}/Shared Documents/General/B` },
				{
					source: '\\\\nas-a\\abt\\Einkauf',
					destination: 'https://example.sharepoint.com/sites/Einkauf/x'
				}
			],
			['\\\\nas-a\\abt\\Einkauf']
		);
		expect(reportCheckClean(c)).toBe(true);
		expect(c.otherAreas).toBe(1);
	});

	it('findet fehlende, fremde, doppelte Aufgaben und falsche Ziele', () => {
		const c = checkReport(
			[exp('A'), exp('B'), exp('C')],
			[
				{ source: '\\\\nas-a\\abt\\A', destination: `${SITE}/Shared Documents/General` },
				{ source: '\\\\nas-a\\abt\\A', destination: `${SITE}/Shared Documents/General` },
				{ source: '\\\\nas-a\\abt\\B', destination: `${SITE}/Shared Documents/Alt` },
				{ source: '\\\\nas-a\\abt\\Altlast', destination: `${SITE}/Shared Documents/General` }
			],
			[]
		);
		expect(c.missing).toEqual(['\\\\nas-a\\abt\\C']);
		expect(c.duplicates).toEqual(['\\\\nas-a\\abt\\A']);
		expect(c.unknown).toEqual(['\\\\nas-a\\abt\\Altlast']);
		expect(c.wrongTarget).toEqual([
			{
				source: '\\\\nas-a\\abt\\B',
				expected: `${SITE} · General`,
				actual: `${SITE}/Shared Documents/Alt`
			}
		]);
		expect(reportCheckClean(c)).toBe(false);
	});

	it('nimmt ein leeres Ziel im Bericht nicht als falsch', () => {
		expect(
			reportCheckClean(
				checkReport([exp('A')], [{ source: '\\\\nas-a\\abt\\A', destination: '' }], [])
			)
		).toBe(true);
	});

	it('liest eine gespeicherte Gegenprobe robust', () => {
		expect(parseReportCheck(null)).toBeNull();
		expect(parseReportCheck({ missing: ['x', 3], wrongTarget: [{ source: 's' }, 1] })).toEqual({
			missing: ['x'],
			unknown: [],
			duplicates: [],
			wrongTarget: [{ source: 's', expected: '', actual: '' }],
			otherAreas: 0
		});
	});
});
