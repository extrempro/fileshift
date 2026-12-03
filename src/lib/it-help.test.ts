import { describe, expect, it } from 'vitest';
import { IT_GUIDE } from './it-help.ts';

describe('Hinweisbox der IT-Seiten', () => {
	it('hat für jede Seite Aufgabe, „fertig, wenn“ und den nächsten Schritt', () => {
		const pages = Object.entries(IT_GUIDE);
		expect(pages).toHaveLength(9);
		for (const [page, g] of pages) {
			for (const text of [g.task, g.doneWhen, g.then, g.targetLabel]) {
				expect(text.length, page).toBeGreaterThan(5);
			}
			// Kurz genug für eine Box, in der Anrede „du“
			expect(g.task.length + g.doneWhen.length + g.then.length, page).toBeLessThan(420);
			expect(`${g.task} ${g.doneWhen} ${g.then}`, page).not.toMatch(/\bSie\b|\bIhre?\b/);
		}
	});

	it('Seiten eines Bereichs führen zurück zum Bereich', () => {
		expect(IT_GUIDE.areaExport.target).toBe('area');
		expect(IT_GUIDE.areaReports.target).toBe('area');
		expect(IT_GUIDE.quellen.target).toBe('pruefbericht');
	});
});
