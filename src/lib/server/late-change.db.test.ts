/** Späte Änderungen (ab der Ruhephase) gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Änderungen nach Beginn des Umzugs', () => {
	const ids: Record<string, string> = {};
	const target = (areaId: string | null, channelName = '') => ({
		areaId,
		targetKind: 'team' as const,
		teamName: 'Finanzen',
		channelName,
		channelType: 'standard' as const,
		targetFolder: ''
	});

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const db = getDb();
		const [src] = await db
			.insert(s.sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		ids.src = src.id;
		const person = async (n: number, name: string) =>
			(
				await db
					.insert(s.accounts)
					.values({
						entraId: `00000000-0000-4000-8000-00000000f10${n}`,
						displayName: name,
						userPrincipalName: `person${n}@example.com`
					})
					.returning()
			)[0].id;
		ids.ina = await person(1, 'Ina Beispiel');
		ids.ben = await person(2, 'Ben Beispiel');
		ids.fin = (await createArea('Finanzen', false)).id;
		ids.eink = (await createArea('Einkauf', false)).id;
		ids.row = (await createMapping(src.id, 'Finanzen', null, target(ids.fin))).id;
	});

	afterAll(closeTestDb);

	it('erkennt Bereiche, deren Umzug begonnen hat', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		const { lateAreas } = await import('./late-change.ts');
		expect(await lateAreas([ids.fin, ids.eink, null, undefined])).toEqual([]);
		await getDb().update(s.areas).set({ phase: 'quiet' }).where(eq(s.areas.id, ids.fin));
		expect(await lateAreas([ids.fin, ids.fin, ids.eink])).toEqual([
			{ id: ids.fin, name: 'Finanzen' }
		]);
		expect(await lateAreas([])).toEqual([]);
	});

	it('nennt die Bereiche, die eine Änderung an einer Zeile berührt', async () => {
		const { mappingChangeAreas } = await import('./mappings.ts');
		// nichts geändert
		expect(await mappingChangeAreas(ids.row, target(ids.fin))).toEqual([]);
		// anderes Ziel: der eigene Bereich
		expect(await mappingChangeAreas(ids.row, target(ids.fin, 'Berichte'))).toEqual([ids.fin]);
		// anderer Bereich: beide
		expect((await mappingChangeAreas(ids.row, target(ids.eink))).sort()).toEqual(
			[ids.fin, ids.eink].sort()
		);
		// neue Zeile
		expect(await mappingChangeAreas(null, target(ids.eink))).toEqual([ids.eink]);
		expect(await mappingChangeAreas(null, target(null))).toEqual([]);
		expect(
			await mappingChangeAreas('00000000-0000-4000-8000-00000000ffff', target(ids.fin))
		).toEqual([]);
	});

	it('liest Häkchen und Grund', async () => {
		const { readLateAnswer } = await import('./late-change.ts');
		const form = (o: Record<string, string>) => ({ get: (k: string) => o[k] });
		expect(readLateAnswer(form({}))).toEqual({ ok: false, reason: '', error: '' });
		expect(readLateAnswer(form({ grund: 'Person hat gewechselt' }))).toMatchObject({ ok: false });
		const short = readLateAnswer(form({ spaet: '1', grund: ' x ' }));
		expect(short.ok).toBe(false);
		expect(short.error).toContain('warum du das jetzt noch änderst');
		expect(readLateAnswer(form({ spaet: '1', grund: 'x'.repeat(400) })).ok).toBe(false);
		expect(readLateAnswer(form({ spaet: '1', grund: ' Person hat gewechselt ' }))).toEqual({
			ok: true,
			reason: 'Person hat gewechselt',
			error: ''
		});
	});

	it('kennt die Rolle einer Person und lehnt späte Änderungen in „Bereiche einrichten“ ab', async () => {
		const a = await import('./areas.ts');
		const setup = await import('./setup.ts');
		expect(await a.roleOf(ids.fin, ids.ina)).toBeNull();
		await a.assignRole(ids.fin, ids.ina, 'owner');
		await a.assignRole(ids.fin, ids.ben, 'deputy');
		expect(await a.roleOf(ids.fin, ids.ina)).toBe('owner');
		expect(await a.roleOf(ids.fin, ids.ben)).toBe('deputy');
		// Finanzen steht auf „Ruhephase“
		const role = await setup.setFolderRole(ids.fin, ids.row, 'archive', {
			team: 'Alt',
			channel: ''
		});
		expect(role).toMatchObject({ ok: false, error: expect.stringContaining('hat schon begonnen') });
		expect(await setup.removeFolder(ids.row)).toMatchObject({
			ok: false,
			error: expect.stringContaining('mit Grund')
		});
		expect(
			await setup.addFoldersToArea(ids.fin, [{ sourceId: ids.src, path: 'Neu' }])
		).toMatchObject({ ok: false, error: expect.stringContaining('hat schon begonnen') });
	});
});
