/** Bereiche, Zuständigkeiten und Mapping gegen eine echte Datenbank. */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Bereiche und Mapping', () => {
	let root: string;
	let sourceId: string;
	const ids: Record<string, string> = {};

	beforeAll(async () => {
		await resetTestDb();
		root = await mkdtemp(join(tmpdir(), 'fileshift-map-'));
		await mkdir(join(root, 'Finanzen/Controlling/Berichte/' + 'y'.repeat(200)), {
			recursive: true
		});
		await mkdir(join(root, 'Marketing'), { recursive: true });
		await writeFile(
			join(
				root,
				'Finanzen/Controlling/Berichte/' + 'y'.repeat(200) + '/' + 'x'.repeat(200) + '.xlsx'
			),
			'x'
		);
		await writeFile(join(root, 'Finanzen/kurz.txt'), 'x');
		await writeFile(join(root, 'Marketing/a.txt'), 'x');
		const { getDb } = await import('./db/index.ts');
		const { sources } = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const [s] = await getDb()
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: root })
			.returning();
		sourceId = s.id;
		for (const [key, name] of [
			['ina', 'Ina Beispiel'],
			['max', 'Max Muster'],
			['lea', 'Lea Leser']
		]) {
			const a = await upsertAccountFromLogin({
				entraId: `00000000-0000-4000-8000-0000000000${key === 'ina' ? 'a1' : key === 'max' ? 'a2' : 'a3'}`,
				displayName: name,
				userPrincipalName: `${key}@example.com`
			});
			ids[key] = a.id;
		}
		const { runScan } = await import('./scan/scan.ts');
		await runScan();
	});

	afterAll(async () => {
		await rm(root, { recursive: true, force: true });
		await closeTestDb();
	});

	it('Bereich anlegen, Personen suchen und zuweisen', async () => {
		const a = await import('./areas.ts');
		expect(a.validateAreaName(' ')).not.toBeNull();
		expect(a.validateAreaName('Finanzen')).toBeNull();
		const area = await a.createArea(' Finanzen ', false);
		ids.area = area.id;
		expect(area.name).toBe('Finanzen');

		expect((await a.searchAccounts('i')).length).toBe(0);
		expect((await a.searchAccounts('beispiel')).map((x) => x.displayName)).toEqual([
			'Ina Beispiel'
		]);
		expect((await a.searchAccounts('@example.com')).length).toBe(3);
		expect((await a.searchAccounts('%')).length).toBe(0);

		expect(await a.assignRole(area.id, ids.ina, 'owner')).toEqual({ replaced: [] });
		expect(await a.assignRole(area.id, ids.lea, 'deputy')).toEqual({ replaced: [] });
		// Nicht gemeinsamer Bereich: neue verantwortliche Person ersetzt die bisherige
		expect(await a.assignRole(area.id, ids.max, 'owner')).toEqual({ replaced: [ids.ina] });
		const view = (await a.getArea(area.id))!;
		expect(view.people.map((p) => [p.displayName, p.role])).toEqual([
			['Max Muster', 'owner'],
			['Lea Leser', 'deputy']
		]);
		expect(view.missingOwner).toBe(false);
		expect(await a.assignRole(area.id, '00000000-0000-4000-8000-000000000000', 'owner')).toBeNull();
	});

	it('gemeinsamer Bereich hat mehrere Verantwortliche; Sicht nach Person', async () => {
		const a = await import('./areas.ts');
		const shared = await a.createArea('Transfer Finanzen–Einkauf', true);
		await a.assignRole(shared.id, ids.ina, 'owner');
		await a.assignRole(shared.id, ids.max, 'owner');
		const list = await a.listAreas();
		expect(
			list.find((x) => x.id === shared.id)!.people.filter((p) => p.role === 'owner')
		).toHaveLength(2);
		expect(await a.removeRole(shared.id, ids.ina)).not.toBeNull();
		expect(await a.removeRole(shared.id, ids.ina)).toBeNull();
	});

	it('Zuweisung gibt Zugang zur Bereichsansicht', async () => {
		const { loadAreas } = await import('./auth/session.ts');
		expect((await loadAreas(ids.max)).map((x) => [x.areaName, x.role]).sort()).toEqual([
			['Finanzen', 'owner'],
			['Transfer Finanzen–Einkauf', 'owner']
		]);
		expect(await loadAreas(ids.ina)).toEqual([]);
	});

	it('Mapping: anlegen, längster Zielpfad, nicht zugeordnete Ordner', async () => {
		const m = await import('./mappings.ts');
		expect((await m.unmappedTopFolders()).map((f) => f.path)).toEqual(['Finanzen', 'Marketing']);
		const folder = await m.findScannedFolder(sourceId, 'Finanzen');
		expect(folder).not.toBeNull();
		expect(await m.findScannedFolder(sourceId, 'Gibt es nicht')).toBeNull();
		const row = await m.createMapping(sourceId, 'Finanzen', folder!.inode, {
			targetKind: 'team',
			teamName: 'Finanzen',
			channelName: '',
			channelType: 'standard',
			targetFolder: '',
			areaId: ids.area
		});
		ids.mapping = row.id;
		expect(await m.mappingExists(sourceId, 'Finanzen')).toBe(true);
		expect((await m.unmappedTopFolders()).map((f) => f.path)).toEqual(['Marketing']);

		const view = (await m.getMapping(row.id))!;
		// längster Pfad unterhalb von Finanzen: Controlling/Berichte/<200 y>/<200 x>.xlsx
		const rel = 'Controlling/Berichte/'.length + 406;
		expect(view.maxRel).toBe(rel);
		expect(view.longest).toBe('/sites/Finanzen/Shared Documents/Allgemein/'.length + rel);
		expect(view.areaName).toBe('Finanzen');
		expect(view.filesTotal).toBe(2);
		expect(view.missing).toBe(false);

		const changed = await m.updateMapping(row.id, {
			targetKind: 'team',
			teamName: 'Finanzen',
			channelName: 'Controlling',
			channelType: 'private',
			targetFolder: '/Alt/',
			areaId: null
		});
		expect(changed!.after).toMatchObject({
			channelName: 'Controlling',
			channelType: 'private',
			targetFolder: 'Alt',
			areaId: null
		});
		const nas = await m.updateMapping(row.id, {
			targetKind: 'nas',
			teamName: 'x',
			channelName: 'y',
			channelType: 'standard',
			targetFolder: 'z',
			areaId: null
		});
		expect(nas!.after).toMatchObject({
			targetKind: 'nas',
			teamName: null,
			channelName: null,
			targetFolder: null
		});
		expect((await m.getMapping(row.id))!.longest).toBeNull();
	});

	it('Scan rechnet die Pfadlänge mit dem Mapping statt mit der Annahme', async () => {
		const { getDb } = await import('./db/index.ts');
		const { findings } = await import('./db/schema.ts');
		const m = await import('./mappings.ts');
		const { runScan } = await import('./scan/scan.ts');
		const long = (r: { rule: string; path: string }) =>
			r.rule.endsWith('path_length') && r.path.endsWith('.xlsx');

		// Ohne wirksames Mapping (bleibt auf der NAS): vorläufige Annahme
		let scanId = await runScan();
		let found = (await getDb().select().from(findings).where(eq(findings.scanId, scanId))).filter(
			long
		);
		expect(found[0].details).toMatchObject({ provisional: true, prefixLength: 60 });

		// Mit Mapping: echtes Präfix, Pfad ab dem zugeordneten Ordner
		await m.updateMapping(ids.mapping, {
			targetKind: 'team',
			teamName: 'Finanzen',
			channelName: '',
			channelType: 'standard',
			targetFolder: '',
			areaId: null
		});
		scanId = await runScan();
		found = (await getDb().select().from(findings).where(eq(findings.scanId, scanId))).filter(long);
		const prefix = '/sites/Finanzen/Shared Documents/Allgemein/'.length;
		expect(found[0].details).toMatchObject({
			provisional: false,
			prefixLength: prefix,
			relLength: 'Controlling/Berichte/'.length + 406
		});

		// Ein tieferes Mapping gilt vor dem höheren
		const sub = await m.findScannedFolder(sourceId, 'Finanzen/Controlling');
		await m.createMapping(sourceId, 'Finanzen/Controlling', sub!.inode, {
			targetKind: 'archive',
			teamName: 'Archiv',
			channelName: '',
			channelType: 'standard',
			targetFolder: '',
			areaId: null
		});
		scanId = await runScan();
		found = (await getDb().select().from(findings).where(eq(findings.scanId, scanId))).filter(long);
		expect(found[0].details).toMatchObject({
			provisional: false,
			prefixLength: '/sites/Archiv/Shared Documents/'.length,
			relLength: 'Berichte/'.length + 406
		});
	});

	it('Bereich löschen: Mapping bleibt, verliert nur die Zuordnung', async () => {
		const a = await import('./areas.ts');
		const m = await import('./mappings.ts');
		await m.updateMapping(ids.mapping, {
			targetKind: 'team',
			teamName: 'Finanzen',
			channelName: '',
			channelType: 'standard',
			targetFolder: '',
			areaId: ids.area
		});
		expect((await a.getArea(ids.area))!.mappings).toBe(1);
		// Löschen geht nicht mehr, sobald etwas angelegt ist, der Umzug läuft oder der Schutz steht
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		const db = getDb();
		expect(await a.areaDeleteProblem(ids.area)).toBeNull();
		expect(await m.mappingDeleteProblem(ids.mapping)).toBeNull();
		await db
			.update(s.mappings)
			.set({ status: 'provisioned' })
			.where(eq(s.mappings.id, ids.mapping));
		expect(await a.areaDeleteProblem(ids.area)).toContain('schon etwas angelegt');
		expect(await m.mappingDeleteProblem(ids.mapping)).toContain('schon angelegt');
		await db.update(s.mappings).set({ status: 'agreed' }).where(eq(s.mappings.id, ids.mapping));
		await db.update(s.areas).set({ phase: 'quiet' }).where(eq(s.areas.id, ids.area));
		expect(await a.areaDeleteProblem(ids.area)).toContain('schon begonnen');
		await db.update(s.areas).set({ phase: 'preparation' }).where(eq(s.areas.id, ids.area));
		await db.insert(s.writeLocks).values({ areaId: ids.area, lockedAt: new Date() });
		expect(await a.areaDeleteProblem(ids.area)).toContain('schreibgeschützt');
		await db.delete(s.writeLocks).where(eq(s.writeLocks.areaId, ids.area));
		expect(await a.areaDeleteProblem(ids.area)).toBeNull();
		expect(await a.deleteArea(ids.area)).not.toBeNull();
		expect((await m.getMapping(ids.mapping))!.areaId).toBeNull();
		expect(await m.deleteMapping(ids.mapping)).not.toBeNull();
		expect(await m.getMapping(ids.mapping)).toBeNull();
	});
});
