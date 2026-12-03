import { describe, expect, it } from 'vitest';
import { FALLBACK_ERROR, resultToast, samePage } from './form-result.ts';

describe('Rückmeldung nach einer Aktion', () => {
	it('nimmt bei Erfolg den Text der Aktion, sonst nichts', () => {
		expect(resultToast({ type: 'success', data: { message: 'Gespeichert.' } })).toEqual({
			kind: 'ok',
			text: 'Gespeichert.'
		});
		expect(resultToast({ type: 'success', data: { moveMessage: 'Frist gesetzt.' } })!.text).toBe(
			'Frist gesetzt.'
		);
		expect(resultToast({ type: 'success', data: { values: { a: 1 } } })).toBeNull();
		expect(resultToast({ type: 'success' })).toBeNull();
		expect(resultToast({ type: 'redirect' })).toBeNull();
	});

	it('nennt bei einem Fehler den Grund oder verweist auf die markierten Angaben', () => {
		expect(resultToast({ type: 'failure', data: { error: 'Bitte wähle einen Bereich.' } })).toEqual(
			{
				kind: 'bad',
				text: 'Bitte wähle einen Bereich.'
			}
		);
		expect(resultToast({ type: 'failure', data: { saveError: 'Name fehlt.' } })!.text).toBe(
			'Name fehlt.'
		);
		// Fehler je Feld stehen am Feld
		expect(resultToast({ type: 'failure', data: { errors: { name: 'fehlt' } } })!.text).toBe(
			FALLBACK_ERROR
		);
		expect(resultToast({ type: 'error' })!.kind).toBe('bad');
	});

	it('erkennt Weiterleitungen auf dieselbe Seite', () => {
		expect(samePage('/it/einrichten?bereich=1', '/it/einrichten')).toBe(true);
		expect(samePage('/bereich/1/zugriff#team-2', '/bereich/1/zugriff')).toBe(true);
		expect(samePage('/it', '/it/einrichten')).toBe(false);
	});
});
