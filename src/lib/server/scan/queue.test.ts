import { describe, expect, it } from 'vitest';
import { isDue, scheduleHour } from './queue.ts';

describe('Zeitplan', () => {
	it('Standard 2 Uhr, abschaltbar, ungültige Werte fallen auf den Standard', () => {
		expect(scheduleHour(null)).toBe(2);
		expect(scheduleHour({ hour: 5 })).toBe(5);
		expect(scheduleHour({ hour: 99 })).toBe(2);
		expect(scheduleHour({ enabled: false, hour: 5 })).toBeNull();
	});

	it('fällig ab der Stunde, einmal je Tag', () => {
		const at = (h: number) => new Date(2026, 11, 2, h, 30);
		expect(isDue(2, at(1), null)).toBe(false);
		expect(isDue(2, at(2), null)).toBe(true);
		expect(isDue(2, at(9), new Date(2026, 11, 1, 2, 0))).toBe(true);
		expect(isDue(2, at(9), new Date(2026, 11, 2, 2, 0))).toBe(false);
		expect(isDue(null, at(9), null)).toBe(false);
	});
});
