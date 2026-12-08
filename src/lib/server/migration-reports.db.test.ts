/** Berichte von Migration Manager gegen eine echte Datenbank. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

const HEAD =
	'Task name,Status,Source,Destination,Total scanned items,Total to be migrated items,Migrated items,Items not migrated,Total bytes,Total GB,Migrated bytes,Migrated GB,Agent,Duration,TaskID,Task failure reason,Agent group';
const FAIL_HEAD =
	'Source,Destination,Item name,Extension,Item size,Content type,Status,Result category,Message,Error code';
const UNC = '\\\\nas-a\\abt';

describe.skipIf(!testDbUrl)('Berichte von Migration Manager', () => {
	const ids: Record<string, string> = {};

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const db = getDb();
		const [src] = await db
			.insert(s.sources)
			.values({ name: 'Abteilungen', uncPath: UNC, containerPath: '/mnt/quellen/abt' })
			.returning();
		ids.actor = (
			await upsertAccountFromLogin({
				entraId: '00000000-0000-4000-8000-000000000a11',
				displayName: 'Ina Beispiel',
				userPrincipalName: 'ina@example.com'
			})
		).id;
		ids.area = (await createArea('Finanzen', false)).id;
		await db.update(s.areas).set({ phase: 'quiet' }).where(eq(s.areas.id, ids.area));
		const target = (channelName: string) => ({
			areaId: ids.area,
			targetKind: 'team' as const,
			teamName: 'Finanzen',
			channelName,
			channelType: 'standard' as const,
			targetFolder: ''
		});
		ids.fin = (await createMapping(src.id, 'Finanzen', null, target(''))).id;
		ids.ber = (await createMapping(src.id, 'Finanzen/Berichte', null, target('Berichte'))).id;
		await db.update(s.mappings).set({ status: 'provisioned' });
		const [scan] = await db.insert(s.scans).values({ status: 'done' }).returning();
		await db.insert(s.folders).values([
			{ scanId: scan.id, sourceId: src.id, path: 'Finanzen', depth: 1, filesTotal: 120 },
			{ scanId: scan.id, sourceId: src.id, path: 'Finanzen/Berichte', depth: 2, filesTotal: 20 }
		]);
	});
	afterAll(closeTestDb);

	const statuses = async () => {
		const { getDb } = await import('./db/index.ts');
		const { mappings } = await import('./db/schema.ts');
		const rows = await getDb().select().from(mappings).orderBy(mappings.sourcePath);
		return rows.map((m) => m.status);
	};

	it('zeigt ohne Bericht alles als offen', async () => {
		const { areaReconciliation } = await import('./migration-reports.ts');
		const v = (await areaReconciliation(ids.area))!;
		expect(v.rows.map((r) => [r.sourcePath, r.scanFiles, r.verdict])).toEqual([
			['Finanzen', 120, 'missing'],
			['Finanzen/Berichte', 20, 'missing']
		]);
		expect(v.complete).toBe(false);
		expect(await areaReconciliation('00000000-0000-4000-8000-00000000ffff')).toBeNull();
	});

	it('übernimmt die Zusammenfassung und setzt den Stand der Zeilen', async () => {
		const { importSummary, areaReconciliation } = await import('./migration-reports.ts');
		expect(await importSummary(ids.area, 'a,b\n1,2', ids.actor)).toMatchObject({ ok: false });
		const csv = [
			HEAD,
			// andere Schreibweise und Schrägstrich am Ende: gehört trotzdem zur Zeile
			`Finanzen,Success,${UNC.toUpperCase()}\\Finanzen\\,https://example.sharepoint.com/sites/Finanzen,125,120,120,0,5000,0,5000,0,pc-1,3,t1,,Standard`,
			`Berichte,Failure,${UNC}\\Finanzen\\Berichte,https://example.sharepoint.com/sites/Finanzen,20,20,17,3,100,0,80,0,pc-1,1,t2,Some items failed,Standard`,
			`Fremd,Success,${UNC}\\Einkauf,https://example.sharepoint.com/sites/Einkauf,1,1,1,0,1,0,1,0,pc-1,1,t3,,Standard`
		].join('\r\n');
		const r = await importSummary(ids.area, csv, ids.actor);
		expect(r).toMatchObject({
			ok: true,
			matched: 2,
			unmatched: [`${UNC}\\Einkauf`],
			unmatchedCount: 1
		});
		// Gegenprobe: Die fremde Zeile gehört zu keinem Bereich; die Ziele zeigen auf die Site ohne Bibliothek und Ordner
		if (!r?.ok) throw new Error('Import fehlgeschlagen');
		expect(r.check?.unknown).toEqual([`${UNC}\\Einkauf`]);
		expect(r.check?.missing).toEqual([]);
		const { latestReportCheck } = await import('./migration-reports.ts');
		const { firstReportAt } = await import('./migration-reports.ts');
		expect(await firstReportAt(ids.area)).toBeInstanceOf(Date);
		expect(await firstReportAt('00000000-0000-4000-8000-00000000ffff')).toBeNull();
		const saved = (await latestReportCheck(ids.area))!;
		expect(saved).toMatchObject({ clean: false, tasks: 3 });
		expect(saved.result?.unknown).toEqual([`${UNC}\\Einkauf`]);
		expect(await statuses()).toEqual(['migrated', 'provisioned']);
		const v = (await areaReconciliation(ids.area))!;
		expect(v.rows.map((x) => [x.verdict, x.task?.migrated, x.task?.notMigrated])).toEqual([
			['ok', 120, 0],
			['failed', 17, 3]
		]);
		expect(v.summary).toEqual({ ok: 1, accepted: 0, failed: 1, running: 0, missing: 0 });
		expect(v.rows[1].task?.failureReason).toBe('Some items failed');
		expect(v.complete).toBe(false);

		// Die IT-Verwaltung nimmt die 3 fehlenden Dateien hin: zählt für den Abschluss
		const { acceptTask, withdrawAcceptance } = await import('./migration-reports.ts');
		const okRow = v.rows[0].mappingId;
		const badRow = v.rows[1].mappingId;
		expect(await acceptTask(ids.area, okRow, 'Grund', ids.actor)).toMatchObject({
			error: expect.stringContaining('nur, wenn')
		});
		expect(
			await acceptTask(ids.area, '00000000-0000-4000-8000-00000000ffff', 'Grund', ids.actor)
		).toMatchObject({ error: expect.stringContaining('nicht zu diesem Bereich') });
		expect(await acceptTask(ids.area, badRow, ' Alte Sicherungen ', ids.actor)).toEqual({
			notMigrated: 3
		});
		let a = (await areaReconciliation(ids.area))!;
		expect(a.rows[1]).toMatchObject({
			verdict: 'accepted',
			accepted: { notMigrated: 3, reason: 'Alte Sicherungen' }
		});
		expect(a.complete).toBe(true);
		expect(await statuses()).toEqual(['migrated', 'migrated']);
		expect(await withdrawAcceptance(ids.area, badRow)).toBe(true);
		expect(await withdrawAcceptance(ids.area, badRow)).toBe(false);
		a = (await areaReconciliation(ids.area))!;
		expect(a.rows[1].verdict).toBe('failed');
		expect(await statuses()).toEqual(['migrated', 'provisioned']);
		await acceptTask(ids.area, badRow, 'Alte Sicherungen', ids.actor);

		// Ein späterer Bericht mit Fehlern nimmt „migriert“ zurück, ein guter setzt es
		const next = [
			HEAD,
			`Finanzen,Failure,${UNC}\\Finanzen,x,125,120,119,1,1,0,1,0,pc-1,3,t1,,Standard`,
			`Berichte,Success,${UNC}\\Finanzen\\Berichte,x,20,20,20,0,1,0,1,0,pc-1,1,t2,,Standard`
		].join('\n');
		await importSummary(ids.area, next, ids.actor);
		expect(await statuses()).toEqual(['provisioned', 'migrated']);
		// Meldet ein Bericht mehr Fehlendes als hingenommen, ist es wieder offen
		const worse = [
			HEAD,
			`Finanzen,Success,${UNC}\\Finanzen,x,125,120,120,0,1,0,1,0,pc-1,3,t1,,Standard`,
			`Berichte,Failure,${UNC}\\Finanzen\\Berichte,x,20,20,15,5,1,0,1,0,pc-1,1,t2,,Standard`
		].join('\n');
		await importSummary(ids.area, worse, ids.actor);
		expect(await statuses()).toEqual(['migrated', 'provisioned']);
		expect((await areaReconciliation(ids.area))!.rows[1].verdict).toBe('failed');
	});

	it('übernimmt Fehler, ordnet sie dem tiefsten Ordner zu und ersetzt ältere', async () => {
		const { importFailures, areaFailures, areaReconciliation } =
			await import('./migration-reports.ts');
		const row = (path: string, name: string, category: string, message: string) =>
			`${path},https://example.sharepoint.com/sites/Finanzen,${name},x,1,File,Failed,${category},${message},0x1`;
		const csv = [
			FAIL_HEAD,
			row(
				`${UNC}\\Finanzen\\Plan.xlsx`,
				'Plan.xlsx',
				'IN USE',
				'The file is being used by another process'
			),
			// Quelle ist hier der Ordner der Aufgabe, der Name steht daneben
			row(
				`${UNC}\\Finanzen\\Berichte`,
				'a:b.txt',
				'NAME',
				'The item name contains invalid characters'
			),
			row(`${UNC}\\Finanzen\\Berichte\\x.bin`, 'x.bin', 'OTHER', 'Etwas Unerwartetes'),
			row(`${UNC}\\Einkauf\\y.txt`, 'y.txt', 'NAME', 'invalid')
		].join('\n');
		const r = await importFailures(ids.area, csv);
		expect(r).toMatchObject({ ok: true, matched: 3, unmatchedCount: 1 });
		const list = await areaFailures(ids.area);
		expect(list.map((f) => [f.path, f.kind])).toEqual([
			[`${UNC}\\Finanzen\\Berichte\\a:b.txt`, 'permanent'],
			[`${UNC}\\Finanzen\\Berichte\\x.bin`, 'unknown'],
			[`${UNC}\\Finanzen\\Plan.xlsx`, 'transient']
		]);
		const v = (await areaReconciliation(ids.area))!;
		expect(v.rows.map((x) => x.failures)).toEqual([
			{ transient: 1, permanent: 0, unknown: 0 },
			{ transient: 0, permanent: 1, unknown: 1 }
		]);

		// Neuer Bericht nur für „Berichte“: ersetzt dessen Fehler, die von „Finanzen“ bleiben
		await importFailures(
			ids.area,
			[FAIL_HEAD, row(`${UNC}\\Finanzen\\Berichte\\z.txt`, 'z.txt', 'SIZE', 'File too large')].join(
				'\n'
			)
		);
		expect((await areaFailures(ids.area)).map((f) => f.path)).toEqual([
			`${UNC}\\Finanzen\\Berichte\\z.txt`,
			`${UNC}\\Finanzen\\Plan.xlsx`
		]);
		expect(await importFailures(ids.area, HEAD + '\n')).toMatchObject({ ok: false });
	});
});
