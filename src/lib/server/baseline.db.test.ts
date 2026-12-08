/** Dateiliste von der ersten Kopie und was seitdem fehlt, gegen eine echte Datenbank. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

const SITE = 'https://example.sharepoint.com/sites/Marketing';
const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!testDbUrl)('Dateiliste von der ersten Kopie', () => {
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
		ids.area = (await createArea('Marketing', false)).id;
		const team = {
			areaId: ids.area,
			targetKind: 'team' as const,
			teamName: 'Marketing',
			channelName: '',
			channelType: 'standard' as const,
			targetFolder: ''
		};
		ids.top = (await createMapping(src.id, 'Marketing', null, team)).id;
		ids.fotos = (
			await createMapping(src.id, 'Marketing/Fotos', null, { ...team, channelName: 'Fotos' })
		).id;
		await db
			.update(s.mappings)
			.set({ targetSiteUrl: `${SITE}/Shared%20Documents/General` })
			.where(eq(s.mappings.id, ids.top));
		await db
			.update(s.mappings)
			.set({ targetSiteUrl: `${SITE}/Shared%20Documents/Fotos` })
			.where(eq(s.mappings.id, ids.fotos));
		// Etwas außerhalb des Bereichs, das nie in die Liste darf
		await db.insert(s.scans).values({ status: 'done', finishedAt: new Date() });
	});
	afterAll(closeTestDb);

	async function scan(
		folders: [string, number, boolean?][],
		files: [string, number][]
	): Promise<string> {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const db = getDb();
		const [sc] = await db
			.insert(s.scans)
			.values({ status: 'done', finishedAt: new Date() })
			.returning();
		await db.insert(s.folders).values(
			folders.map(([path, inode, readable = true]) => ({
				scanId: sc.id,
				sourceId: ids.src,
				path,
				inode: BigInt(inode),
				depth: path.split('/').length,
				readable
			}))
		);
		if (files.length > 0)
			await db.insert(s.files).values(
				files.map(([path, inode]) => ({
					scanId: sc.id,
					sourceId: ids.src,
					path,
					inode: BigInt(inode),
					bytes: 1n
				}))
			);
		return sc.id;
	}

	it('hält beim ersten Mal alles unter den Zeilen des Bereichs fest und ergänzt danach nur', async () => {
		ids.first = await scan(
			[
				['Marketing', 1],
				['Marketing/Fotos', 2],
				['Marketing/Fotos/2025', 3],
				['Marketing/Alt', 4],
				['Marketing/Gesperrt', 5],
				['Presse', 6]
			],
			[
				['Marketing/Plan.docx', 10],
				['Marketing/Plakat v1.indd', 11],
				['Marketing/Fotos/2025/IMG_1.jpg', 12],
				['Marketing/Alt/a.txt', 13],
				['Marketing/Alt/b.txt', 14],
				['Marketing/Gesperrt/x.txt', 15],
				['Presse/p.txt', 16]
			]
		);
		const { takeBaseline, baselineOf } = await import('./baseline.ts');
		const b = await takeBaseline(ids.area);
		expect(b).toMatchObject({ scanId: ids.first, entries: 11 });
		// Ein zweiter Export ergänzt aus dem neuen Scan; was fehlt, bleibt in der Liste
		const second = await scan([['Marketing', 1]], []);
		expect(await takeBaseline(ids.area)).toMatchObject({ scanId: ids.first, lastScanId: second });
		expect((await baselineOf(ids.area))!.entries).toBe(11);
	});

	it('meldet Gelöschtes, Umbenanntes und Verschobenes, aber nichts unter unlesbaren Ordnern', async () => {
		const later = await scan(
			[
				['Marketing', 1],
				['Marketing/Fotos', 2],
				['Marketing/Fotos/2025', 3],
				['Marketing/Fotos/2025/Sommer', 7],
				['Marketing/Gesperrt', 5, false]
			],
			[
				['Marketing/Plan.docx', 10],
				// umbenannt: gleiche Inode, anderer Name
				['Marketing/Plakat final.indd', 11],
				// verschoben
				['Marketing/Fotos/2025/Sommer/IMG_1.jpg', 12]
			]
		);
		const { baselineChanges } = await import('./baseline.ts');
		const { changes, truncated } = await baselineChanges(ids.area, later);
		expect(truncated).toBe(false);
		expect(changes.map((c) => [c.path, c.isFolder, c.nowAt])).toEqual([
			// nur der Ordner, nicht seine Dateien
			['Marketing/Alt', true, null],
			['Marketing/Fotos/2025/IMG_1.jpg', false, 'Marketing/Fotos/2025/Sommer/IMG_1.jpg'],
			['Marketing/Plakat v1.indd', false, 'Marketing/Plakat final.indd']
		]);
		ids.later = later;
	});

	it('steht in der Nacharbeit am Ziel mit dem Ort in SharePoint', async () => {
		const { areaExport } = await import('./export-plan.ts');
		const plan = (await areaExport(ids.area))!;
		const fromBaseline = plan.leftovers.filter((l) => l.reason.startsWith('Seit der ersten Kopie'));
		expect(fromBaseline.map((l) => [l.path, l.kind, l.reason, l.targetPath])).toEqual([
			['Marketing/Alt', 'folder', 'Seit der ersten Kopie gelöscht', 'General/Alt'],
			[
				'Marketing/Fotos/2025/IMG_1.jpg',
				'file',
				'Seit der ersten Kopie umbenannt oder verschoben (jetzt: Marketing/Fotos/2025/Sommer/IMG_1.jpg)',
				'Fotos/2025/IMG_1.jpg'
			],
			[
				'Marketing/Plakat v1.indd',
				'file',
				'Seit der ersten Kopie umbenannt oder verschoben (jetzt: Marketing/Plakat final.indd)',
				'General/Plakat v1.indd'
			]
		]);
	});

	it('leert nie einen zugeordneten Ordner, der selbst fehlt', async () => {
		await scan([['Marketing', 1]], [['Marketing/Plan.docx', 10]]);
		const { areaExport } = await import('./export-plan.ts');
		const plan = (await areaExport(ids.area))!;
		// „Marketing/Fotos“ fehlt, ist aber eine eigene Zeile: kein Eintrag dafür
		expect(
			plan.leftovers.some(
				(l) => l.path.startsWith('Marketing/Fotos') && l.reason.startsWith('Seit der ersten Kopie')
			)
		).toBe(false);
	});

	it('weiß, ob die IT am Ziel aufräumen kann', async () => {
		const { cleanupPossible } = await import('./baseline.ts');
		const { createArea } = await import('./areas.ts');
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		// mit Dateiliste
		expect(await cleanupPossible(ids.area)).toBe(true);
		// noch nie exportiert: Die Liste entsteht beim ersten Export
		const fresh = (await createArea('Neu', false)).id;
		expect(await cleanupPossible(fresh)).toBe(true);
		// exportiert, bevor es die Liste gab
		await getDb().insert(s.exportSnapshots).values({ areaId: fresh, kind: 'full', rows: [] });
		expect(await cleanupPossible(fresh)).toBe(false);
	});

	it('ergänzt Neues aus späteren Scans und meldet es, wenn es wieder fehlt', async () => {
		const { extendBaseline, baselineOf, baselineChanges } = await import('./baseline.ts');
		const before = (await baselineOf(ids.area))!.entries;
		const withNew = await scan(
			[['Marketing', 1]],
			[
				['Marketing/Plan.docx', 10],
				['Marketing/Neu.docx', 20]
			]
		);
		expect(await extendBaseline(ids.area)).toMatchObject({
			lastScanId: withNew,
			entries: before + 1
		});
		// Derselbe Scan noch einmal: nichts zu tun
		expect(await extendBaseline(ids.area)).toBeNull();
		const gone = await scan([['Marketing', 1]], [['Marketing/Plan.docx', 10]]);
		const { changes } = await baselineChanges(ids.area, gone);
		expect(changes.some((c) => c.path === 'Marketing/Neu.docx' && c.nowAt === null)).toBe(true);
		expect(await extendBaseline('00000000-0000-4000-8000-00000000ffff')).toBeNull();
	});

	it('vergisst die Liste, wenn die alten Ordner gelöscht sind', async () => {
		const { baselineOf, dropBaseline } = await import('./baseline.ts');
		await dropBaseline(ids.area);
		expect(await baselineOf(ids.area)).toBeNull();
	});
});

// Nach den Datenbanktests: Der Import setzt sonst die Verbindung ohne Adresse auf
describe('freshScanProblem', () => {
	it('verlangt beim ersten Export einen Scan von höchstens einem Tag', async () => {
		const { freshScanProblem, baselineGap } = await import('./baseline.ts');
		const now = new Date('2027-01-05T12:00:00Z');
		expect(freshScanProblem(null, null, now)).toContain('noch keinen fertigen Scan');
		expect(
			freshScanProblem(null, { finishedAt: new Date(now.getTime() - DAY + 60_000) }, now)
		).toBeNull();
		expect(
			freshScanProblem(null, { finishedAt: new Date(now.getTime() - DAY - 60_000) }, now)
		).toContain('höchstens einen Tag alt');
		// Mit Dateiliste ist das Alter egal: Spätere Exporte halten nichts mehr fest
		const baseline = {
			areaId: 'x',
			scanId: null,
			scannedAt: null,
			lastScanId: null,
			lastScannedAt: null,
			entries: 0,
			createdAt: now
		};
		expect(freshScanProblem(baseline, null, now)).toBeNull();
		// Hinweis bei großem Abstand zwischen Scan der Liste und erstem Bericht
		const day = 24 * 60 * 60 * 1000;
		const listed = { ...baseline, scannedAt: new Date(now.getTime() - 5 * day) };
		expect(baselineGap(listed, null)).toBeNull();
		expect(baselineGap(null, now)).toBeNull();
		expect(baselineGap(listed, now)).toContain('5 Tage');
		expect(baselineGap(listed, new Date(now.getTime() - 3.5 * day))).toBeNull();
		// Später ergänzt: zählt der jüngste Scan
		expect(
			baselineGap({ ...listed, lastScannedAt: new Date(now.getTime() - day) }, now)
		).toBeNull();
	});
});
