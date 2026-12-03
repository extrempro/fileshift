/** Quelle löschen gegen eine echte Datenbank. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Quelle löschen', () => {
	const ids: Record<string, string> = {};

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const db = getDb();
		ids.actor = (
			await upsertAccountFromLogin({
				entraId: '00000000-0000-4000-8000-00000000dd01',
				displayName: 'Ina Beispiel',
				userPrincipalName: 'ina@example.com'
			})
		).id;
		const source = async (name: string) =>
			(
				await db
					.insert(s.sources)
					.values({ name, uncPath: `\\\\nas-a\\${name}`, containerPath: `/mnt/quellen/${name}` })
					.returning()
			)[0].id;
		ids.a = await source('abteilungen');
		ids.b = await source('transfer');
		ids.area = (await createArea('Finanzen', false)).id;
		const [scan] = await db.insert(s.scans).values({ status: 'done' }).returning();
		for (const sourceId of [ids.a, ids.b]) {
			await db.insert(s.folders).values({ scanId: scan.id, sourceId, path: 'Finanzen', depth: 1 });
			await db
				.insert(s.files)
				.values({ scanId: scan.id, sourceId, path: 'Finanzen/a.txt', bytes: 1n });
			await db.insert(s.findings).values({
				scanId: scan.id,
				sourceId,
				path: 'Finanzen/a.txt',
				rule: 'invalid_char',
				severity: 'blocker'
			});
			await createMapping(sourceId, 'Finanzen', null, {
				areaId: ids.area,
				targetKind: 'team',
				teamName: 'Finanzen',
				channelName: '',
				channelType: 'standard',
				targetFolder: ''
			});
		}
	});
	afterAll(closeTestDb);

	it('zeigt, was an der Quelle hängt', async () => {
		const { sourceUsage } = await import('./source-delete.ts');
		expect(await sourceUsage(ids.a)).toMatchObject({
			files: 1,
			findings: 1,
			folders: 1,
			mappings: 1,
			provisioned: 0,
			pending: false
		});
		expect(await sourceUsage('00000000-0000-4000-8000-00000000ffff')).toBeNull();
	});

	it('verlangt den Namen und sperrt, sobald etwas angelegt ist', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { requestSourceDeletion } = await import('./source-delete.ts');
		const db = getDb();
		expect(await requestSourceDeletion(ids.a, 'Abteilungen', ids.actor)).toBe('wrong-name');
		expect(
			await requestSourceDeletion('00000000-0000-4000-8000-00000000ffff', 'x', ids.actor)
		).toBe('not-found');
		await db
			.update(s.mappings)
			.set({ status: 'provisioned' })
			.where(eq(s.mappings.sourceId, ids.b));
		expect(await requestSourceDeletion(ids.b, 'transfer', ids.actor)).toBe('provisioned');
		expect(await db.select().from(s.jobs)).toEqual([]);
	});

	it('pausiert sofort, löscht im Hintergrund und lässt die andere Quelle unberührt', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { deleteSourceNow, pendingSourceDeletions, requestSourceDeletion, sourceUsage } =
			await import('./source-delete.ts');
		const db = getDb();
		expect(await requestSourceDeletion(ids.a, ' abteilungen ', ids.actor)).toBe('queued');
		expect(await requestSourceDeletion(ids.a, 'abteilungen', ids.actor)).toBe('already');
		expect([...(await pendingSourceDeletions())]).toEqual([ids.a]);
		const [paused] = await db.select().from(s.sources).where(eq(s.sources.id, ids.a));
		expect(paused.active).toBe(false);
		const [job] = await db.select().from(s.jobs);
		expect(job).toMatchObject({
			type: 'delete_source',
			payload: { sourceId: ids.a, accountId: ids.actor }
		});

		expect(await deleteSourceNow(ids.a, ids.actor)).toBe(true);
		expect(await sourceUsage(ids.a)).toBeNull();
		for (const table of [s.files, s.findings, s.folders, s.mappings]) {
			const rows = await db.select().from(table);
			expect(rows.map((r) => r.sourceId)).toEqual([ids.b]);
		}
		// Der Bereich bleibt
		expect(await db.select().from(s.areas)).toHaveLength(1);
		const log = await db.select().from(s.auditLog);
		expect(log.map((l) => l.action)).toEqual(
			expect.arrayContaining(['quelle.loeschen_angestossen', 'quelle.geloescht'])
		);
		// Schon weg: kein Fehler; gesperrte Quelle: Abbruch
		expect(await deleteSourceNow(ids.a, null)).toBe(false);
		await expect(deleteSourceNow(ids.b, null)).rejects.toThrow('Team oder Kanal');
	});
});
