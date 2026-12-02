/** Nachprüfung eines Bereichs gegen ein echtes Verzeichnis und eine echte Datenbank. */
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from '../db/test-db.ts';

describe.skipIf(!testDbUrl)('Nachprüfung', () => {
	let root: string;
	let sourceId: string;
	let fin: string;
	let eink: string;
	let actor: string;
	const LONG = 'Sehr langer Ordnername ' + 'x'.repeat(200);
	const DEEP = `Finanzen/${LONG}/${'y'.repeat(200)}`;

	const open = async (top: string) => {
		const { getDb } = await import('../db/index.ts');
		const { findings } = await import('../db/schema.ts');
		const rows = await getDb()
			.select({ path: findings.path, rule: findings.rule, status: findings.status })
			.from(findings)
			.where(and(eq(findings.sourceId, sourceId), eq(findings.status, 'open')));
		return rows
			.filter((r) => r.path.startsWith(top))
			.map((r) => r.rule)
			.sort();
	};

	beforeAll(async () => {
		await resetTestDb();
		root = await mkdtemp(join(tmpdir(), 'fileshift-recheck-'));
		await mkdir(join(root, DEEP), { recursive: true });
		await mkdir(join(root, 'Finanzen/Herbst: Entwürfe'), { recursive: true });
		await mkdir(join(root, 'Einkauf/Plan: alt'), { recursive: true });
		await writeFile(join(root, DEEP, 'Bericht.pdf'), 'x');
		await writeFile(join(root, 'Finanzen/aux.pdf'), 'x');
		await writeFile(join(root, 'Finanzen/Datenbank.accdb'), 'x');
		await writeFile(join(root, 'Einkauf/Plan: alt/a.txt'), 'x');

		const { getDb } = await import('../db/index.ts');
		const { sources } = await import('../db/schema.ts');
		const { upsertAccountFromLogin } = await import('../accounts.ts');
		const { createArea } = await import('../areas.ts');
		const { createMapping } = await import('../mappings.ts');
		const { runScan } = await import('./scan.ts');
		const [s] = await getDb()
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: root })
			.returning();
		sourceId = s.id;
		actor = (
			await upsertAccountFromLogin({
				entraId: '00000000-0000-4000-8000-000000000c01',
				displayName: 'Ina Beispiel',
				userPrincipalName: 'ina@example.com'
			})
		).id;
		fin = (await createArea('Finanzen', false)).id;
		eink = (await createArea('Einkauf', false)).id;
		const target = (areaId: string, teamName: string) => ({
			areaId,
			targetKind: 'team' as const,
			teamName,
			channelName: '',
			channelType: 'standard' as const,
			targetFolder: ''
		});
		await createMapping(s.id, 'Finanzen', null, target(fin, 'Finanzen'));
		await createMapping(s.id, 'Einkauf', null, target(eink, 'Einkauf'));
		await runScan();
	});

	afterAll(async () => {
		await rm(root, { recursive: true, force: true });
		await closeTestDb();
	});

	it('findet nach dem Scan die erwarteten Funde', async () => {
		expect(await open('Finanzen')).toEqual(
			expect.arrayContaining(['path_length', 'invalid_char', 'reserved_name'])
		);
		expect(await open('Einkauf')).toEqual(['invalid_char']);
	});

	it('ersetzt nur Namen und Pfadlängen im eigenen Bereich', async () => {
		const { recheckArea } = await import('./recheck.ts');
		const before = await open('Finanzen');
		// Aufräumen auf dem Laufwerk: Ordner kürzen, Zeichen ersetzen; auch im fremden Bereich
		await rename(join(root, `Finanzen/${LONG}`), join(root, 'Finanzen/Kurz'));
		await rename(join(root, 'Finanzen/Herbst: Entwürfe'), join(root, 'Finanzen/Herbst Entwürfe'));
		await rename(join(root, 'Einkauf/Plan: alt'), join(root, 'Einkauf/Plan alt'));

		const r = await recheckArea(fin);
		expect(r.entries).toBeGreaterThan(3);
		expect(r.before).toBeGreaterThan(r.after);
		const after = await open('Finanzen');
		expect(after).not.toContain('path_length');
		expect(after).not.toContain('invalid_char');
		// Der reservierte Name ist nicht behoben, der Dateityp wird hier nicht geprüft und bleibt
		expect(after).toContain('reserved_name');
		expect(after.filter((x) => x === 'reserved_name')).toHaveLength(1);
		// Unter der Grenze von Teams, für den lokalen Sync aber weiter lang: nur noch ein Hinweis
		expect(after).toContain('local_path_length');
		const others = (list: string[]) => list.filter((x) => x.startsWith('type_'));
		expect(others(after)).toEqual(others(before));
		// Der andere Bereich ist unberührt, obwohl dort auch aufgeräumt wurde
		expect(await open('Einkauf')).toEqual(['invalid_char']);
	});

	it('lässt anerkannte Ausnahmen stehen und meldet sie nicht doppelt', async () => {
		const { getDb } = await import('../db/index.ts');
		const { findings } = await import('../db/schema.ts');
		const { recheckArea } = await import('./recheck.ts');
		const db = getDb();
		await db
			.update(findings)
			.set({ status: 'exception' })
			.where(and(eq(findings.sourceId, sourceId), eq(findings.rule, 'reserved_name')));
		await recheckArea(fin);
		const rows = await db
			.select({ status: findings.status })
			.from(findings)
			.where(and(eq(findings.sourceId, sourceId), eq(findings.rule, 'reserved_name')));
		expect(rows).toEqual([{ status: 'exception' }]);
	});

	it('meldet neue Funde, die seit dem Scan dazugekommen sind', async () => {
		const { recheckArea } = await import('./recheck.ts');
		await writeFile(join(root, 'Finanzen/Kurz/Was?.txt'), 'x');
		await recheckArea(fin);
		expect(await open('Finanzen/Kurz')).toContain('invalid_char');
	});

	it('bündelt zu lange Pfade für die Bereichsansicht', async () => {
		const { areaLongPaths } = await import('../area-view.ts');
		const { recheckArea } = await import('./recheck.ts');
		expect(await areaLongPaths(fin)).toBeNull();
		await rename(join(root, 'Finanzen/Kurz'), join(root, `Finanzen/${LONG}`));
		await recheckArea(fin);
		const lp = await areaLongPaths(fin);
		expect(lp?.total).toBeGreaterThan(0);
		expect(lp?.groups[0]).toMatchObject({ parent: 'Finanzen', sourceName: 'Abteilungen' });
		expect(lp?.groups[0].cut).toBe(lp?.worst);
	});

	it('reiht höchstens einmal je Stunde ein und nicht während eines Scans', async () => {
		const { getDb } = await import('../db/index.ts');
		const { jobs } = await import('../db/schema.ts');
		const { recheckState, requestRecheck, RECHECK_INTERVAL_MS } = await import('./recheck.ts');
		const { requestScan } = await import('./queue.ts');
		const db = getDb();
		const now = new Date();
		expect((await recheckState(fin, now)).state).toBe('idle');
		expect(await requestRecheck(fin, actor, now)).toBe('queued');
		expect(await requestRecheck(fin, actor, now)).toBe('already');
		expect((await recheckState(fin, now)).state).toBe('queued');
		// Ein anderer Bereich ist davon unabhängig
		expect(await requestRecheck(eink, actor, now)).toBe('queued');

		await db.update(jobs).set({ status: 'done', finishedAt: now }).where(eq(jobs.type, 'recheck'));
		expect(await requestRecheck(fin, actor, now)).toBe('wait');
		const state = await recheckState(fin, now);
		expect(state.state).toBe('idle');
		expect(state.lastAt).not.toBeNull();
		expect(state.nextAt).not.toBeNull();

		const later = new Date(now.getTime() + RECHECK_INTERVAL_MS + 1000);
		expect((await recheckState(fin, later)).nextAt).toBeNull();
		await requestScan(actor);
		expect(await requestRecheck(fin, actor, later)).toBe('scan');
		expect((await recheckState(fin, later)).scanPending).toBe(true);
		await db.delete(jobs).where(eq(jobs.type, 'scan'));
		expect(await requestRecheck(fin, actor, later)).toBe('queued');
	});
});
