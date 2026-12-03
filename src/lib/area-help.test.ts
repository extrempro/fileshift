import { describe, expect, it } from 'vitest';
import {
	HELP_STEPS,
	NOT_MOVING,
	STEP_HELP,
	TERMS,
	firstOpenStep,
	helpReferenceLabel,
	helpStepLabel,
	referenceStep,
	stepGuide,
	stepReference,
	decisionHelp,
	notMoving,
	type GuideStep
} from './area-help.ts';

const steps = (...ok: boolean[]): GuideStep[] =>
	ok.map((o, i) => ({ ok: o, detail: `Stand ${i + 1}` }));
const base = { released: false, locked: false, canRelease: true };

describe('Texte der Schritte', () => {
	it('jeder Schritt sagt, was zu tun ist und wann er fertig ist', () => {
		for (const nr of [1, 2, 3, 4, 5] as const) {
			const h = STEP_HELP[nr];
			for (const t of [h.label, h.short, h.task, h.doneWhen, h.why, h.then]) {
				expect(t.length).toBeGreaterThan(5);
			}
			// „Fertig ist der Schritt, wenn …“ ergibt einen Satz
			expect(h.doneWhen.endsWith('.')).toBe(false);
		}
	});

	it('kommt ohne Fachwörter aus', () => {
		const all = [
			...Object.values(STEP_HELP).flatMap((h) => Object.values(h)),
			...TERMS.flatMap((t) => [t.term, t.meaning]),
			...NOT_MOVING.flatMap((n) => [n.title, n.text]),
			...decisionHelp().flatMap((d) => [d.label, d.where, d.when])
		].join(' ');
		for (const word of [
			'Pfad',
			'schreibgeschützt',
			'verschachtelt',
			'temporär',
			'Systemdatei',
			'VPN'
		]) {
			expect(all).not.toContain(word);
		}
	});
});

describe('Neue Ablage außerhalb von Teams', () => {
	it('heißt so, wie die IT sie nennt, sonst nach dem Standard', () => {
		expect(decisionHelp().map((d) => d.label)).toEqual([
			'Zieht mit um',
			'Zieht mit um, danach ist etwas zu tun',
			'Kommt in die Ablage außerhalb von Teams',
			'Wird nicht mehr gebraucht'
		]);
		expect(decisionHelp(' Sonderablage ')[2].label).toBe('Kommt nach „Sonderablage“');
		expect(notMoving()[0].text).toContain('„Ablage außerhalb von Teams“');
		expect(notMoving('Sonderablage')[0].text).toContain('„Sonderablage“');
		expect(notMoving('Sonderablage')[1]).toEqual(NOT_MOVING[1]);
	});
});

describe('firstOpenStep', () => {
	it('nennt den ersten offenen Schritt, sonst die Freigabe', () => {
		expect(firstOpenStep(steps(false, false, false, false))).toBe(1);
		expect(firstOpenStep(steps(true, true, false, true))).toBe(3);
		expect(firstOpenStep(steps(true, true, true, true))).toBe(5);
	});
});

