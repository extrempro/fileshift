import { describe, expect, it } from 'vitest';
import { createRateLimit } from './rate-limit.ts';

describe('Begrenzung', () => {
	it('lässt höchstens so viele Anfragen je Fenster zu, getrennt je Schlüssel', () => {
		const allow = createRateLimit(2, 1000);
		expect(allow('a', 0)).toBe(true);
		expect(allow('a', 100)).toBe(true);
		expect(allow('a', 200)).toBe(false);
		expect(allow('b', 200)).toBe(true);
		// Nach Ablauf des Fensters geht es weiter
		expect(allow('a', 1001)).toBe(true);
	});
});
