import { describe, expect, it } from 'vitest';
import { applyPattern, matchesPattern, validatePattern } from './naming.ts';

describe('Namensmuster', () => {
	it('prüft das Muster', () => {
		expect(validatePattern('{name}')).toBeNull();
		expect(validatePattern(' ABT-{name} (Team) ')).toBeNull();
		expect(validatePattern('ABT-')).not.toBeNull();
		expect(validatePattern('{name}-{name}')).not.toBeNull();
		expect(validatePattern('A/B {name}')).not.toBeNull();
		expect(validatePattern('x'.repeat(41) + '{name}')).not.toBeNull();
	});
	it('setzt ein und erkennt', () => {
		expect(applyPattern('ABT-{name}', ' Finanzen ')).toBe('ABT-Finanzen');
		expect(applyPattern('{name} (Team)', 'Finanzen')).toBe('Finanzen (Team)');
		expect(applyPattern('ABT-{name}', 'x'.repeat(200))).toHaveLength(120);
		expect(matchesPattern('ABT-{name}', 'ABT-Finanzen')).toBe(true);
		expect(matchesPattern('ABT-{name}', 'Finanzen')).toBe(false);
		expect(matchesPattern('ABT-{name}', 'ABT-')).toBe(false);
		expect(matchesPattern('{name}', 'Irgendwas')).toBe(true);
		expect(matchesPattern('{name} (Team)', 'Finanzen (Team)')).toBe(true);
	});
});
