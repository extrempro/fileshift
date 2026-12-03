import { describe, expect, it } from 'vitest';
import { cleanQuery, graphUserSearch, hitCountText, initials } from './person-search.ts';

describe('Personensuche', () => {
	it('säubert den Suchtext', () => {
		expect(cleanQuery('  Ina   Beispiel ')).toBe('Ina Beispiel');
		expect(cleanQuery('a" OR "x:\\')).toBe('a OR x:');
		expect(cleanQuery('x'.repeat(300))).toHaveLength(100);
	});
	it('baut die Abfrage an Graph', () => {
		const url = new URL('https://example.com' + graphUserSearch('Ina "B'));
		expect(url.pathname).toBe('/users');
		expect(url.searchParams.get('$search')).toBe(
			'"displayName:Ina B" OR "mail:Ina B" OR "userPrincipalName:Ina B"'
		);
		expect(url.searchParams.get('$filter')).toBe('accountEnabled eq true');
		expect(url.searchParams.get('$top')).toBe('8');
		expect(url.searchParams.get('$count')).toBe('true');
	});
	it('bildet die Anfangsbuchstaben', () => {
		expect(initials('Ina Beispiel')).toBe('IB');
		expect(initials('Beispiel, Ina Maria')).toBe('BM');
		expect(initials('Ina')).toBe('I');
		expect(initials('Dr. Ömer von Muster (extern)')).toBe('DM');
		expect(initials('123')).toBe('?');
	});
	it('nennt die Trefferzahl', () => {
		expect(hitCountText(0, 0)).toBe('Nichts gefunden');
		expect(hitCountText(1, 1)).toBe('1 Treffer');
		expect(hitCountText(5, 5)).toBe('5 Treffer');
		expect(hitCountText(8, 23)).toBe('Die ersten 8 von 23 Treffern');
	});
});
