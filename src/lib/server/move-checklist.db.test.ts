/** Umzugs-Checkliste gegen eine echte Datenbank: Stand sammeln, Bestätigungen. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Umzugs-Checkliste', () => {
	const ids: Record<string, string> = {};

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
		const [ina] = await db
			.insert(s.accounts)
			.values({
				entraId: '00000000-0000-4000-8000-00000000e301',
				displayName: 'Ina Beispiel',
				userPrincipalName: 'ina.beispiel@example.com'
			})
			.returning();
		ids.ina = ina.id;
		ids.fin = (await createArea('Finanzen', false)).id;
		await createMapping(src.id, 'Finanzen', null, {
			areaId: ids.fin,
			targetKind: 'team',
			teamName: 'Finanzen',
			channelName: '',
			channelType: 'standard',
			targetFolder: ''
		});
	});

	afterAll(closeTestDb);

	it('sammelt den Stand und hält Bestätigungen fest', async () => {
		const m = await import('./move-checklist.ts');
		expect(await m.moveChecklist('00000000-0000-4000-8000-000000000000')).toBeNull();
		let list = (await m.moveChecklist(ids.fin))!;
		expect(list.area).toMatchObject({ name: 'Finanzen', released: false });
		// Vor der Freigabe ist keine Phase dran
		expect(list.phases.map((p) => p.state)).toEqual(['later', 'later', 'later', 'later', 'later']);
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		await getDb().update(s.areas).set({ releaseStatus: 'released' }).where(eq(s.areas.id, ids.fin));
		list = (await m.moveChecklist(ids.fin))!;
		expect(list.phases.map((p) => p.state)).toEqual(['now', 'later', 'later', 'later', 'later']);
		const find = (key: string) => list.phases.flatMap((p) => p.tasks).find((t) => t.key === key)!;
		expect(find('teams')).toMatchObject({ done: false, text: expect.stringContaining('0 von 1') });

		await m.confirmTask(ids.fin, 'mm_scan', ids.ina);
		await m.confirmTask(ids.fin, 'mm_scan', ids.ina);
		list = (await m.moveChecklist(ids.fin))!;
		expect(find('mm_scan').doneNote).toMatch(/^Bestätigt von Ina Beispiel am /);
		expect(await m.withdrawTask(ids.fin, 'mm_scan')).toBe(true);
		expect(await m.withdrawTask(ids.fin, 'mm_scan')).toBe(false);
		list = (await m.moveChecklist(ids.fin))!;
		expect(find('mm_scan').done).toBe(false);
	});

	it('erkennt einen Scan nach dem Schreibschutz', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		const m = await import('./move-checklist.ts');
		const db = getDb();
		await db
			.update(s.areas)
			.set({ phase: 'cutover', cutoverDate: new Date() })
			.where(eq(s.areas.id, ids.fin));
		const lockedAt = new Date(Date.now() - 60_000);
		await db.insert(s.writeLocks).values({ areaId: ids.fin, lockedAt, checkedAt: lockedAt });
		const scanTask = async () =>
			(await m.moveChecklist(ids.fin))!.phases
				.flatMap((p) => p.tasks)
				.find((t) => t.key === 'scan')!;
		await db.insert(s.scans).values({
			status: 'done',
			startedAt: new Date(Date.now() - 120_000),
			finishedAt: new Date(Date.now() - 90_000)
		});
		expect((await scanTask()).done).toBe(false);
		await db
			.insert(s.scans)
			.values({ status: 'done', startedAt: new Date(), finishedAt: new Date() });
		expect((await scanTask()).done).toBe(true);
	});

	it('sagt Entfernen und Freischalten, worauf sie warten', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		const m = await import('./move-checklist.ts');
		const db = getDb();
		await db.update(s.areas).set({ phase: 'quiet' }).where(eq(s.areas.id, ids.fin));
		expect(await m.cutoverWait(ids.fin, 'cleanup')).toContain('erst am Tag des Umzugs');
		expect(await m.cutoverWait(ids.fin, 'members')).toContain('erst am Tag des Umzugs');
		// Am Tag des Umzugs ohne Nacharbeit: Nichts steht im Weg
		await db.update(s.areas).set({ phase: 'cutover' }).where(eq(s.areas.id, ids.fin));
		expect(await m.cutoverWait(ids.fin, 'members')).toBeNull();
		await db.update(s.areas).set({ phase: 'done' }).where(eq(s.areas.id, ids.fin));
		expect(await m.cutoverWait(ids.fin, 'cleanup')).toBeNull();
		expect(await m.cutoverWait('00000000-0000-4000-8000-000000000000', 'cleanup')).toContain(
			'nicht mehr'
		);
	});
});
