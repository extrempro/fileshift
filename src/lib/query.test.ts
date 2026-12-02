import { describe, expect, it } from 'vitest';
import { withParams } from './query.ts';

describe('withParams', () => {
	it('setzt, ersetzt und entfernt Parameter', () => {
		expect(withParams('', { a: '1' })).toBe('?a=1');
		expect(withParams('?a=1&b=2', { a: '3', b: null })).toBe('?a=3');
		expect(withParams('?a=1', { a: '' })).toBe('');
		expect(withParams('?ordner=A%26B', { seite: '2' })).toBe('?ordner=A%26B&seite=2');
	});
});
