/** Erklärtexte der IT gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_HELP_TEXT } from '../area-help.ts';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Erklärtexte', () => {
	let actor = '';

	beforeAll(async () => {
		await resetTestDb();
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const a = await upsertAccountFromLogin({
			entraId: '00000000-0000-4000-8000-000000000b01',
			displayName: 'Ina Beispiel',
			userPrincipalName: 'ina@example.com'
		});
		actor = a.id;
	});
	afterAll(closeTestDb);

	it('sind leer, solange nichts eingetragen ist', async () => {
		const { loadHelpTexts } = await import('./help-texts.ts');
		expect(await loadHelpTexts()).toEqual({ contact: '', special: '', shareName: '' });
	});

	it('speichert gekürzt und ohne Leerraum am Rand', async () => {
		const { loadHelpTexts, saveHelpTexts } = await import('./help-texts.ts');
		const r = await saveHelpTexts(
			{
				contact: '  IT, Raum 1  ',
				special: 'x'.repeat(MAX_HELP_TEXT + 50),
				shareName: '  „Sonder-\nablage“  ' + 'y'.repeat(80)
			},
			actor
		);
		expect(r.before).toEqual({ contact: '', special: '', shareName: '' });
		expect(r.after.contact).toBe('IT, Raum 1');
		expect(r.after.special).toHaveLength(MAX_HELP_TEXT);
		// Name: eine Zeile, ohne Anführungszeichen, höchstens 60 Zeichen
		expect(r.after.shareName.startsWith('Sonder- ablage yyy')).toBe(true);
		expect(r.after.shareName).toHaveLength(60);
		expect(await loadHelpTexts()).toEqual(r.after);
	});

	it('nimmt nur Text an', async () => {
		const { saveHelpTexts } = await import('./help-texts.ts');
		const r = await saveHelpTexts({ contact: 42, special: null, shareName: ['x'] }, actor);
		expect(r.after).toEqual({ contact: '', special: '', shareName: '' });
	});
});
