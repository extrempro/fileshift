import { describe, expect, it } from 'vitest';
import {
	lengthBudget,
	markName,
	nameSuggestion,
	splitPath,
	userPath,
	validateUserPath
} from './path-display.ts';

describe('Darstellung von Namen und Pfaden', () => {
	it('markiert unerlaubte Zeichen nur bei der passenden Regel', () => {
		expect(markName('Abschluss Q3: Entwurf.docx', 'invalid_char')).toEqual([
			{ text: 'Abschluss Q3', kind: 'plain' },
			{ text: ':', kind: 'bad' },
			{ text: ' Entwurf.docx', kind: 'plain' }
		]);
		expect(markName('a:b', 'path_length')).toEqual([{ text: 'a:b', kind: 'plain' }]);
		expect(markName('a?*b', 'invalid_char').map((p) => p.kind)).toEqual(['plain', 'bad', 'plain']);
	});

	it('zeigt Leerzeichen nur am Rand, wo Teams sie ablehnt', () => {
		expect(markName('Angebote ', 'leading_trailing_space')).toEqual([
			{ text: 'Angebote', kind: 'plain' },
			{ text: ' ', kind: 'space' }
		]);
		expect(markName('  Preis  liste neu', 'reserved_name')).toEqual([
			{ text: '  ', kind: 'space' },
			{ text: 'Preis  liste neu', kind: 'plain' }
		]);
		expect(markName('', 'invalid_char')).toEqual([]);
		expect(markName('   ', 'invalid_char')).toEqual([{ text: '   ', kind: 'space' }]);
	});

	it('schlägt Namen vor, die Teams annimmt', () => {
		expect(nameSuggestion('invalid_char', 'Abschluss Q3: Entwurf.docx')).toBe(
			'Abschluss Q3 - Entwurf.docx'
		);
		expect(nameSuggestion('invalid_char', 'Plan?.xlsx')).toBe('Plan-.xlsx');
		expect(nameSuggestion('invalid_char', 'a<b>c')).toBe('a-b-c');
		expect(nameSuggestion('invalid_char', 'gut.txt')).toBe('');
		expect(nameSuggestion('leading_trailing_space', ' Angebote ')).toBe('Angebote');
		expect(nameSuggestion('leading_trailing_space', '   ')).toBe('');
		expect(nameSuggestion('reserved_name', 'aux.pdf')).toBe('');
	});

	it('nennt, wie viele Zeichen ein Eintrag braucht und wie viele ihm zustehen', () => {
		expect(lengthBudget({ relLength: 323, prefixLength: 85, total: 408 }, 400)).toBe(
			'323 von 315 Zeichen'
		);
		expect(lengthBudget({ total: 420 }, 400)).toBe('');
		expect(lengthBudget(null, 400)).toBe('');
		expect(lengthBudget({ relLength: 10, prefixLength: 400 }, 400)).toBe('');
	});

	it('teilt einen Pfad in Ordner und Name', () => {
		expect(splitPath('Finanzen/Berichte/a.txt')).toEqual({
			folder: 'Finanzen/Berichte',
			name: 'a.txt'
		});
		expect(splitPath('Finanzen')).toEqual({ folder: '', name: 'Finanzen' });
	});

	it('prüft die Angabe „Pfad für Nutzer“', () => {
		for (const ok of ['', 'S:', 'S:\\', 's:\\Abteilungen', '\\\\nas-a\\abt', '\\\\nas-a\\abt\\x\\'])
			expect(validateUserPath(ok)).toBeNull();
		for (const bad of ['S', '/mnt/x', 'S:/abt', '\\\\nas-a', 'S:\\a|b', 'x'.repeat(261)])
			expect(validateUserPath(bad)).not.toBeNull();
	});

	it('baut den Pfad, wie ihn die Nutzer sehen', () => {
		expect(userPath('S:\\', 'Finanzen/Berichte 2026')).toBe('S:\\Finanzen\\Berichte 2026');
		expect(userPath('S:', '')).toBe('S:\\');
		expect(userPath('\\\\nas-a\\abt\\', 'Finanzen')).toBe('\\\\nas-a\\abt\\Finanzen');
		expect(userPath('', 'Finanzen')).toBeNull();
		expect(userPath(null, 'Finanzen')).toBeNull();
	});
});