describe('stepGuide', () => {
	it('offener Schritt: Aufgabe, Fertig-Kriterium, Stand; Weiter ist nur zweite Wahl', () => {
		const g = stepGuide({ ...base, here: 2, steps: steps(true, false, false, false) });
		expect(g).toMatchObject({
			state: 'todo',
			title: STEP_HELP[2].task,
			detail: 'Stand 2',
			next: 3,
			nextPrimary: false,
			prev: 1
		});
		expect(g.eyebrow).toBe('Schritt 2 von 5 · hier ist noch etwas zu tun');
		expect(g.text).toBe(`Fertig ist der Schritt, wenn ${STEP_HELP[2].doneWhen}.`);
	});

	it('erledigter Schritt: führt zum ersten offenen Schritt, auch zurück', () => {
		const g = stepGuide({ ...base, here: 1, steps: steps(true, true, false, false) });
		expect(g).toMatchObject({ state: 'done', next: 3, nextPrimary: true, prev: null });
		expect(g.text).toBe('Offen ist noch Schritt 3: Zugriff bestätigen.');
		const back = stepGuide({ ...base, here: 4, steps: steps(false, true, true, true) });
		expect(back).toMatchObject({ state: 'done', next: 1 });
	});

	it('alles fertig: führt zur Freigabe, die Vertretung zur verantwortlichen Person', () => {
		const all = steps(true, true, true, true);
		const g = stepGuide({ ...base, here: 4, steps: all });
		expect(g).toMatchObject({ state: 'done', next: 5, nextPrimary: true });
		expect(g.text).toContain('Jetzt kannst du den Bereich freigeben');
		const deputy = stepGuide({ ...base, canRelease: false, here: 4, steps: all });
		expect(deputy.text).toContain('die verantwortliche Person');
	});

	it('Schritt 5: nennt, was noch fehlt', () => {
		const g = stepGuide({ ...base, here: 5, steps: steps(true, false, true, false) });
		expect(g).toMatchObject({ state: 'blocked', next: 2, nextPrimary: true, prev: 4 });
		expect(g.text).toBe(
			'Vorher muss noch fertig werden: Schritt 2: Dateien bereinigen · Schritt 4: Alte Daten und Sonderfälle.'
		);
	});

	it('Schritt 5: bereit zur Freigabe', () => {
		const all = steps(true, true, true, true);
		const g = stepGuide({ ...base, here: 5, steps: all });
		expect(g).toMatchObject({ state: 'todo', next: null });
		expect(g.title).toContain('Jetzt kannst du freigeben');
		const deputy = stepGuide({ ...base, canRelease: false, here: 5, steps: all });
		expect(deputy.text).toContain('Sag der verantwortlichen Person Bescheid');
	});

	it('freigegeben oder gesperrt: nichts mehr zu tun', () => {
		const all = steps(true, true, true, true);
		const done = stepGuide({ here: 3, steps: all, released: true, locked: true, canRelease: true });
		expect(done).toMatchObject({ state: 'released', next: null, prev: 2 });
		expect(done.title).toContain('freigegeben');
		const waiting = stepGuide({
			here: 5,
			steps: all,
			released: false,
			locked: true,
			canRelease: true
		});
		expect(waiting).toMatchObject({ state: 'released', next: null });
		expect(waiting.title).toContain('Es fehlen noch Freigaben');
	});
});

describe('Bezug einer Bitte um Hilfe', () => {
	it('baut und liest den Bezug', () => {
		expect(HELP_STEPS).toEqual([0, 1, 2, 3, 4, 5]);
		expect(stepReference(3)).toBe('step:3');
		expect(stepReference(0)).toBe('step:0');
		expect(stepReference(6)).toBeNull();
		expect(stepReference(1.5)).toBeNull();
		expect(referenceStep('step:4')).toBe(4);
		expect(referenceStep('step:9')).toBeNull();
		expect(referenceStep('invalid_char')).toBeNull();
		expect(referenceStep(null)).toBeNull();
	});

	it('benennt, worum es geht', () => {
		expect(helpStepLabel(3)).toBe('Schritt 3: Zugriff bestätigen');
		expect(helpStepLabel(0)).toBe('Allgemeine Frage zum Umzug');
		expect(helpReferenceLabel('step:5')).toBe('Schritt 5: Freigeben');
		expect(helpReferenceLabel('invalid_char')).toBe(
			'Schritt 2: Dateien bereinigen – Zeichen im Namen, die Teams nicht erlaubt'
		);
		expect(helpReferenceLabel('unbekannt')).toBe('Allgemeine Frage zum Umzug');
		expect(helpReferenceLabel(null)).toBe('Allgemeine Frage zum Umzug');
	});
});
