/**
 * Scanner und Prüfbericht gegen ein echtes Verzeichnis und eine echte Datenbank.
 * Ohne TEST_DATABASE_URL übersprungen.
 */
import { mkdir, mkdtemp, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from '../db/test-db.ts';
import { makeZip } from './zip-testhilfe.ts';

const LINK = 'file:///\\\\nas-a\\abt\\Planung.xlsx';
const relsWith = (target: string) =>
	`<Relationships><Relationship Id="r1" Type="t" Target="${target}" TargetMode="External"/></Relationships>`;

describe.skipIf(!testDbUrl)('Scanner', () => {
	let root: string;
	let sourceId: string;
	const old = new Date('2019-01-01T00:00:00Z');

	beforeAll(async () => {
		await resetTestDb();
		root = await mkdtemp(join(tmpdir(), 'fileshift-scan-'));
		const f = (p: string, content = 'x') => writeFile(join(root, p), content);
		await mkdir(join(root, 'Finanzen/Jahresabschluss/2019'), { recursive: true });
		await mkdir(join(root, 'Finanzen/@eaDir'), { recursive: true });
		await mkdir(join(root, 'Marketing/Herbst: Entwürfe'), { recursive: true });
		await mkdir(join(root, 'Marketing/leer'), { recursive: true });
		await mkdir(join(root, 'Technik/' + 'tief/'.repeat(70)), { recursive: true });
		await f('Finanzen/Bericht.docx', 'hallo');
		await f('Finanzen/Jahresabschluss/2019/Alt.pdf', '12345678');
		await utimes(join(root, 'Finanzen/Jahresabschluss/2019/Alt.pdf'), old, old);
		await f('Finanzen/@eaDir/vorschau.jpg');
		await f('Finanzen/Thumbs.db');
		await f('Finanzen/~$Bericht.docx');
		await f('Finanzen/Für Technik.lnk');
		await f('Finanzen/aux.pdf');
		await f('Marketing/Herbst: Entwürfe/Plakat.indd');
		await f('Marketing/Bestellungen.accdb');
		await f('Marketing/._Bild.jpg');
		await f('Technik/' + 'tief/'.repeat(70) + 'Datei.txt');
		await mkdir(join(root, 'Einkauf'), { recursive: true });
		await writeFile(
			join(root, 'Einkauf/Budget.xlsx'),
			makeZip([{ name: 'xl/externalLinks/_rels/externalLink1.xml.rels', data: relsWith(LINK) }])
		);
		await writeFile(
			join(root, 'Einkauf/Liste.xlsx'),
			makeZip([{ name: 'xl/workbook.xml', data: '<workbook/>' }])
		);

		const { getDb } = await import('../db/index.ts');
		const { sources } = await import('../db/schema.ts');
		const [s] = await getDb()
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abteilungen', containerPath: root })
			.returning();
		sourceId = s.id;
	});

	afterAll(async () => {
		await rm(root, { recursive: true, force: true });
		await closeTestDb();
	});

	it('ohne aktive Quelle gibt es einen Fehler', async () => {
		const { getDb } = await import('../db/index.ts');
		const { sources } = await import('../db/schema.ts');
		const { runScan } = await import('./scan.ts');
		await getDb().update(sources).set({ active: false });
		await expect(runScan()).rejects.toThrow('Keine aktive Quelle');
		await getDb().update(sources).set({ active: true });
	});

	it('erfasst Ordner, Dateien und Funde', async () => {
		const { getDb } = await import('../db/index.ts');
		const { files, findings, folders, scans } = await import('../db/schema.ts');
		const { runScan } = await import('./scan.ts');
		const scanId = await runScan();
		const db = getDb();

		const [scan] = await db.select().from(scans).where(eq(scans.id, scanId));
		expect(scan.status).toBe('done');
		const stats = scan.stats as {
			files: number;
			changes: unknown;
			blocker: number;
			excluded: number;
		};
		// 8 Dateien: Bericht, Alt, aux, Plakat, accdb, Datei.txt, zwei Arbeitsmappen (ohne ausgeschlossene)
		expect(stats.files).toBe(8);
		expect((scan.stats as { excel: unknown }).excel).toEqual({
			checked: 2,
			withLinks: 1,
			carriedOver: 0,
			errors: 0
		});
		expect(stats.changes).toBeNull();

		const fileRows = await db.select().from(files).where(eq(files.scanId, scanId));
		expect(fileRows.map((r) => r.path).sort()).toContain('Finanzen/Jahresabschluss/2019/Alt.pdf');
		expect(fileRows.some((r) => r.path.includes('@eaDir'))).toBe(false);

		const folderRows = await db.select().from(folders).where(eq(folders.scanId, scanId));
		const fin = folderRows.find((r) => r.path === 'Finanzen')!;
		expect(fin.filesDirect).toBe(2);
		expect(fin.filesTotal).toBe(3);
		expect(fin.foldersTotal).toBe(2);
		expect(fin.bytesTotal).toBe(14n);
		expect(folderRows.find((r) => r.path === '')!.filesTotal).toBe(8);

		const found = await db.select().from(findings).where(eq(findings.scanId, scanId));
		const has = (rule: string, path: string) =>
			found.some((r) => r.rule === rule && r.path === path);
		expect(has('excluded_system_dir', 'Finanzen/@eaDir')).toBe(true);
		expect(has('excluded_windows', 'Finanzen')).toBe(true);
		expect(has('excluded_temp', 'Finanzen')).toBe(true);
		expect(has('excluded_shortcut', 'Finanzen')).toBe(true);
		expect(has('excluded_mac', 'Marketing')).toBe(true);
		expect(has('reserved_name', 'Finanzen/aux.pdf')).toBe(true);
		expect(has('invalid_char', 'Marketing/Herbst: Entwürfe')).toBe(true);
		expect(has('type_access', 'Marketing/Bestellungen.accdb')).toBe(true);
		expect(has('excel_links', 'Einkauf/Budget.xlsx')).toBe(true);
		expect(has('excel_links', 'Einkauf/Liste.xlsx')).toBe(false);
		expect(found.find((r) => r.rule === 'excel_links')!.details).toEqual({
			links: 1,
			targets: [LINK]
		});
		expect(found.some((r) => r.rule === 'path_length' && r.path.endsWith('Datei.txt'))).toBe(true);
		// Datei in einem Ordner mit unzulässigem Namen ist selbst kein Fund
		expect(has('invalid_char', 'Marketing/Herbst: Entwürfe/Plakat.indd')).toBe(false);
	});

	it('Prüfbericht: Kennzahlen, Filter, Ausnahme, Export', async () => {
		const r = await import('../report.ts');
		const { upsertAccountFromLogin } = await import('../accounts.ts');
		const state = await r.scanState();
		const scanId = state.latest!.id;

		const numbers = await r.kpis(scanId);
		expect(numbers.blocker).toBe(3);
		expect(numbers.pathLength).toBe(1);
		expect(numbers.byCategory.auto).toBe(5);

		const marketing = await r.listFindings(scanId, { top: 'Marketing' });
		expect(marketing.rows.every((x) => x.path.startsWith('Marketing'))).toBe(true);
		expect(marketing.rows[0].severity).toBe('blocker');
		const names = await r.listFindings(scanId, { category: 'name' });
		expect(names.total).toBe(2);
		// Jeder Fund sagt, ob er ein Ordner ist: Ordner aus dem Scan und ausgelassene Systemordner
		const auto = await r.listFindings(scanId, { category: 'auto' });
		for (const row of auto.rows) {
			const bundled = typeof (row.details as { count?: number }).count === 'number';
			expect(row.isFolder).toBe(bundled || row.rule === 'excluded_system_dir');
		}
		// Der Ordner mit dem unzulässigen Namen ist ein Ordner, die Datei daneben nicht
		const kinds = Object.fromEntries(names.rows.map((x) => [x.path.split('/').pop(), x.isFolder]));
		expect(kinds['Herbst: Entwürfe']).toBe(true);
		expect(Object.values(kinds).filter((v) => !v)).toHaveLength(1);
		const search = await r.listFindings(scanId, { q: 'aux' });
		expect(search.total).toBe(1);
		expect((await r.listFindings(scanId, { q: '%' })).total).toBe(0);

		const options = await r.filterOptions(scanId);
		expect(options.tops).toEqual(['Einkauf', 'Finanzen', 'Marketing', 'Technik']);
		expect((await r.listFindings(scanId, { category: 'link' })).total).toBe(1);

		const acc = await upsertAccountFromLogin({
			entraId: '00000000-0000-4000-8000-0000000000cc',
			displayName: 'Ina Beispiel',
			userPrincipalName: 'ina@example.com'
		});
		const before = await r.setException(search.rows[0].id, 'bleibt so', acc.id);
		expect(before?.status).toBe('open');
		expect((await r.kpis(scanId)).blockerOpen).toBe(2);
		expect((await r.listFindings(scanId, { status: 'exception' })).total).toBe(1);

		const csv = r.toCsv(await r.exportFindings(scanId, { top: 'Finanzen' }));
		expect(csv).toContain('"Finanzen/aux.pdf"');
		expect(csv).toContain('Ausnahme: bleibt so');
		expect(csv).not.toContain('Marketing');
	});

	it('zweiter Scan: Änderungen erkennen, Ausnahme übernehmen, alte Daten löschen', async () => {
		const { getDb } = await import('../db/index.ts');
		const { files, findings, scans } = await import('../db/schema.ts');
		const { runScan } = await import('./scan.ts');
		await rename(join(root, 'Finanzen/Bericht.docx'), join(root, 'Finanzen/Bericht 2026.docx'));
		await writeFile(join(root, 'Finanzen/Neu.txt'), 'neu');
		await writeFile(join(root, 'Marketing/Bestellungen.accdb'), 'geändert!');
		await rm(join(root, 'Finanzen/Jahresabschluss/2019/Alt.pdf'));

		const scanId = await runScan();
		const db = getDb();
		const [scan] = await db.select().from(scans).where(eq(scans.id, scanId));
		expect((scan.stats as { changes: unknown }).changes).toEqual({
			added: 1,
			changed: 1,
			deleted: 1,
			moved: 1
		});
		// Unveränderte Arbeitsmappen werden nicht erneut geöffnet, der Fund wird übernommen
		expect((scan.stats as { excel: unknown }).excel).toEqual({
			checked: 0,
			withLinks: 0,
			carriedOver: 1,
			errors: 0
		});
		const exception = await db.select().from(findings).where(eq(findings.status, 'exception'));
		expect(exception).toHaveLength(1);
		expect(exception[0].scanId).toBe(scanId);
		expect(exception[0].exceptionReason).toBe('bleibt so');
		const allFiles = await db.select({ scanId: files.scanId }).from(files);
		expect(new Set(allFiles.map((f) => f.scanId))).toEqual(new Set([scanId]));
		expect(sourceId).toBeTruthy();
	});

	it('nicht lesbare Quelle wird als Blocker gemeldet', async () => {
		const { getDb } = await import('../db/index.ts');
		const { findings, sources } = await import('../db/schema.ts');
		const { runScan } = await import('./scan.ts');
		await getDb()
			.update(sources)
			.set({ containerPath: join(root, 'gibt-es-nicht') });
		const scanId = await runScan();
		const found = await getDb().select().from(findings).where(eq(findings.scanId, scanId));
		expect(found.map((f) => f.rule)).toEqual(['unreadable']);
	});

	it('meldet den Fortschritt und räumt ihn am Ende weg', async () => {
		const { getDb } = await import('../db/index.ts');
		const { scans, sources } = await import('../db/schema.ts');
		const { runScan } = await import('./scan.ts');
		await getDb().update(sources).set({ containerPath: root });
		const seen: string[] = [];
		const scanId = await runScan({
			afterWalk: async (id, _touch, progress) => {
				const [row] = await getDb().select().from(scans).where(eq(scans.id, id));
				seen.push((row.stats as { progress: { phase: string } }).progress.phase);
				await progress({ phase: 'acl', done: 2, total: 5 }, true);
				const [again] = await getDb().select().from(scans).where(eq(scans.id, id));
				expect((again.stats as { progress: unknown }).progress).toEqual({
					phase: 'acl',
					done: 2,
					total: 5
				});
				return {};
			}
		});
		expect(seen).toEqual(['compare']);
		const [done] = await getDb().select().from(scans).where(eq(scans.id, scanId));
		expect((done.stats as { progress?: unknown }).progress).toBeUndefined();
		expect((done.stats as { files: number }).files).toBeGreaterThan(0);
	});

	it('Stand für die Anzeige: nichts, wartet, läuft; abgebrochene Läufe werden beendet', async () => {
		const { getDb } = await import('../db/index.ts');
		const { jobs, scans } = await import('../db/schema.ts');
		const { scanStatus } = await import('./queue.ts');
		const { runScan } = await import('./scan.ts');
		await getDb().delete(jobs);
		expect(await scanStatus()).toEqual({ state: 'idle', startedAt: null, progress: null });
		await getDb().insert(jobs).values({ type: 'scan', status: 'running' });
		expect((await scanStatus()).state).toBe('queued');
		const [stuck] = await getDb()
			.insert(scans)
			.values({ status: 'running', stats: { progress: { phase: 'walk', files: 12, folders: 3 } } })
			.returning();
		expect(await scanStatus()).toMatchObject({
			state: 'running',
			progress: { phase: 'walk', files: 12, folders: 3 }
		});
		// Ein neuer Lauf beendet den hängengebliebenen
		await runScan();
		const [old] = await getDb().select().from(scans).where(eq(scans.id, stuck.id));
		expect(old).toMatchObject({ status: 'failed', error: 'Abgebrochen (Neustart)' });
		await getDb().delete(jobs);
	});

	it('Zeitplan reiht höchstens einen Scan je Tag ein', async () => {
		const { enqueueDueScan, requestScan } = await import('./queue.ts');
		// Heute lief schon ein Scan: nichts einreihen
		expect(await enqueueDueScan(new Date())).toBe(false);
		expect(await requestScan(null)).toBe('queued');
		expect(await requestScan(null)).toBe('already');
	});
});
