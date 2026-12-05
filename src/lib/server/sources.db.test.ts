/** Quellen: „Pfad für Nutzer“ gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Quellen', () => {
	let id = '';

	beforeAll(async () => {
		await resetTestDb();
		const { createSource } = await import('./sources.ts');
		id = (
			await createSource({
				name: 'Abteilungen',
				uncPath: '\\\\nas-a\\abt',
				containerPath: '/mnt/quellen/abt'
			})
		).id;
	});

	afterAll(closeTestDb);

	it('speichert den Pfad für Nutzer nur in gültiger Form und nennt vorher und nachher', async () => {
		const { listSources, setSourceUserPath } = await import('./sources.ts');
		expect((await listSources())[0].userPath).toBeNull();
		expect(await setSourceUserPath(id, '/mnt/x')).toHaveProperty('error');
		expect((await listSources())[0].userPath).toBeNull();
		expect(await setSourceUserPath(id, ' S:\\ ')).toEqual({ before: null, after: 'S:\\' });
		expect((await listSources())[0].userPath).toBe('S:\\');
		// Leer nimmt die Angabe wieder weg
		expect(await setSourceUserPath(id, '')).toEqual({ before: 'S:\\', after: null });
		expect(await setSourceUserPath('00000000-0000-4000-8000-000000000000', 'S:\\')).toBeNull();
	});
});
