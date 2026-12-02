/** Bereichsansicht Schritt 1 und Rückfragen gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Bereichsansicht: Struktur prüfen', () => {
	const ids: Record<string, string> = {};
	const team = (extra: object = {}) => ({
		targetKind: 'team' as const,
		teamName: 'Finanzen',
		channelName: '',
		channelType: 'standard' as const,
		targetFolder: '',
		areaId: ids.area,
		...extra
	});

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const { sources } = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const [s] = await getDb()
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		const a = await upsertAccountFromLogin({
			entraId: '00000000-0000-4000-8000-0000000000c1',
			displayName: 'Ina Beispiel',
			userPrincipalName: 'ina@example.com'
		});
		ids.ina = a.id;
		ids.area = (await createArea('Finanzen', false)).id;
		ids.other = (await createArea('Einkauf', false)).id;
		ids.m1 = (await createMapping(s.id, 'Finanzen', null, team())).id;
		ids.m2 = (
			await createMapping(
				s.id,
				'Finanzen/Löhne',
				null,
				team({ channelName: 'Löhne', channelType: 'private' })
			)
		).id;
		ids.foreign = (
			await createMapping(s.id, 'Einkauf', null, team({ teamName: 'Einkauf', areaId: ids.other }))
		).id;
	});

	afterAll(closeTestDb);

	it('zeigt nur die Zeilen des eigenen Bereichs', async () => {
		const v = await import('./area-view.ts');
		const rows = await v.areaStructure(ids.area);
		expect(rows.map((r) => [r.sourcePath, r.agreed, r.openWish])).toEqual([
			['Finanzen', false, false],
			['Finanzen/Löhne', false, false]
		]);
		expect(v.structureProgress(rows)).toEqual({ total: 2, agreed: 0, done: false });
		expect(v.structureProgress([])).toEqual({ total: 0, agreed: 0, done: false });
	});

	it('bestätigen, zurücknehmen; fremde Zeilen sind tabu', async () => {
		const v = await import('./area-view.ts');
		expect(await v.confirmMapping(ids.area, ids.foreign)).toBeNull();
		expect(await v.requestChange(ids.area, ids.foreign, 'bitte anders', ids.ina)).toBeNull();
		expect(await v.unconfirmMapping(ids.area, ids.foreign)).toBeNull();
		expect(await v.confirmMapping(ids.area, ids.m1)).toMatchObject({ sourcePath: 'Finanzen' });
		expect(await v.confirmMapping(ids.area, ids.m1)).toBeNull();
		expect((await v.areaStructure(ids.area))[0].agreed).toBe(true);
		expect(await v.unconfirmMapping(ids.area, ids.m1)).not.toBeNull();
		expect((await v.areaStructure(ids.area))[0].agreed).toBe(false);
	});

	it('Änderungswunsch: Zeile wieder offen, „Alles passt“ lässt sie aus', async () => {
		const v = await import('./area-view.ts');
		const r = await import('./requests.ts');
		expect(r.validateRequestText(' a ')).not.toBeNull();
		expect(r.validateRequestText('x'.repeat(2001))).not.toBeNull();
		expect(r.validateRequestText('Bitte eigener Kanal')).toBeNull();
		await v.confirmMapping(ids.area, ids.m2);
		const wish = await v.requestChange(ids.area, ids.m2, '  Bitte anderer Name  ', ids.ina);
		ids.wish = wish!.id;
		expect(wish).toMatchObject({
			kind: 'change',
			reference: ids.m2,
			text: 'Bitte anderer Name',
			status: 'open'
		});
		expect(await r.openRequestCount()).toBe(1);

		expect((await v.confirmAll(ids.area)).map((x) => x.id)).toEqual([ids.m1]);
		const rows = await v.areaStructure(ids.area);
		expect(rows.map((x) => [x.agreed, x.openWish])).toEqual([
			[true, false],
			[false, true]
		]);
		// der andere Bereich bleibt unberührt
		expect((await v.areaStructure(ids.other))[0].agreed).toBe(false);
	});

	it('IT antwortet und erledigt; der Bereich sieht die Antwort', async () => {
		const v = await import('./area-view.ts');
		const r = await import('./requests.ts');
		const list = await r.listRequests();
		expect(list).toHaveLength(1);
		expect(list[0]).toMatchObject({
			areaName: 'Finanzen',
			createdByName: 'Ina Beispiel',
			mappingId: ids.m2,
			mappingPath: 'Finanzen/Löhne'
		});
		expect(await r.answerRequest(ids.wish, 'Machen wir.', ids.ina)).toMatchObject({
			status: 'answered'
		});
		expect(await r.openRequestCount()).toBe(0);
		const row = (await v.areaStructure(ids.area))[1];
		expect(row.openWish).toBe(false);
		expect(row.wishes[0]).toMatchObject({ answer: 'Machen wir.', status: 'answered' });
		// jetzt lässt sich die Zeile bestätigen
		expect(await v.confirmMapping(ids.area, ids.m2)).not.toBeNull();

		expect(await r.closeRequest(ids.wish)).toMatchObject({ status: 'closed' });
		expect(await r.closeRequest(ids.wish)).toBeNull();
		expect(await r.answerRequest(ids.wish, 'nochmal', ids.ina)).toBeNull();
		expect((await v.areaStructure(ids.area))[1].wishes).toEqual([]);
		expect(await r.listRequests()).toEqual([]);
		expect(await r.listRequests(['closed'])).toHaveLength(1);
	});

	it('ändert die IT das Ziel, muss der Bereich neu bestätigen', async () => {
		const v = await import('./area-view.ts');
		const { updateMapping } = await import('./mappings.ts');
		// nur der Bereich geändert: Bestätigung bleibt
		await updateMapping(ids.m1, team());
		expect((await v.areaStructure(ids.area))[0].agreed).toBe(true);
		await updateMapping(ids.m1, team({ teamName: 'Finanzen und Controlling' }));
		const rows = await v.areaStructure(ids.area);
		expect(rows[0].agreed).toBe(false);
		expect(v.structureProgress(rows)).toEqual({ total: 2, agreed: 1, done: false });
	});
});
