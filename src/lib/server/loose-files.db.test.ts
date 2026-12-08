/** Dateien ohne Ziel gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Dateien ohne Ziel', () => {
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
		ids.src = src.id;
		const [sc] = await db
			.insert(s.scans)
			.values({ status: 'done', finishedAt: new Date() })
			.returning();
		const folder = (path: string, filesDirect: number) => ({
			scanId: sc.id,
			sourceId: src.id,
			path,
			depth: path === '' ? 0 : path.split('/').length,
			filesDirect
		});
		await db
			.insert(s.folders)
			.values([
				folder('', 2),
				folder('Sammel', 3),
				folder('Sammel/Finanzen', 5),
				folder('Sammel/Leer', 0),
				folder('Marketing', 1)
			]);
		await db.insert(s.splitFolders).values({ sourceId: src.id, path: 'Sammel' });
		ids.fin = (await createArea('Finanzen', false)).id;
		await createMapping(src.id, 'Sammel/Finanzen', null, {
			areaId: ids.fin,
			targetKind: 'team',
			teamName: 'Finanzen',
			channelName: '',
			channelType: 'standard',
			targetFolder: ''
		});
	});

	afterAll(closeTestDb);

	it('zählt Dateien in der obersten Ebene und im Sammelordner, nicht in zugeordneten Ordnern', async () => {
		const { looseFiles } = await import('./loose-files.ts');
		const r = await looseFiles();
		expect(r.folders.map((f) => [f.path, f.files])).toEqual([
			['', 2],
			['Sammel', 3]
		]);
		expect(r.files).toBe(5);
		expect(r.moved).toEqual([]);
	});

	it('meldet Laufwerke, deren Bereiche alle umgezogen sind', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		await getDb().update(s.areas).set({ phase: 'cutover' }).where(eq(s.areas.id, ids.fin));
		const { looseFiles } = await import('./loose-files.ts');
		expect((await looseFiles()).moved).toEqual([{ sourceId: ids.src, sourceName: 'Abteilungen' }]);
	});
});
