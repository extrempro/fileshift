import { describe, expect, it } from 'vitest';
import {
	addSample,
	GB,
	historyPoints,
	largest,
	mergeStorageConfig,
	parseStorageForm,
	parseStorageReport,
	storageState,
	moveLight,
	type StorageSample
} from './storage.ts';

const form = (values: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(values)) f.set(k, v);
	return f;
};

describe('Einstellungen', () => {
	it('füllt Fehlendes und Unsinniges mit den Vorgaben', () => {
		expect(mergeStorageConfig(null)).toEqual({ quotaGb: null, reservePercent: 10, auto: true });
		expect(mergeStorageConfig({ quotaGb: 2000, reservePercent: 5, auto: false })).toEqual({
			quotaGb: 2000,
			reservePercent: 5,
			auto: false
		});
		expect(mergeStorageConfig({ quotaGb: -1, reservePercent: 90 })).toMatchObject({
			quotaGb: null,
			reservePercent: 10
		});
	});
	it('prüft das Formular', () => {
		const ok = parseStorageForm(
			form({ quotaGb: '1.500,5'.replace('.', ''), reservePercent: '15', usedGb: '', auto: '1' })
		);
		expect(ok.errors).toEqual({});
		expect(ok.config).toEqual({ quotaGb: 1500.5, reservePercent: 15, auto: true });
		expect(ok.usedGb).toBeNull();
		const bad = parseStorageForm(form({ quotaGb: 'viel', reservePercent: '80', usedGb: '-3' }));
		expect(Object.keys(bad.errors).sort()).toEqual(['quotaGb', 'reservePercent', 'usedGb']);
		expect(bad.config.auto).toBe(false);
	});
});

describe('Bericht von Microsoft', () => {
	const HEAD = 'Report Refresh Date,Site Type,Storage Used (Byte),Report Date,Report Period';
	it('nimmt den jüngsten Tag und die Zeile für alle Sites', () => {
		const csv = [
			'\uFEFF' + HEAD,
			'2026-12-01,All,5000,2026-11-29,7',
			'2026-12-01,All,6000,2026-11-30,7',
			'2026-12-01,Team Site,4000,2026-11-30,7',
			'2026-12-01,Group,2000,2026-11-30,7',
			''
		].join('\r\n');
		expect(parseStorageReport(csv)).toEqual({
			date: '2026-11-30',
			usedBytes: 6000,
			source: 'report'
		});
	});
	it('summiert die Arten, wenn es keine Gesamtzeile gibt', () => {
		const csv = [
			HEAD,
			'2026-12-01,Team Site,4000,2026-11-30,7',
			'2026-12-01,Group,2000,2026-11-30,7'
		].join('\n');
		expect(parseStorageReport(csv)?.usedBytes).toBe(6000);
	});
	it('lehnt Unbrauchbares ab', () => {
		expect(parseStorageReport('')).toBeNull();
		expect(parseStorageReport('a,b\n1,2')).toBeNull();
		expect(parseStorageReport(HEAD + '\nx,All,abc,gestern,7')).toBeNull();
	});
});

describe('Messwerte und Ampel', () => {
	const s = (date: string, usedBytes: number): StorageSample => ({
		date,
		usedBytes,
		source: 'report'
	});
	it('hält je Tag einen Wert und begrenzt die Zahl', () => {
		const list = addSample([s('2026-12-01', 1), s('2026-12-02', 2)], s('2026-12-01', 5));
		expect(list.map((x) => [x.date, x.usedBytes])).toEqual([
			['2026-12-01', 5],
			['2026-12-02', 2]
		]);
		expect(addSample(list, s('2026-12-03', 3), 2).map((x) => x.date)).toEqual([
			'2026-12-02',
			'2026-12-03'
		]);
	});
	it('rechnet frei und Reserve', () => {
		const state = storageState({ quotaGb: 1000, reservePercent: 10, auto: true }, [
			s('2026-12-01', 600 * GB)
		]);
		expect(state.freeBytes).toBe(400 * GB);
		expect(state.reserveBytes).toBe(100 * GB);
		expect(moveLight(state, 250 * GB, 'preparation')).toEqual({ light: 'ok', missingBytes: 0 });
		expect(moveLight(state, 350 * GB, 'preparation')).toEqual({
			light: 'tight',
			missingBytes: 50 * GB
		});
		expect(moveLight(state, 450 * GB, 'preparation')).toEqual({
			light: 'short',
			missingBytes: 150 * GB
		});
		// Nach der Erstkopie steckt der Bereich schon im Verbrauch
		expect(moveLight(state, 450 * GB, 'quiet').light).toBe('unknown');
	});
	it('ist ohne Kontingent oder Messwert unbekannt', () => {
		expect(
			storageState({ quotaGb: null, reservePercent: 10, auto: true }, []).freeBytes
		).toBeNull();
		const noSample = storageState({ quotaGb: 10, reservePercent: 10, auto: true }, []);
		expect(moveLight(noSample, 1, 'preparation').light).toBe('unknown');
	});
	it('rechnet die Punkte der Verlaufskurve', () => {
		expect(historyPoints([s('2026-12-01', 5)], 10)).toEqual([]);
		expect(
			historyPoints([s('2026-12-01', 2), s('2026-12-03', 5), s('2026-12-05', 20)], 10)
		).toEqual([
			{ x: 0, y: 0.1 },
			{ x: 0.5, y: 0.25 },
			{ x: 1, y: 1 }
		]);
		// ohne Kontingent zählt der größte Wert
		expect(historyPoints([s('2026-12-01', 2), s('2026-12-02', 4)], null).map((p) => p.y)).toEqual([
			0.5, 1
		]);
	});
	it('nennt die größten zuerst', () => {
		expect(largest([{ bytes: 1 }, { bytes: 9 }, { bytes: 5 }], 2)).toEqual([
			{ bytes: 9 },
			{ bytes: 5 }
		]);
	});
});
