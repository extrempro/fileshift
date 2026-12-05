/** Bereiche einrichten im Ordnerbaum, gegen eine echte Datenbank. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Bereiche einrichten', () => {
	const ids: Record<string, string> = {};

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const db = getDb();
		const [src] = await db
			.insert(s.sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		ids.src = src.id;
		const [scan] = await db.insert(s.scans).values({ status: 'done' }).returning();
		const GROUP = 'S-1-5-21-1-2-3-1001';
		const acl = (explicit: boolean) => ({
			explicit,
			protected: false,
			entries: [
				{ sid: GROUP, type: 'allow', inherited: !explicit, right: 'change' },
				{ sid: 'S-1-5-32-544', type: 'allow', inherited: true, right: 'full' }
			]
		});
		const f = (path: string, o: Record<string, unknown> = {}) => ({
			scanId: scan.id,
			sourceId: src.id,
			path,
			depth: path.split('/').length,
			filesTotal: 10,
			foldersTotal: 0,
			bytesTotal: 1000n,
			...o
		});
		await db
			.insert(s.folders)
			.values([
				f('Abt', { foldersTotal: 5, bytesTotal: 5000n, acl: acl(true) }),
				f('Abt/Finanzen', { foldersTotal: 2, bytesTotal: 3000n }),
				f('Abt/Finanzen/Löhne', { acl: acl(true) }),
				f('Abt/Finanzen/Uralt', { inactiveShare3y: 97 }),
				f('Abt/Einkauf'),
				f('Abt/50%_Rabatt')
			]);
		await db.insert(s.splitFolders).values({ sourceId: src.id, path: 'Abt' });
		await db.insert(s.principals).values({ sid: GROUP, name: 'G-Finanzen', kind: 'group' });
		await db.insert(s.findings).values([
			{
				scanId: scan.id,
				sourceId: src.id,
				path: 'Abt/Finanzen/Löhne/a?.txt',
				rule: 'invalid_char',
				severity: 'blocker'
			},
			{
				scanId: scan.id,
				sourceId: src.id,
				path: 'Abt/Finanzen/b?.txt',
				rule: 'invalid_char',
				severity: 'blocker'
			},
			{
				scanId: scan.id,
				sourceId: src.id,
				path: 'Abt/Einkauf/c.lnk',
				rule: 'shortcut',
				severity: 'warning'
			}
		]);
	});

	afterAll(closeTestDb);

	it('zeigt den Baum: Sammelordner aufgeklappt, Größe, Rechte, Hindernisse', async () => {
		const { treeRoots, treeChildren } = await import('./setup.ts');
		const tree = await treeRoots();
		expect(tree.scanned).toBe(true);
		const [root] = tree.sources[0].nodes;
		expect(root).toMatchObject({
			name: 'Abt',
			container: true,
			hasChildren: true,
			ownRights: true,
			rights: [{ name: 'G-Finanzen', right: 'ändern' }],
			blockers: 2,
			assignment: null
		});
		// Die zweite Ebene ist schon geladen; ein Prozentzeichen im Namen stört die Suche nicht
		expect(root.children!.map((c) => c.name)).toEqual(['50%_Rabatt', 'Einkauf', 'Finanzen']);
		const fin = root.children!.find((c) => c.name === 'Finanzen')!;
		expect(fin).toMatchObject({ blockers: 2, rights: null, hasChildren: true, bytes: '3000' });
		expect(tree.coverage).toMatchObject({
			folders: 3,
			assigned: 0,
			blocked: 1,
			bytes: '5000',
			assignedBytes: '0'
		});

		const deeper = (await treeChildren(ids.src, 'Abt/Finanzen'))!;
		expect(deeper.map((c) => [c.name, c.blockers, c.old, c.ownRights])).toEqual([
			['Löhne', 1, false, true],
			['Uralt', 0, true, false]
		]);
		expect(await treeChildren(ids.src, 'Gibt/Es/Nicht')).toEqual([]);
	});

	it('sucht Ordner nach Namen, ohne Groß- und Kleinschreibung und ohne Platzhalter', async () => {
		const { searchFolders } = await import('./setup.ts');
		expect(await searchFolders('f')).toEqual([]);
		const hits = await searchFolders(' finan ');
		expect(hits.map((h) => [h.path, h.assigned, h.areaName])).toEqual([
			['Abt/Finanzen', false, null]
		]);
		// Nur der Name des Ordners zählt, nicht der Weg dorthin
		expect((await searchFolders('abt')).map((h) => h.path)).toEqual(['Abt']);
		// Prozentzeichen und Unterstrich sind gewöhnliche Zeichen
		expect((await searchFolders('50%_')).map((h) => h.path)).toEqual(['Abt/50%_Rabatt']);
		expect(await searchFolders('%%')).toEqual([]);
	});

	it('legt einen Bereich aus einem Ordner an: Er wird das Team', async () => {
		const { areaSetup, createAreaFromFolders, treeRoots } = await import('./setup.ts');
		expect(
			await createAreaFromFolders('F', [{ sourceId: ids.src, path: 'Abt/Finanzen' }])
		).toMatchObject({
			ok: false
		});
		expect(await createAreaFromFolders('Finanzen', [])).toMatchObject({ ok: false });
		expect(
			await createAreaFromFolders('Finanzen', [{ sourceId: ids.src, path: 'Abt/Weg' }])
		).toMatchObject({ ok: false });
		const r = await createAreaFromFolders(' Finanzen ', [
			{ sourceId: ids.src, path: 'Abt/Finanzen' },
			// liegt im gewählten Ordner und entfällt
			{ sourceId: ids.src, path: 'Abt/Finanzen/Löhne' }
		]);
		expect(r).toMatchObject({ ok: true, added: 1 });
		ids.fin = (r as { areaId: string }).areaId;
		const setup = (await areaSetup(ids.fin))!;
		expect(setup.folders.map((x) => [x.sourcePath, x.role])).toEqual([['Abt/Finanzen', 'team']]);
		expect(setup.preview.teams).toEqual([
			{
				name: 'Finanzen',
				channels: [{ name: 'Allgemein', private: false, folders: ['Abt/Finanzen'] }]
			}
		]);
		// Der Baum zeigt die Zuordnung, auch für Ordner darunter
		const tree = await treeRoots();
		const fin = tree.sources[0].nodes[0].children!.find((c) => c.name === 'Finanzen')!;
		expect(fin.assignment).toMatchObject({ areaName: 'Finanzen', role: 'team', own: true });
		expect(tree.coverage).toMatchObject({ folders: 3, assigned: 1, assignedBytes: '3000' });
		// Derselbe Name geht nicht zweimal, derselbe Ordner auch nicht
		expect(
			await createAreaFromFolders('finanzen', [{ sourceId: ids.src, path: 'Abt/Einkauf' }])
		).toMatchObject({ ok: false });
		const again = await createAreaFromFolders('Anders', [
			{ sourceId: ids.src, path: 'Abt/Finanzen' }
		]);
		expect(again).toMatchObject({ ok: false });
		expect((await (await import('./areas.ts')).listAreas()).map((a) => a.name)).toEqual([
			'Finanzen'
		]);
	});

	it('nimmt weitere Ordner auf und schlägt die Rolle vor', async () => {
		const { addFoldersToArea, areaSetup, treeChildren } = await import('./setup.ts');
		const r = await addFoldersToArea(ids.fin, [
			{ sourceId: ids.src, path: 'Abt/Finanzen/Löhne' },
			{ sourceId: ids.src, path: 'Abt/Finanzen/Uralt' }
		]);
		expect(r).toMatchObject({ ok: true, added: 2 });
		const setup = (await areaSetup(ids.fin))!;
		expect(setup.folders.map((x) => [x.sourcePath, x.role])).toEqual([
			['Abt/Finanzen', 'team'],
			// eigene Rechte: privater Kanal; seit Jahren unverändert: Archiv
			['Abt/Finanzen/Löhne', 'private'],
			['Abt/Finanzen/Uralt', 'archive']
		]);
		expect(setup.preview.teams[0].channels.map((c) => [c.name, c.private])).toEqual([
			['Allgemein', false],
			['Löhne', true]
		]);
		expect(setup.preview.archives).toEqual([
			{ name: 'Uralt Archiv', folders: ['Abt/Finanzen/Uralt'] }
		]);
		const deeper = (await treeChildren(ids.src, 'Abt/Finanzen'))!;
		expect(deeper.map((c) => c.assignment?.role)).toEqual(['private', 'archive']);
		expect(await addFoldersToArea('00000000-0000-4000-8000-000000000000', [])).toMatchObject({
			ok: false
		});
	});

	it('mehrere Ordner auf einmal: Team heißt wie der Bereich, jeder Ordner wird ein Kanal', async () => {
		const { areaSetup, createAreaFromFolders } = await import('./setup.ts');
		const r = await createAreaFromFolders('Beschaffung', [
			{ sourceId: ids.src, path: 'Abt/Einkauf' },
			{ sourceId: ids.src, path: 'Abt/50%_Rabatt' }
		]);
		expect(r).toMatchObject({ ok: true, added: 2 });
		ids.eink = (r as { areaId: string }).areaId;
		const setup = (await areaSetup(ids.eink))!;
		expect(setup.preview.teams).toEqual([
			{
				name: 'Beschaffung',
				channels: [
					{ name: 'Allgemein', private: false, folders: [] },
					{ name: '50 _Rabatt', private: false, folders: ['Abt/50%_Rabatt'] },
					{ name: 'Einkauf', private: false, folders: ['Abt/Einkauf'] }
				]
			}
		]);
	});

	it('zeigt dem Bereich nur die Unterordner seiner eigenen Ordner', async () => {
		const { areaSubfolders } = await import('./setup.ts');
		const fin = (await areaSubfolders(ids.fin, ids.src, 'Abt/Finanzen'))!;
		expect(fin.map((n) => [n.name, n.ownTarget])).toEqual([
			['Löhne', true],
			['Uralt', true]
		]);
		expect(fin[0]).toMatchObject({ path: 'Abt/Finanzen/Löhne', files: 10, bytes: '1000' });
		// Ordner eines anderen Bereichs und nicht zugeordnete Ordner sind tabu
		expect(await areaSubfolders(ids.eink, ids.src, 'Abt/Finanzen')).toBeNull();
		expect(await areaSubfolders(ids.fin, ids.src, 'Abt/Einkauf')).toBeNull();
		expect(await areaSubfolders(ids.fin, ids.src, 'Abt')).toBeNull();
		expect(await areaSubfolders(ids.eink, ids.src, 'Abt/Einkauf')).toEqual([]);

		// Gehört ein Unterordner einem anderen Bereich, sieht ihn nur dieser
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const db = getDb();
		await db
			.update(s.mappings)
			.set({ areaId: ids.eink })
			.where(eq(s.mappings.sourcePath, 'Abt/Finanzen/Löhne'));
		expect((await areaSubfolders(ids.fin, ids.src, 'Abt/Finanzen'))!.map((n) => n.name)).toEqual([
			'Uralt'
		]);
		expect(await areaSubfolders(ids.fin, ids.src, 'Abt/Finanzen/Löhne')).toBeNull();
		expect(await areaSubfolders(ids.eink, ids.src, 'Abt/Finanzen/Löhne')).toEqual([]);
		await db
			.update(s.mappings)
			.set({ areaId: ids.fin })
			.where(eq(s.mappings.sourcePath, 'Abt/Finanzen/Löhne'));
	});

	it('ändert die Rolle; ein Team gehört genau einem Bereich', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { areaSetup, setFolderRole } = await import('./setup.ts');
		const row = async (path: string) =>
			(await getDb().select().from(s.mappings).where(eq(s.mappings.sourcePath, path)))[0];
		const loehne = await row('Abt/Finanzen/Löhne');
		const names = { team: 'Finanzen', channel: 'Gehälter' };

		expect(await setFolderRole(ids.eink, loehne.id, 'channel', names)).toMatchObject({ ok: false });
		expect(
			await setFolderRole(ids.fin, loehne.id, 'channel', { team: 'Finanzen', channel: ' ' })
		).toMatchObject({
			ok: false,
			error: 'Bitte gib dem Kanal einen Namen.'
		});
		const taken = await setFolderRole(ids.fin, loehne.id, 'team', {
			team: 'Beschaffung',
			channel: ''
		});
		expect(taken).toMatchObject({ ok: false });
		expect((taken as { error: string }).error).toContain('gehört schon zum Bereich „Beschaffung“');

		const changed = await setFolderRole(ids.fin, loehne.id, 'channel', names);
		expect(changed).toMatchObject({
			ok: true,
			after: { channelName: 'Gehälter', channelType: 'standard' }
		});
		const share = await setFolderRole(ids.fin, loehne.id, 'share', names);
		expect(share).toMatchObject({ ok: true, after: { targetKind: 'nas' } });
		expect((await areaSetup(ids.fin))!.preview.share).toEqual(['Abt/Finanzen/Löhne']);

		// „Ordner im Kanal“: Die eigene Zeile entfällt
		expect(await setFolderRole(ids.fin, loehne.id, 'inherit', names)).toMatchObject({
			ok: true,
			after: null
		});
		expect(await row('Abt/Finanzen/Löhne')).toBeUndefined();

		// Ist das Ziel schon angelegt, bleibt die Rolle
		const top = await row('Abt/Finanzen');
		await getDb()
			.update(s.mappings)
			.set({ status: 'provisioned' })
			.where(eq(s.mappings.id, top.id));
		expect(await setFolderRole(ids.fin, top.id, 'archive', names)).toMatchObject({ ok: false });
		expect(await areaSetup('00000000-0000-4000-8000-000000000000')).toBeNull();
	});

	it('je Ordner ein eigenes Team; ein vergebener Name bekommt eine Nummer', async () => {
		const { addFoldersToArea, areaSetup, setFolderRole } = await import('./setup.ts');
		const r = await addFoldersToArea(
			ids.eink,
			[{ sourceId: ids.src, path: 'Abt/Finanzen/Löhne' }],
			'teams'
		);
		expect(r).toMatchObject({ ok: true, added: 1 });
		const setup = (await areaSetup(ids.eink))!;
		const row = setup.folders.find((f) => f.sourcePath === 'Abt/Finanzen/Löhne')!;
		expect(row).toMatchObject({ role: 'team', target: { teamName: 'Löhne', channelName: '' } });
		expect(setup.preview.teams.map((t) => t.name)).toEqual(['Beschaffung', 'Löhne']);
		// „Finanzen“ heißt schon das Team eines anderen Bereichs
		await setFolderRole(ids.eink, row.id, 'inherit', { team: '', channel: '' });
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		await getDb()
			.insert(s.folders)
			.values({
				scanId: (await getDb().select().from(s.scans).limit(1))[0].id,
				sourceId: ids.src,
				path: 'Abt/Einkauf/Finanzen',
				depth: 3
			});
		await addFoldersToArea(
			ids.eink,
			[{ sourceId: ids.src, path: 'Abt/Einkauf/Finanzen' }],
			'teams'
		);
		expect((await areaSetup(ids.eink))!.preview.teams.map((t) => t.name)).toContain('Finanzen 2');
	});

	it('Rolle direkt beim Anhaken: Team, privater Kanal darunter, neue Ablage', async () => {
		const { areaSetup, createAreaFromFolders } = await import('./setup.ts');
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const [scan] = await getDb().select().from(s.scans).limit(1);
		const f = (path: string) => ({ scanId: scan.id, sourceId: ids.src, path, depth: 2 });
		await getDb()
			.insert(s.folders)
			.values([f('Abt/Technik'), f('Abt/Technik/Pläne'), f('Abt/Technik/Weg'), f('Abt/Werkstatt')]);
		const pick = (path: string, role?: 'team' | 'private' | 'share' | 'channel') => ({
			sourceId: ids.src,
			path,
			role
		});
		const r = await createAreaFromFolders('Technik und Werkstatt', [
			pick('Abt/Werkstatt', 'channel'),
			pick('Abt/Technik', 'team'),
			// liegt im gewählten Ordner, hat aber eine eigene Rolle und bleibt
			pick('Abt/Technik/Pläne', 'private'),
			// ohne eigene Rolle entfällt der Unterordner
			pick('Abt/Technik/Weg')
		]);
		expect(r).toMatchObject({ ok: true, added: 3 });
		const setup = (await areaSetup((r as { areaId: string }).areaId))!;
		expect(setup.folders.map((x) => [x.sourcePath, x.role])).toEqual([
			['Abt/Technik', 'team'],
			['Abt/Technik/Pläne', 'private'],
			['Abt/Werkstatt', 'channel']
		]);
		// Ein Team, das wie der Bereich heißt; der Ordner „Technik“ liegt in „Allgemein“
		expect(setup.preview.teams).toEqual([
			{
				name: 'Technik und Werkstatt',
				channels: [
					{ name: 'Allgemein', private: false, folders: ['Abt/Technik'] },
					{ name: 'Pläne', private: true, folders: ['Abt/Technik/Pläne'] },
					{ name: 'Werkstatt', private: false, folders: ['Abt/Werkstatt'] }
				]
			}
		]);
	});

	it('Zuordnung aufheben und Bereich auflösen', async () => {
		const { areaSetup, dissolveArea, removeFolder } = await import('./setup.ts');
		const { listAreas } = await import('./areas.ts');
		const none = '00000000-0000-4000-8000-000000000000';
		expect(await removeFolder(none)).toMatchObject({ ok: false });
		expect(await dissolveArea(none)).toMatchObject({ ok: false });
		const area = (await listAreas()).find((a) => a.name === 'Technik und Werkstatt')!;
		const before = (await areaSetup(area.id))!;
		const plans = before.folders.find((f) => f.sourcePath === 'Abt/Technik/Pläne')!;
		expect(await removeFolder(plans.id)).toMatchObject({
			ok: true,
			areaId: area.id,
			path: 'Abt/Technik/Pläne',
			before: { channelName: 'Pläne', channelType: 'private' }
		});
		expect((await areaSetup(area.id))!.folders).toHaveLength(2);
		expect(await dissolveArea(area.id)).toEqual({
			ok: true,
			name: 'Technik und Werkstatt',
			folders: expect.arrayContaining(['Abt/Technik', 'Abt/Werkstatt'])
		});
		expect(await areaSetup(area.id)).toBeNull();

		// Ist ein Ziel schon angelegt, geht beides nicht mehr (Abt/Finanzen ist „provisioned“)
		const fin = (await areaSetup(ids.fin))!;
		const top = fin.folders.find((f) => f.sourcePath === 'Abt/Finanzen')!;
		expect(await removeFolder(top.id)).toMatchObject({ ok: false });
		expect(await dissolveArea(ids.fin)).toMatchObject({ ok: false });
		expect(await areaSetup(ids.fin)).not.toBeNull();
	});
});
