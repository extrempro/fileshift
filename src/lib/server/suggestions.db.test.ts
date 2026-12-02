/** Vorschläge laden und übernehmen gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

const D = 'S-1-5-21-1-2-3';
const acl = (explicit: boolean, ...entries: [string, string][]) => ({
	explicit,
	protected: false,
	entries: entries.map(([sid, right]) => ({ sid, right, type: 'allow', inherited: !explicit }))
});

describe.skipIf(!testDbUrl)('Vorschläge', () => {
	let sourceId: string;
	const ids: Record<string, string> = {};

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const { folders, principals, scans, sources } = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const db = getDb();
		const [s] = await db
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		sourceId = s.id;
		for (const [i, key] of ['ina', 'max', 'lea'].entries()) {
			const a = await upsertAccountFromLogin({
				entraId: `00000000-0000-4000-8000-0000000000b${i}`,
				displayName: `${key} Beispiel`,
				userPrincipalName: `${key}@example.com`
			});
			ids[key] = a.id;
		}
		await db.insert(principals).values([
			{ sid: `${D}-1001`, kind: 'group', name: 'Finanzen', members: [ids.ina, ids.max, ids.lea] },
			{ sid: `${D}-1002`, kind: 'group', name: 'Leitung', members: [ids.ina] },
			{ sid: `${D}-2001`, kind: 'user', name: 'ina', accountId: ids.ina }
		]);
		const [scan] = await db.insert(scans).values({ status: 'done' }).returning();
		const f = (path: string, extra: object) => ({
			scanId: scan.id,
			sourceId,
			path,
			depth: path.split('/').length,
			filesTotal: 10,
			inode: BigInt(path.length),
			...extra
		});
		await db
			.insert(folders)
			.values([
				f('Finanzen', { acl: acl(true, [`${D}-1001`, 'change'], [`${D}-2001`, 'full']) }),
				f('Finanzen/Löhne', { acl: acl(true, [`${D}-1002`, 'change']) }),
				f('Finanzen/Berichte', { acl: acl(false, [`${D}-1001`, 'change']) }),
				f('Finanzen/Controlling', { acl: acl(true, [`${D}-2001`, 'full']) }),
				f('Transfer', { acl: acl(true, ['S-1-1-0', 'change']) }),
				f('Alt', { acl: acl(true, [`${D}-1001`, 'read']), inactiveShare3y: 97 })
			]);
	});

	afterAll(closeTestDb);

	it('lädt Vorschläge für nicht zugeordnete Ordner', async () => {
		const { loadSuggestions } = await import('./suggestions.ts');
		const list = await loadSuggestions();
		expect(list.map((s) => [s.path, s.kind])).toEqual([
			['Alt', 'archive'],
			['Finanzen', 'team'],
			['Transfer', 'review']
		]);
		const fin = list[1];
		// nur Ordner mit eigenen Rechten werden Kanäle, geerbte nicht
		expect(fin.channels.map((c) => [c.path, c.name])).toEqual([
			['Finanzen/Controlling', 'Controlling'],
			['Finanzen/Löhne', 'Löhne']
		]);
		// direkt mit Vollzugriff zuerst, dann die kleine Gruppe mit Schreibrecht
		expect(fin.owners.map((o) => o.accountId)).toEqual([ids.ina, ids.lea, ids.max]);
		expect(fin.persons).toBe(3);
	});

	it('übernimmt Team, gewählte Kanäle und verantwortliche Person', async () => {
		const { applySuggestion, loadSuggestions } = await import('./suggestions.ts');
		const { listMappings } = await import('./mappings.ts');
		const { getArea } = await import('./areas.ts');
		expect(
			await applySuggestion(sourceId, 'Transfer', { channelPaths: [], ownerId: null })
		).toEqual({
			ok: false,
			reason: 'review'
		});
		const r = await applySuggestion(sourceId, 'Finanzen', {
			// der zweite Pfad ist kein Vorschlag und wird ignoriert
			channelPaths: ['Finanzen/Löhne', 'Finanzen/Berichte'],
			ownerId: ids.ina
		});
		expect(r).toMatchObject({ ok: true, areaName: 'Finanzen', mappings: 2, ownerId: ids.ina });
		const rows = await listMappings();
		expect(
			rows.map((m) => [
				m.sourcePath,
				m.target.targetKind,
				m.target.channelType,
				m.target.channelName
			])
		).toEqual([
			['Finanzen', 'team', 'standard', ''],
			['Finanzen/Löhne', 'team', 'private', 'Löhne']
		]);
		if (!r.ok) throw new Error('nicht übernommen');
		const area = (await getArea(r.areaId))!;
		expect(area.mappings).toBe(2);
		expect(area.people.map((p) => [p.accountId, p.role])).toEqual([[ids.ina, 'owner']]);
		// danach kein Vorschlag mehr für den Ordner; zweites Übernehmen läuft ins Leere
		expect((await loadSuggestions()).map((s) => s.path)).toEqual(['Alt', 'Transfer']);
		expect(
			await applySuggestion(sourceId, 'Finanzen', { channelPaths: [], ownerId: null })
		).toEqual({
			ok: false,
			reason: 'gone'
		});
	});

	it('Archiv; fremde Person wird nicht zugewiesen; Bereichsname mit Zähler', async () => {
		const { applySuggestion } = await import('./suggestions.ts');
		const { createArea, getArea } = await import('./areas.ts');
		const { listMappings } = await import('./mappings.ts');
		await createArea('Alt', false);
		const r = await applySuggestion(sourceId, 'Alt', { channelPaths: [], ownerId: ids.lea });
		expect(r).toMatchObject({ ok: true, areaName: 'Alt (2)', mappings: 1, ownerId: null });
		if (!r.ok) throw new Error('nicht übernommen');
		expect((await getArea(r.areaId))!.people).toEqual([]);
		const row = (await listMappings()).find((m) => m.sourcePath === 'Alt')!;
		expect(row.target).toMatchObject({ targetKind: 'archive', teamName: 'Alt Archiv' });
	});
});
