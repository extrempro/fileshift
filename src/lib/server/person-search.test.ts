import { describe, expect, it } from 'vitest';
import { allowPersonSearch, PERSON_SEARCHES_PER_MINUTE } from './person-search.ts';

describe('Grenze der Personensuche', () => {
	it('gilt je Person für jede Stelle, die sucht', () => {
		const start = 5_000_000;
		for (let i = 0; i < PERSON_SEARCHES_PER_MINUTE; i++)
			expect(allowPersonSearch('sucher-a', start + i)).toBe(true);
		expect(allowPersonSearch('sucher-a', start + 500)).toBe(false);
		expect(allowPersonSearch('sucher-b', start + 500)).toBe(true);
		expect(allowPersonSearch('sucher-a', start + 60_500)).toBe(true);
	});
});
