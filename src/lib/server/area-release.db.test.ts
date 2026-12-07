/** Bereichsansicht Schritt 5 (Freigeben) gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Bereichsansicht: Freigeben', () => {
	const ids: Record<string, string> = {};
	const target = (extra: object = {}) => ({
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
		const { accounts, findings, folders, principals, scans, sources } =
			await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { assignRole, createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const db = getDb();
		const [s] = await db
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		ids.source = s.id;
		for (const [i, key] of ['ina', 'max', 'lea'].entries()) {
			const a = await upsertAccountFromLogin({
				entraId: `00000000-0000-4000-8000-0000000000f${i}`,
				displayName: `${key} Beispiel`,
				userPrincipalName: `${key}@example.com`
			});
			// Konto auch im lokalen Verzeichnis: kann Rechte auf dem Laufwerk bekommen
			await db
				.update(accounts)
				.set({ onPremSid: `S-1-5-21-1-2-3-300${i}` })
				.where(eq(accounts.id, a.id));
			ids[key] = a.id;
		}
		await db.insert(principals).values({
			sid: 'S-1-5-21-1-2-3-1001',
			kind: 'group',
			name: 'Finanzen',
			members: [ids.ina, ids.lea]
		});
		const [scan] = await db.insert(scans).values({ status: 'done' }).returning();
		ids.scan = scan.id;
		await db.insert(folders).values({
			scanId: scan.id,
			sourceId: s.id,
			path: 'Finanzen',
			depth: 1,
			filesTotal: 5,
			acl: {
				explicit: true,
				protected: false,
				entries: [{ sid: 'S-1-5-21-1-2-3-1001', right: 'change', type: 'allow', inherited: false }]
			}
		});
		await db.insert(findings).values([
			{
				scanId: scan.id,
				sourceId: s.id,
				path: 'Finanzen/a:b.txt',
				rule: 'invalid_char',
				severity: 'blocker'
			},
			{
				scanId: scan.id,
				sourceId: s.id,
				path: 'Finanzen/x.accdb',
				rule: 'type_access',
				severity: 'warning'
			}
		]);
		ids.area = (await createArea('Finanzen', false)).id;
		await assignRole(ids.area, ids.ina, 'owner');
		await assignRole(ids.area, ids.max, 'deputy');
		ids.m1 = (await createMapping(s.id, 'Finanzen', null, target())).id;
	});

	afterAll(closeTestDb);

	it('Checkliste: erst fertig, wenn alle vier Schritte erledigt sind', async () => {
		const { getDb } = await import('./db/index.ts');
		const { findings } = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		const { areaChecklist, releaseArea } = await import('./area-release.ts');
		const { confirmAll } = await import('./area-view.ts');
		const { acceptSuggested } = await import('./area-access.ts');
		const { acceptSpecialSuggestions } = await import('./area-special.ts');
		let c = await areaChecklist(ids.area);
		expect(c.steps.map((s) => s.ok)).toEqual([false, false, false, false]);
		expect(c.ready).toBe(false);
		// Je Schritt die offene Zahl für „Was auf dich wartet“
		expect(c.steps[0].todo).toMatchObject({ text: 'Ordner prüfen' });
		expect(c.steps[1].todo).toEqual({ count: 1, text: 'Einträge bereinigen' });
		expect(await releaseArea(ids.area, ids.ina)).toBe('not-ready');

		await confirmAll(ids.area);
		await acceptSuggested(ids.area, 'team:Finanzen', ids.ina);
		await acceptSpecialSuggestions(ids.area, ids.ina);
		c = await areaChecklist(ids.area);
		// Sonderfall „bleibt auf dem Laufwerk“: Rechte für lea noch offen; Blocker noch da
		expect(c.steps.map((s) => s.ok)).toEqual([true, false, true, false]);
		expect(c.steps[1].detail).toContain('1 Eintrag muss');
		expect(c.steps[0].todo).toBeNull();
		expect(c.steps[3].todo).toEqual({ count: 1, text: 'Personen für die Ablage festlegen' });

		const { saveShareRights } = await import('./area-special.ts');
		await saveShareRights(ids.area, new Map([[ids.lea, 'read']]));
		// Blocker behoben: als Ausnahme anerkannt
		await getDb()
			.update(findings)
			.set({ status: 'exception' })
			.where(eq(findings.rule, 'invalid_char'));
		c = await areaChecklist(ids.area);
		expect(c.steps.map((s) => s.ok)).toEqual([true, true, true, true]);
		expect(c.ready).toBe(true);
	});

	it('nur Verantwortliche geben frei; danach folgen Bereich und Zeilen', async () => {
		const { getDb } = await import('./db/index.ts');
		const { mappings } = await import('./db/schema.ts');
		const { isAreaLocked } = await import('./release-state.ts');
		const { releaseArea, releaseState, withdrawRelease } = await import('./area-release.ts');
		const status = async () => (await getDb().select().from(mappings))[0].status;
		expect(await releaseArea(ids.area, ids.max)).toBe('not-owner'); // Vertretung
		expect(await releaseArea(ids.area, ids.lea)).toBe('not-owner'); // nicht zugewiesen
		expect(await withdrawRelease(ids.area, ids.ina)).toBe('none');
		expect(await isAreaLocked(ids.area)).toBe(false);

		expect(await releaseArea(ids.area, ids.ina)).toBe('ok');
		expect(await releaseArea(ids.area, ids.ina)).toBe('already');
		let state = await releaseState(ids.area);
		expect(state).toMatchObject({ released: true, locked: true });
		expect(state.owners[0].releasedAt).not.toBeNull();
		expect(await status()).toBe('released');

		expect(await withdrawRelease(ids.area, ids.max)).toBe('not-owner');
		expect(await withdrawRelease(ids.area, ids.ina)).toBe('ok');
		state = await releaseState(ids.area);
		expect(state).toMatchObject({ released: false, locked: false });
		expect(await status()).toBe('agreed');
	});

	it('gemeinsamer Bereich: erst freigegeben, wenn alle Verantwortlichen freigegeben haben', async () => {
		const { assignRole, removeRole, updateArea } = await import('./areas.ts');
		const { releaseArea, releaseState } = await import('./area-release.ts');
		await updateArea(ids.area, 'Finanzen', true);
		await assignRole(ids.area, ids.lea, 'owner');
		expect(await releaseArea(ids.area, ids.ina)).toBe('ok');
		expect(await releaseState(ids.area)).toMatchObject({ released: false, locked: true });
		expect(await releaseArea(ids.area, ids.lea)).toBe('ok');
		expect(await releaseState(ids.area)).toMatchObject({ released: true });
		// kommt eine verantwortliche Person dazu, fehlt deren Freigabe
		await assignRole(ids.area, ids.max, 'owner');
		expect(await releaseState(ids.area)).toMatchObject({ released: false, locked: true });
		await removeRole(ids.area, ids.max);
		expect(await releaseState(ids.area)).toMatchObject({ released: true });
	});

	it('ändert die IT das Ziel, sind alle Freigaben aufgehoben', async () => {
		const { getDb } = await import('./db/index.ts');
		const { mappings } = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		const { updateMapping, createMapping, getMapping } = await import('./mappings.ts');
		const { releaseArea, releaseState, withdrawRelease, areasOverview } =
			await import('./area-release.ts');
		const { confirmAll } = await import('./area-view.ts');
		await updateMapping(ids.m1, target({ teamName: 'Finanzen neu' }));
		expect(await releaseState(ids.area)).toMatchObject({ released: false, locked: false });
		expect((await getMapping(ids.m1))!.status).toBe('draft');

		// Entscheidungen zu Schritt 3 gehören zum alten Team: neu bestätigen und entscheiden
		await confirmAll(ids.area);
		const { acceptSuggested } = await import('./area-access.ts');
		await acceptSuggested(ids.area, 'team:Finanzen neu', ids.ina);
		expect(await releaseArea(ids.area, ids.ina)).toBe('ok');
		expect(await releaseArea(ids.area, ids.lea)).toBe('ok');
		// neue Zeile im Bereich hebt die Freigabe ebenfalls auf
		await createMapping(ids.source, 'Finanzen/Neu', null, target({ teamName: 'Finanzen neu' }));
		expect(await releaseState(ids.area)).toMatchObject({ released: false, locked: false });

		await confirmAll(ids.area);
		expect(await releaseArea(ids.area, ids.ina)).toBe('ok');
		const overview = await areasOverview();
		expect(overview[0]).toMatchObject({
			name: 'Finanzen',
			released: false,
			owners: 2,
			ownersReleased: 1
		});
		// hat die IT schon angelegt, lässt sich nichts mehr zurücknehmen
		await getDb().update(mappings).set({ status: 'provisioned' }).where(eq(mappings.id, ids.m1));
		expect(await withdrawRelease(ids.area, ids.ina)).toBe('too-late');
	});
});
