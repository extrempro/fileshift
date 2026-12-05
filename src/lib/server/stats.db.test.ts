/** Statistik über das ganze Projekt gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Statistik', () => {
	const ids: Record<string, string> = {};

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const { areas, findings, folders, scans, sources } = await import('./db/schema.ts');
		const { createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const { eq } = await import('drizzle-orm');
		const db = getDb();
		const [s] = await db
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		ids.src = s.id;
		ids.fin = (await createArea('Finanzen', false)).id;
		ids.eink = (await createArea('Einkauf', false)).id;
		await db.update(areas).set({ phase: 'done' }).where(eq(areas.id, ids.eink));
		const [scan] = await db.insert(scans).values({ status: 'done' }).returning();
		const f = (path: string, bytes: bigint, files: number) => ({
			scanId: scan.id,
			sourceId: s.id,
			path,
			depth: path === '' ? 0 : path.split('/').length,
			bytesTotal: bytes,
			filesTotal: files
		});
		await db
			.insert(folders)
			.values([
				f('', 10000n, 100),
				f('Finanzen', 1000n, 10),
				f('Finanzen/Löhne', 400n, 4),
				f('Finanzen/Alt', 100n, 1),
				f('Einkauf', 5000n, 50),
				f('Lager', 4000n, 40)
			]);
		const target = (
			areaId: string,
			over: Partial<{
				targetKind: 'team' | 'archive' | 'nas';
				teamName: string;
				channelName: string;
				channelType: 'standard' | 'private';
			}> = {}
		) => ({
			targetKind: 'team' as const,
			teamName: 'Finanzen',
			channelName: '',
			channelType: 'standard' as const,
			targetFolder: '',
			areaId,
			...over
		});
		await createMapping(s.id, 'Finanzen', null, target(ids.fin));
		await createMapping(
			s.id,
			'Finanzen/Löhne',
			null,
			target(ids.fin, { channelName: 'Löhne', channelType: 'private' })
		);
		await createMapping(
			s.id,
			'Finanzen/Alt',
			null,
			target(ids.fin, { targetKind: 'archive', teamName: 'Finanzen Archiv' })
		);
		await createMapping(s.id, 'Einkauf', null, target(ids.eink, { teamName: 'Einkauf' }));
		const finding = (path: string, rule: string, status = 'open', severity = 'blocker') => ({
			scanId: scan.id,
			sourceId: s.id,
			path,
			rule,
			severity,
			status
		});
		await db
			.insert(findings)
			.values([
				finding('Finanzen/a?.txt', 'invalid_char'),
				finding('Finanzen/b?.txt', 'invalid_char'),
				finding('Lager/c.txt', 'path_length'),
				finding('Lager/d.txt', 'path_length', 'fixed'),
				finding('Lager/e.txt', 'path_length', 'exception'),
				finding('Lager/f.lnk', 'shortcut', 'open', 'warning')
			]);
	});

	afterAll(closeTestDb);

	it('rechnet Datenmenge, Ziele und Hindernisse über das ganze Projekt', async () => {
		const { projectStats } = await import('./stats.ts');
		const st = (await projectStats())!;
		expect(st.total).toEqual({ bytes: '10000', files: 100 });
		// Finanzen 1000 (davon 400 privater Kanal, 100 Archiv), Einkauf 5000 und abgeschlossen
		expect(st.volume).toEqual({
			done: { bytes: '5000', files: 50 },
			moving: { bytes: '0', files: 0 },
			preparing: { bytes: '1000', files: 10 },
			open: { bytes: '4000', files: 40 }
		});
		expect(st.assigned).toEqual({ bytes: '6000', files: 60 });
		expect(st.areas).toMatchObject({ total: 2, done: 1, overdue: 0 });
		expect(st.stations.reduce((n, s) => n + s.count, 0)).toBe(2);
		expect(st.targets).toEqual({
			teams: 2,
			channels: 0,
			privateChannels: 1,
			archives: 1,
			shareFolders: 0,
			team: { bytes: '5900', files: 59 },
			archive: { bytes: '100', files: 1 },
			share: { bytes: '0', files: 0 }
		});
		expect(st.blockers).toEqual({ open: 3, fixed: 1, exception: 1 });
		expect(st.warnings).toBe(1);
		expect(st.topRules.map((r) => [r.rule, r.n])).toEqual([
			['invalid_char', 2],
			['path_length', 1]
		]);
		expect(st.largestAreas.map((a) => [a.name, a.bytes])).toEqual([
			['Einkauf', '5000'],
			['Finanzen', '1000']
		]);
		expect(st.largestOpen).toEqual([
			{ source: 'Abteilungen', path: 'Lager', bytes: '4000', files: 40 }
		]);
		expect(st.sources).toEqual([
			{ id: ids.src, name: 'Abteilungen', bytes: '10000', files: 100, assignedBytes: '6000' }
		]);
	});

	it('hält je Tag einen Stand fest und liefert den Verlauf', async () => {
		const { loadTrend, projectStats, saveSnapshot, snapshotIfDue } = await import('./stats.ts');
		const st = (await projectStats())!;
		const day1 = new Date('2026-03-01T08:00:00Z');
		const day2 = new Date('2026-03-02T08:00:00Z');
		await saveSnapshot({ ...st, volume: { ...st.volume, done: { bytes: '0', files: 0 } } }, day1);
		expect(await snapshotIfDue(day2)).toBe(true);
		// Am selben Tag kurz danach: nichts Neues; nach sechs Stunden wieder
		expect(await snapshotIfDue(new Date('2026-03-02T09:00:00Z'))).toBe(false);
		// Derselbe Tag überschreibt, statt eine zweite Zeile anzulegen
		await saveSnapshot(st, day2);
		const trend = await loadTrend(day2);
		expect(trend).toEqual([
			{
				day: '2026-03-01',
				bytesTotal: 10000,
				bytesAssigned: 6000,
				bytesDone: 0,
				areas: 2,
				areasDone: 1,
				blockersOpen: 3
			},
			{
				day: '2026-03-02',
				bytesTotal: 10000,
				bytesAssigned: 6000,
				bytesDone: 5000,
				areas: 2,
				areasDone: 1,
				blockersOpen: 3
			}
		]);
		// Älter als zwölf Monate fällt aus dem Verlauf
		expect(await loadTrend(new Date('2027-06-01T00:00:00Z'))).toEqual([]);
	});
});
