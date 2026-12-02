import { describe, expect, it } from 'vitest';
import { isSafeRelPath, topRoots } from './recheck-paths.ts';

describe('Nachprüfung: Hilfen', () => {
	it('behält nur die obersten Ordner', () => {
		expect(topRoots(['Finanzen/Alt', 'Finanzen', 'Einkauf', 'Finanzen'])).toEqual([
			'Einkauf',
			'Finanzen'
		]);
		expect(topRoots(['Finanz', 'Finanzen'])).toEqual(['Finanz', 'Finanzen']);
		expect(topRoots(['', 'Finanzen'])).toEqual(['']);
	});
	it('lehnt Pfade ab, die aus der Quelle herausführen', () => {
		expect(isSafeRelPath('Finanzen/Alt')).toBe(true);
		expect(isSafeRelPath('../etc')).toBe(false);
		expect(isSafeRelPath('Finanzen/../..')).toBe(false);
		expect(isSafeRelPath('/etc')).toBe(false);
	});
});
