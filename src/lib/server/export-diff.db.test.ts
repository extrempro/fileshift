/** Export merken und am Tag des Umzugs vergleichen, gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AreaExport } from './export-plan.ts';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Seit dem letzten Export', () => {
	const ids: Record<string, string> = {};
	const plan = (rows: { path: string; folder: string }[], ready = true): AreaExport => ({
		area: { id: ids.fin, name: 'Finanzen', phase: 'cutover' },
		library: 'Documents',
		rows: rows.map((r) => ({
			mappingId: r.path,
			areaId: ids.fin,
			areaName: 'Finanzen',
			sourceName: 'Abteilungen',
			sourcePath: r.path,
			source: `\\\\nas-a\\abt\\${r.path}`,
			target: 'Team Finanzen',
			site: 'https://example.sharepoint.com/sites/fin',
			folder: r.folder,
			problems: []
		})),
		skipped: [],
		leftovers: [],
		baselineTruncated: false,
		storageProblem: null,
		ready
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
		const [ina] = await db
			.insert(s.accounts)
			.values({
				entraId: '00000000-0000-4000-8000-00000000e201',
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
		const scan = async (paths: string[], at: Date) => {
			const [sc] = await db
				.insert(s.scans)
				.values({ status: 'done', startedAt: at, finishedAt: at })
				.returning();
			await db.insert(s.folders).values(
				paths.map((path) => ({
					scanId: sc.id,
					sourceId: src.id,
					path,
					depth: path === '' ? 0 : path.split('/').length
				}))
			);
			return sc.id;
		};
		ids.scan1 = await scan(
			['', 'Finanzen', 'Finanzen/Alt', 'Marketing'],
			new Date(Date.now() - 3_600_000)
		);
	});

	afterAll(closeTestDb);

	it('merkt sich den Export und vergleicht damit', async () => {
		const m = await import('./export-diff.ts');
		expect(await m.latestSnapshot(ids.fin)).toBeNull();
		let c = (await m.exportChanges(ids.fin, plan([{ path: 'Finanzen', folder: '' }])))!;
		expect(c.snapshot).toBeNull();
		expect(c.deltaReady).toBe(false);

		await m.rememberExport(
			ids.fin,
			m.snapshotRowsOf(plan([{ path: 'Finanzen', folder: '' }])),
			'full',
			ids.ina
		);
		c = (await m.exportChanges(ids.fin, plan([{ path: 'Finanzen', folder: '' }])))!;
		expect(c.snapshot?.kind).toBe('full');
		expect(c.diff).toEqual({ added: [], changed: [], removed: [] });
		expect(c.newFolders).toEqual([]);

		// Neue Zeile und anderes Ziel: Zusatzliste
		c = (await m.exportChanges(
			ids.fin,
			plan([
				{ path: 'Finanzen', folder: 'Allgemein' },
				{ path: 'Neu', folder: '' }
			])
		))!;
		expect(c.diff.added.map((r) => r.sourcePath)).toEqual(['Neu']);
		expect(c.diff.changed).toHaveLength(1);
		expect(c.deltaReady).toBe(true);
		// Nicht bereit: keine Zusatzliste
		expect(
			(await m.exportChanges(ids.fin, plan([{ path: 'Neu', folder: '' }], false)))!.deltaReady
		).toBe(false);
	});

	it('zeigt neue Ordner ohne Zuordnung aus dem Scan nach dem Export', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const m = await import('./export-diff.ts');
		const db = getDb();
		const at = new Date();
		const [sc] = await db
			.insert(s.scans)
			.values({ status: 'done', startedAt: at, finishedAt: at })
			.returning();
		await db.insert(s.folders).values(
			[
				'',
				'Finanzen',
				'Finanzen/Alt',
				'Finanzen/Neu im Ordner',
				'Marketing',
				'Projekte 2027',
				'Projekte 2027/Unter'
			].map((path) => ({
				scanId: sc.id,
				sourceId: ids.src,
				path,
				depth: path === '' ? 0 : path.split('/').length
			}))
		);
		const c = (await m.exportChanges(ids.fin, plan([{ path: 'Finanzen', folder: '' }])))!;
		// Neu unter einer Zeile zieht von selbst mit; nur der oberste neue Ordner ohne Zuordnung zählt
		expect(c.newFolders).toEqual([{ sourceName: 'Abteilungen', path: 'Projekte 2027' }]);
		expect(c.moreNewFolders).toBe(false);
		expect(c.scanBeforeLock).toBe(false);

		// Schreibschutz nach dem letzten Scan: neu scannen
		await db
			.insert(s.writeLocks)
			.values({ areaId: ids.fin, lockedAt: new Date(Date.now() + 60_000) });
		expect(
			(await m.exportChanges(ids.fin, plan([{ path: 'Finanzen', folder: '' }])))!.scanBeforeLock
		).toBe(true);
	});

	it('zählt Exporte und benennt die Dateien eindeutig', async () => {
		const m = await import('./export-diff.ts');
		expect(await m.exportCount(ids.fin)).toBe(1);
		expect((await m.lastExports([ids.fin, '00000000-0000-4000-8000-000000000000'])).size).toBe(1);
		expect(await m.lastExports([])).toEqual(new Map());
		const day = new Date('2026-12-06T23:30:00Z');
		expect(m.exportFileName('Finanzen & Co', 2, 'full', day)).toBe(
			'migration-manager-Finanzen_Co-2026-12-07-2.csv'
		);
		expect(m.exportFileName('Einkauf', 3, 'delta', day)).toBe(
			'migration-manager-Einkauf-2026-12-07-3-zusatz.csv'
		);
	});
});
