import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetFindingStats, rememberFindingStat } from './finding-cache.ts';

describe('Merker für Zahlen über Funde', () => {
	afterEach(() => {
		vi.useRealTimers();
		forgetFindingStats();
	});

	it('rechnet je Schlüssel einmal und nach 30 Sekunden neu', async () => {
		vi.useFakeTimers();
		let calls = 0;
		const compute = async () => ++calls;
		expect(await rememberFindingStat('a', compute)).toBe(1);
		expect(await rememberFindingStat('a', compute)).toBe(1);
		expect(await rememberFindingStat('b', compute)).toBe(2);
		vi.advanceTimersByTime(29_000);
		expect(await rememberFindingStat('a', compute)).toBe(1);
		vi.advanceTimersByTime(2_000);
		expect(await rememberFindingStat('a', compute)).toBe(3);
	});

	it('vergisst alles auf Zuruf und merkt sich keinen Fehler', async () => {
		let calls = 0;
		expect(await rememberFindingStat('a', async () => ++calls)).toBe(1);
		forgetFindingStats();
		expect(await rememberFindingStat('a', async () => ++calls)).toBe(2);
		await expect(
			rememberFindingStat('x', async () => {
				throw new Error('kaputt');
			})
		).rejects.toThrow('kaputt');
		expect(await rememberFindingStat('x', async () => 7)).toBe(7);
	});
});
