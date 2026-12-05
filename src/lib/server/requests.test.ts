import { describe, expect, it } from 'vitest';
import { allowRequest, MAX_REQUESTS_PER_HOUR, validateRequestText } from './requests.ts';

describe('Rückfragen an die IT', () => {
	it('prüft den Text', () => {
		expect(validateRequestText('ok?')).toBeNull();
		expect(validateRequestText(' a ')).not.toBeNull();
		expect(validateRequestText('x'.repeat(2001))).not.toBeNull();
	});

	it('nimmt je Person höchstens 20 in einer Stunde an', () => {
		const start = 1_000_000;
		for (let i = 0; i < MAX_REQUESTS_PER_HOUR; i++)
			expect(allowRequest('person-a', start + i)).toBe(true);
		expect(allowRequest('person-a', start + 100)).toBe(false);
		// Andere Personen sind nicht betroffen; nach einer Stunde geht es weiter
		expect(allowRequest('person-b', start + 100)).toBe(true);
		expect(allowRequest('person-a', start + 60 * 60_000 + 50)).toBe(true);
	});
});
