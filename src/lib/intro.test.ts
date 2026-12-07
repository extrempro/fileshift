import { describe, expect, it } from 'vitest';
import { daysLeftText, daysUntil, targetsText, waiting, type IntroFacts } from './intro.ts';

const facts = (f: Partial<IntroFacts>): IntroFacts => ({
	folders: 0,
	teams: 0,
	archives: 0,
	share: 0,
	examples: [],
	...f
});

describe('targetsText', () => {
	it('nennt Teams, Archive und Ablage in natürlicher Reihenfolge', () => {
		expect(targetsText(facts({ teams: 2, archives: 1 }))).toBe('kommen in 2 Teams und ein Archiv');
		expect(targetsText(facts({ teams: 1 }))).toBe('kommen in ein Team');
		expect(targetsText(facts({ teams: 1, archives: 2, share: 3 }))).toBe(
			'kommen in ein Team, 2 Archive und die Ablage außerhalb von Teams'
		);
		expect(targetsText(facts({}))).toBe('');
	});
});

describe('daysUntil', () => {
	const now = new Date(2026, 11, 7, 23, 30);
	it('zählt Kalendertage, nicht Stunden', () => {
		expect(daysUntil(new Date(2026, 11, 8, 0, 10), now)).toBe(1);
		expect(daysUntil(new Date(2026, 11, 7, 8, 0), now)).toBe(0);
		expect(daysUntil(new Date(2027, 0, 5), now)).toBe(29);
	});
	it('beschreibt den Abstand in Worten', () => {
		expect(daysLeftText(new Date(2026, 11, 8), now)).toBe('noch 1 Tag');
		expect(daysLeftText(new Date(2026, 11, 15), now)).toBe('noch 8 Tage');
		expect(daysLeftText(new Date(2026, 11, 7), now)).toBe('heute');
		expect(daysLeftText(new Date(2026, 11, 6), now)).toBe('seit gestern vorbei');
		expect(daysLeftText(new Date(2026, 11, 1), now)).toBe('seit 6 Tagen vorbei');
	});
});

describe('waiting', () => {
	it('zeigt je Schritt die offene Zahl, fertige als erledigt, sonst den Satz', () => {
		const w = waiting([
			{ nr: 1, ok: true, detail: '13 von 13 Ordnern bestätigt', todo: null },
			{ nr: 2, ok: false, detail: '8 Einträge …', todo: { count: 8, text: 'Einträge bereinigen' } },
			{ nr: 3, ok: false, detail: 'Kein Ordner zieht nach Teams um.', todo: null },
			{ nr: 4, ok: false, detail: '', todo: { count: 2, text: 'Sonderfälle entscheiden' } },
			{ nr: 5, ok: false, detail: 'noch nicht möglich', todo: null }
		]);
		expect(w).toEqual([
			{ nr: 1, count: null, text: 'erledigt', done: true },
			{ nr: 2, count: 8, text: 'Einträge bereinigen', done: false },
			{ nr: 3, count: null, text: 'Kein Ordner zieht nach Teams um.', done: false },
			{ nr: 4, count: 2, text: 'Sonderfälle entscheiden', done: false }
		]);
	});
});

describe('Teile der Einführung', () => {
	it('nennt Begriffe und Grenzen mit denselben Werten wie die Prüfung', async () => {
		const { INTRO_PARTS, TEAM_LIMITS, TEAM_TERMS } = await import('./intro.ts');
		const { MAX_TARGET_PATH } = await import('./mapping.ts');
		expect(INTRO_PARTS).toHaveLength(7);
		expect(INTRO_PARTS.slice(1, 3)).toEqual(['Teams kurz erklärt', 'Was Teams nicht kann']);
		expect(TEAM_TERMS.map((t) => t.term)).toContain('Privater Kanal');
		expect(TEAM_LIMITS[0].value).toBe(String(MAX_TARGET_PATH));
		// Die verbotenen Zeichen sind die aus der Prüfung (scan/rules.ts)
		const chars = TEAM_LIMITS[1].value + TEAM_LIMITS[1].text;
		for (const c of ['"', '*', ':', '<', '>', '?', '/', '\\', '|']) expect(chars).toContain(c);
	});
});
