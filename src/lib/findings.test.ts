import { describe, expect, it } from 'vitest';
import { AREA_RULES, AREA_RULE_ORDER, RULES, areaHint } from './findings.ts';

describe('Texte für die Bereichsansicht', () => {
	it('gibt es nur für bekannte Regeln', () => {
		for (const rule of AREA_RULE_ORDER) expect(RULES[rule]).toBeDefined();
		expect(AREA_RULES.too_large).toBeUndefined();
	});

	it('Hinweis je Fund', () => {
		expect(areaHint('path_length', 'a/b.txt', { total: 431 })).toBe('31 Zeichen zu lang');
		expect(areaHint('path_length', 'a/b.txt', {})).toBe('');
		expect(areaHint('invalid_char', 'a/Plan: 2024?.docx', null)).toBe(
			'Vorschlag: „Plan- 2024-.docx“'
		);
		// von der NAS umgeschriebene Sonderzeichen
		expect(areaHint('invalid_char', `a/x${String.fromCharCode(0xf03a)}y`, null)).toBe(
			'Vorschlag: „x-y“'
		);
		expect(areaHint('leading_trailing_space', 'a/ Bericht ', null)).toBe('Vorschlag: „Bericht“');
		expect(areaHint('excel_links', 'a/b.xlsx', {})).toBe('');
	});
});
