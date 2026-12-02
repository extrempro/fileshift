import { describe, expect, it } from 'vitest';
import { dayValue, forecastBytes, formatDay, parseDay, parseWaveForm } from './waves.ts';

const form = (v: Record<string, string>) => ({ get: (k: string) => v[k] });

describe('Datum', () => {
	it('liest nur gültige Tage', () => {
		expect(parseDay('2027-03-15')!.toISOString()).toBe('2027-03-15T00:00:00.000Z');
		expect(parseDay('2027-02-31')).toBeNull();
		expect(parseDay('15.03.2027')).toBeNull();
		expect(parseDay('1999-01-01')).toBeNull();
		expect(dayValue(parseDay('2027-03-15'))).toBe('2027-03-15');
		expect(dayValue(null)).toBe('');
		expect(formatDay(parseDay('2027-03-15'))).toBe('Mo., 15.03.2027');
		expect(formatDay(null)).toBe('noch offen');
	});
});

describe('parseWaveForm', () => {
	it('prüft Name und Reihenfolge der Termine', () => {
		const ok = parseWaveForm(form({ name: ' Welle 1 ', cutover: '2027-03-15', due: '2027-03-01' }));
		expect(ok.errors).toEqual({});
		expect(ok.input.name).toBe('Welle 1');
		expect(parseWaveForm(form({ name: 'W' })).errors.name).toBeDefined();
		expect(parseWaveForm(form({ name: 'Welle', cutover: 'morgen' })).errors.cutover).toBeDefined();
		expect(
			parseWaveForm(form({ name: 'Welle', cutover: '2027-03-01', due: '2027-03-15' })).errors.due
		).toContain('vor dem Stichtag');
		expect(parseWaveForm(form({ name: 'Welle' })).input).toMatchObject({
			cutoverDate: null,
			dueDate: null
		});
	});
});

describe('forecastBytes', () => {
	const row = (sourcePath: string, bytes: bigint | null, counts = true, sourceId = 's1') => ({
		sourceId,
		sourcePath,
		bytes,
		counts
	});
	it('zählt verschachtelte Zeilen nicht doppelt', () => {
		// Finanzen enthält Löhne (privater Kanal) und Alt (bleibt auf der NAS); Löhne enthält Geheim
		const rows = [
			row('Finanzen', 1000n),
			row('Finanzen/Löhne', 300n),
			row('Finanzen/Löhne/Geheim', 100n),
			row('Finanzen/Alt', 200n, false),
			row('Finanzenplan', 50n),
			row('Finanzen/Löhne', 999n, true, 's2')
		];
		// Finanzen 1000-300-200=500, Löhne 300-100=200, Geheim 100, Finanzenplan 50, s2 999
		expect(forecastBytes(rows)).toBe(500n + 200n + 100n + 50n + 999n);
	});
	it('kommt ohne Größen aus', () => {
		expect(forecastBytes([row('A', null), row('B', 10n, false)])).toBe(0n);
	});
});
