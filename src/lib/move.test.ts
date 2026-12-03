import { describe, expect, it } from 'vitest';
import {
	MOVE_PHASES,
	dayValue,
	daysUntil,
	dueText,
	forecastBytes,
	formatDay,
	isMovePhase,
	parseCutoverForm,
	parseDay,
	parseDueForm
} from './move.ts';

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

describe('Tag des Umzugs', () => {
	it('liest ein Datum oder „noch offen“', () => {
		expect(parseCutoverForm(form({ cutover: '2027-03-15' }))).toMatchObject({ error: null });
		expect(parseCutoverForm(form({ cutover: '2027-03-15' })).cutoverDate!.toISOString()).toBe(
			'2027-03-15T00:00:00.000Z'
		);
		expect(parseCutoverForm(form({}))).toEqual({ cutoverDate: null, error: null, value: '' });
		expect(parseCutoverForm(form({ cutover: 'morgen' })).error).toBeDefined();
	});
});

describe('Frist', () => {
	const none = { dueDate: null, dueFirst: null };
	const d = (v: string) => parseDay(v)!;

	it('erste Frist braucht keinen Grund', () => {
		const r = parseDueForm(form({ due: '2027-03-01' }), none);
		expect(r.errors).toEqual({});
		expect(r.extended).toBe(false);
		expect(r.next).toEqual({ dueDate: d('2027-03-01'), dueFirst: d('2027-03-01'), dueNote: null });
	});

	it('verlängern braucht einen Grund und merkt sich die erste Frist', () => {
		const current = { dueDate: d('2027-03-01'), dueFirst: d('2027-03-01') };
		const missing = parseDueForm(form({ due: '2027-03-15' }), current);
		expect(missing.next).toBeNull();
		expect(missing.errors.note).toBeDefined();
		const ok = parseDueForm(form({ due: '2027-03-15', note: '  Urlaub   der Leitung ' }), current);
		expect(ok.extended).toBe(true);
		expect(ok.next).toEqual({
			dueDate: d('2027-03-15'),
			dueFirst: d('2027-03-01'),
			dueNote: 'Urlaub der Leitung'
		});
		// Zweite Verlängerung: Die erste Frist bleibt die erste
		const again = parseDueForm(form({ due: '2027-04-01', note: 'Noch ein Grund' }), {
			dueDate: d('2027-03-15'),
			dueFirst: d('2027-03-01')
		});
		expect(again.next!.dueFirst).toEqual(d('2027-03-01'));
	});

	it('früher legen ist eine Korrektur ohne Grund; leer entfernt die Frist', () => {
		const current = { dueDate: d('2027-03-15'), dueFirst: d('2027-03-01') };
		const earlier = parseDueForm(form({ due: '2027-03-10' }), current);
		expect(earlier.extended).toBe(false);
		expect(earlier.next).toMatchObject({ dueDate: d('2027-03-10'), dueNote: null });
		expect(parseDueForm(form({ due: '' }), current).next).toEqual({
			dueDate: null,
			dueFirst: null,
			dueNote: null
		});
		expect(parseDueForm(form({ due: '31.02.2027' }), current).errors.due).toBeDefined();
	});

	it('eine Korrektur nach vorn wird zur ersten Frist; die nächste Verlängerung zählt ab dort', () => {
		const start = { dueDate: d('2027-03-01'), dueFirst: d('2027-03-01') };
		const corrected = parseDueForm(form({ due: '2026-12-01' }), start);
		expect(corrected.next).toEqual({
			dueDate: d('2026-12-01'),
			dueFirst: d('2026-12-01'),
			dueNote: null
		});
		const longer = parseDueForm(form({ due: '2026-12-20', note: 'Urlaub' }), corrected.next!);
		expect(longer.next).toEqual({
			dueDate: d('2026-12-20'),
			dueFirst: d('2026-12-01'),
			dueNote: 'Urlaub'
		});
	});

	it('sagt in Worten, wie es um die Frist steht', () => {
		const today = new Date('2027-03-10T09:00:00Z');
		const at = (due: string, extra = {}) =>
			dueText({ dueDate: d(due), dueFirst: d(due), released: false, ...extra }, today);
		expect(dueText({ ...none, released: false }, today)).toEqual({
			kind: 'none',
			text: 'keine Frist'
		});
		expect(at('2027-04-01')).toEqual({ kind: 'ok', text: 'Frist bis Do., 01.04.2027' });
		expect(at('2027-03-12')).toEqual({
			kind: 'soon',
			text: 'Frist bis Fr., 12.03.2027 · noch 2 Tage'
		});
		expect(at('2027-03-11').text).toContain('noch 1 Tag');
		expect(at('2027-03-10')).toMatchObject({ kind: 'soon' });
		expect(at('2027-03-10').text).toContain('läuft heute ab');
		expect(at('2027-03-09')).toEqual({
			kind: 'overdue',
			text: 'Frist bis Di., 09.03.2027 · seit 1 Tag überfällig'
		});
		expect(at('2027-03-01').text).toContain('seit 9 Tagen überfällig');
		expect(at('2027-03-01', { released: true })).toEqual({
			kind: 'done',
			text: 'Frist bis Mo., 01.03.2027 · freigegeben'
		});
		expect(at('2027-04-01', { dueFirst: d('2027-03-01') }).text).toBe(
			'Frist verlängert bis Do., 01.04.2027'
		);
		expect(daysUntil(null, today)).toBeNull();
		expect(daysUntil(d('2027-03-10'), today)).toBe(0);
	});

	it('kennt die Phasen', () => {
		expect(MOVE_PHASES).toEqual(['preparation', 'quiet', 'cutover', 'done']);
		expect(isMovePhase('quiet')).toBe(true);
		expect(isMovePhase('planning')).toBe(false);
		expect(isMovePhase(null)).toBe(false);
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
		// Finanzen enthält Löhne (privater Kanal) und Alt (neue Ablage); Löhne enthält Geheim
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
