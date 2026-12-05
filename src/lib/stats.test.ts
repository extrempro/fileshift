import { describe, expect, it } from 'vitest';
import {
	ownSizes,
	percent,
	polyline,
	trendPoints,
	volumeStateOf,
	type TrendSample
} from './stats.ts';

const sample = (day: string, over: Partial<TrendSample> = {}): TrendSample => ({
	day,
	bytesTotal: 1000,
	bytesAssigned: 0,
	bytesDone: 0,
	areas: 0,
	areasDone: 0,
	blockersOpen: 0,
	...over
});

describe('Statistik', () => {
	it('ordnet den Stand des Umzugs einem Stand der Datenmenge zu', () => {
		expect(volumeStateOf('done')).toBe('done');
		expect(volumeStateOf('quiet')).toBe('moving');
		expect(volumeStateOf('cutover')).toBe('moving');
		expect(volumeStateOf('preparation')).toBe('preparing');
		expect(volumeStateOf(null)).toBe('preparing');
	});

	it('zählt Unterordner mit eigener Zuordnung nicht doppelt', () => {
		const own = ownSizes([
			{ id: 'a', sourceId: 's', path: 'Fin', bytes: 1000n, files: 10 },
			{ id: 'b', sourceId: 's', path: 'Fin/Löhne', bytes: 300n, files: 3 },
			{ id: 'c', sourceId: 's', path: 'Fin/Löhne/Alt', bytes: 100n, files: 1 },
			// gleicher Anfang, aber kein Unterordner
			{ id: 'd', sourceId: 's', path: 'Finanzamt', bytes: 50n, files: 5 },
			// anderes Laufwerk
			{ id: 'e', sourceId: 't', path: 'Fin/Löhne', bytes: 7n, files: 1 },
			// fehlt im letzten Scan
			{ id: 'f', sourceId: 's', path: 'Weg', bytes: null, files: null }
		]);
		expect(own.get('a')).toEqual({ bytes: 700n, files: 7 });
		expect(own.get('b')).toEqual({ bytes: 200n, files: 2 });
		expect(own.get('c')).toEqual({ bytes: 100n, files: 1 });
		expect(own.get('d')).toEqual({ bytes: 50n, files: 5 });
		expect(own.get('e')).toEqual({ bytes: 7n, files: 1 });
		expect(own.get('f')).toEqual({ bytes: 0n, files: 0 });
	});

	it('wird nie negativ, wenn ein Unterordner größer gemeldet ist als der Ordner darüber', () => {
		const own = ownSizes([
			{ id: 'a', sourceId: 's', path: 'A', bytes: 10n, files: 1 },
			{ id: 'b', sourceId: 's', path: 'A/B', bytes: 20n, files: 2 }
		]);
		expect(own.get('a')).toEqual({ bytes: 0n, files: 0 });
	});

	it('rechnet Anteile auf eine Stelle', () => {
		expect(percent(1, 3)).toBe(33.3);
		expect(percent(0, 3)).toBe(0);
		expect(percent(5, 0)).toBe(0);
		expect(percent(9, 3)).toBe(100);
	});

	it('baut die Verlaufskurve nach Tagen, nicht nach Zahl der Messungen', () => {
		expect(trendPoints([sample('2026-01-01')], (s) => s.bytesDone)).toEqual([]);
		const points = trendPoints(
			[
				sample('2026-01-01', { bytesDone: 0 }),
				sample('2026-01-02', { bytesDone: 250 }),
				sample('2026-01-11', { bytesDone: 500 })
			],
			(s) => s.bytesDone,
			(s) => s.bytesTotal
		);
		expect(points).toEqual([
			{ x: 0, y: 0 },
			{ x: 0.1, y: 0.25 },
			{ x: 1, y: 0.5 }
		]);
		expect(polyline(points, 300, 60)).toBe('0.0,59.0 30.0,44.5 300.0,30.0');
	});
});
