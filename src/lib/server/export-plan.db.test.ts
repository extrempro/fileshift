/** Export für Migration Manager gegen eine echte Datenbank. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATION_HEADER } from '../migration-csv.ts';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';
import { GraphError, type GraphClient, type GraphResponse } from './graph.ts';

const SITE = 'https://example.sharepoint.com/sites/Finanzen';

describe.skipIf(!testDbUrl)('Export für Migration Manager', () => {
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
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		ids.actor = (
			await upsertAccountFromLogin({
				entraId: '00000000-0000-4000-8000-000000000d01',
				displayName: 'Ina Beispiel',
				userPrincipalName: 'ina@example.com'
			})
		).id;
		ids.fin = (await createArea('Finanzen', false)).id;
		ids.eink = (await createArea('Einkauf', false)).id;

		const target = (
			areaId: string,
			kind: 'team' | 'nas',
			channelName = '',
			channelType: 'standard' | 'private' = 'standard',
			targetFolder = ''
		) => ({
			areaId,
			targetKind: kind,
			teamName: 'Finanzen',
			channelName,
			channelType,
			targetFolder
		});
		ids.top = (await createMapping(src.id, 'Finanzen', null, target(ids.fin, 'team'))).id;
		ids.priv = (
			await createMapping(
				src.id,
				'Finanzen/Controlling',
				null,
				target(ids.fin, 'team', 'Controlling', 'private', 'Ablage')
			)
		).id;
		ids.nas = (await createMapping(src.id, 'Finanzen/Sicherung', null, target(ids.fin, 'nas'))).id;
		// Zeile eines anderen Bereichs, mitten im exportierten Ordner
		await createMapping(src.id, 'Finanzen/Einkauf', null, {
			...target(ids.eink, 'team'),
			teamName: 'Einkauf'
		});

		const [scan] = await db.insert(s.scans).values({ status: 'done' }).returning();
		const finding = (path: string, rule: string, severity = 'warning') => ({
			scanId: scan.id,
			sourceId: src.id,
			path,
			rule,
			severity
		});
		await db
			.insert(s.findings)
			.values([
				finding('Finanzen/Kasse.accdb', 'type_access'),
				finding('Finanzen/Controlling/Plan.accdb', 'type_access'),
				finding('Finanzen/Sicherung/Alt.accdb', 'type_access'),
				finding('Finanzen/Post.pst', 'type_pst')
			]);
		await db.insert(s.specialDecisions).values([
			{ areaId: ids.fin, groupKey: 'type_access', decision: 'keep_nas' },
			{ areaId: ids.fin, groupKey: 'type_pst', decision: 'move' }
		]);
	});

	afterAll(closeTestDb);

	it('sperrt, solange nichts freigegeben und angelegt ist', async () => {
		const { areaExport } = await import('./export-plan.ts');
		const plan = await areaExport(ids.fin);
		expect(plan?.ready).toBe(false);
		expect(plan?.rows.map((r) => r.sourcePath)).toEqual(['Finanzen', 'Finanzen/Controlling']);
		expect(plan?.rows[0].problems).toEqual([
			'Bereich ist nicht freigegeben',
			'Team oder Kanal ist noch nicht angelegt'
		]);
		expect(plan?.skipped.map((x) => [x.sourcePath, x.reason])).toEqual([
			['Finanzen/Sicherung', 'Kommt in die neue Ablage (Zuordnung)']
		]);
	});

	it('meldet fehlende und unbrauchbare Adressen', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { areaExport } = await import('./export-plan.ts');
		const db = getDb();
		await db.update(s.areas).set({ releaseStatus: 'released' }).where(eq(s.areas.id, ids.fin));
		await db
			.update(s.mappings)
			.set({ status: 'provisioned' })
			.where(eq(s.mappings.areaId, ids.fin));
		await db
			.update(s.mappings)
			.set({ targetSiteUrl: 'https://example.com/irgendwo' })
			.where(eq(s.mappings.id, ids.priv));
		const plan = await areaExport(ids.fin);
		expect(plan?.rows.map((r) => r.problems)).toEqual([
			['Adresse des Dateiordners fehlt (Seite „Teams“)'],
			['Adresse des Dateiordners ist keine SharePoint-Adresse']
		]);
	});

	it('schreibt die Datei und nennt die Nacharbeit', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { leftoversCsv, migrationCsv, saveLibraryName, areaExport } =
			await import('./export-plan.ts');
		const db = getDb();
		await db
			.update(s.mappings)
			.set({ targetSiteUrl: `${SITE}/Shared%20Documents/General` })
			.where(eq(s.mappings.id, ids.top));
		await db
			.update(s.mappings)
			.set({ targetSiteUrl: `${SITE}-Controlling/Shared%20Documents/Controlling` })
			.where(eq(s.mappings.id, ids.priv));
		await saveLibraryName('Dokumente', ids.actor);
		const plan = (await areaExport(ids.fin))!;
		expect(plan.ready).toBe(true);
		expect(migrationCsv(plan).split('\r\n')).toEqual([
			MIGRATION_HEADER,
			`\\\\nas-a\\abt\\Finanzen,,,${SITE},Dokumente,General`,
			`\\\\nas-a\\abt\\Finanzen\\Controlling,,,${SITE}-Controlling,Dokumente,Controlling/Ablage`,
			''
		]);
		// Mehrere Bereiche in einer Datei: eine Kopfzeile, die Zeilen hintereinander
		const { migrationCsvOf } = await import('./export-plan.ts');
		expect(migrationCsvOf([plan, plan]).split('\r\n')).toEqual([
			MIGRATION_HEADER,
			`\\\\nas-a\\abt\\Finanzen,,,${SITE},Dokumente,General`,
			`\\\\nas-a\\abt\\Finanzen\\Controlling,,,${SITE}-Controlling,Dokumente,Controlling/Ablage`,
			`\\\\nas-a\\abt\\Finanzen,,,${SITE},Dokumente,General`,
			`\\\\nas-a\\abt\\Finanzen\\Controlling,,,${SITE}-Controlling,Dokumente,Controlling/Ablage`,
			''
		]);
		expect(plan.leftovers.map((l) => [l.path, l.kind, l.reason, l.targetPath])).toEqual([
			[
				'Finanzen/Controlling',
				'folder',
				'Eigenes Ziel: Team „Finanzen“, privater Kanal „Controlling“, Ordner „Ablage“',
				'General/Controlling'
			],
			[
				'Finanzen/Einkauf',
				'folder',
				'Eigenes Ziel: Team „Einkauf“, Kanal „Allgemein“',
				'General/Einkauf'
			],
			['Finanzen/Sicherung', 'folder', 'Kommt in die neue Ablage', 'General/Sicherung'],
			[
				'Finanzen/Controlling/Plan.accdb',
				'file',
				'Access-Datenbanken: Kommt in die Ablage außerhalb von Teams',
				'Controlling/Ablage/Plan.accdb'
			],
			[
				'Finanzen/Kasse.accdb',
				'file',
				'Access-Datenbanken: Kommt in die Ablage außerhalb von Teams',
				'General/Kasse.accdb'
			]
		]);
		// Reicht der Platz in SharePoint nicht bis zur Reserve, ist der Export gesperrt
		const { saveStorage } = await import('./storage.ts');
		await saveStorage({ quotaGb: 100, reservePercent: 10, auto: false }, 95, ids.actor);
		const tight = (await areaExport(ids.fin))!;
		expect(tight.ready).toBe(false);
		expect(tight.storageProblem).toContain('Der Platz in SharePoint reicht nicht');
		await saveStorage({ quotaGb: 100, reservePercent: 10, auto: false }, 50, ids.actor);
		expect((await areaExport(ids.fin))!.storageProblem).toBeNull();
		await saveStorage({ quotaGb: null, reservePercent: 10, auto: false }, null, ids.actor);

		const csv = leftoversCsv(plan);
		expect(csv.startsWith('﻿"Bereich"')).toBe(true);
		expect(csv).toContain('"Finanzen/Kasse.accdb";"Datei"');
	});

	it('sperrt wieder, wenn ein Blocker dazukommt', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { areaExport } = await import('./export-plan.ts');
		const db = getDb();
		const [scan] = await db.select().from(s.scans).limit(1);
		const [src] = await db.select().from(s.sources).limit(1);
		await db.insert(s.findings).values({
			scanId: scan.id,
			sourceId: src.id,
			path: 'Finanzen/Was?.txt',
			rule: 'invalid_char',
			severity: 'blocker'
		});
		const plan = await areaExport(ids.fin);
		expect(plan?.ready).toBe(false);
		expect(plan?.rows[0].problems).toEqual(['1 offene Blocker im Bereich']);
	});

	it('kennt leere und unbekannte Bereiche', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { areaExport } = await import('./export-plan.ts');
		expect(await areaExport('00000000-0000-4000-8000-00000000ffff')).toBeNull();
		const [empty] = await getDb().insert(s.areas).values({ name: 'Leer' }).returning();
		expect(await areaExport(empty.id)).toMatchObject({ rows: [], ready: false });
	});
	it('sieht am Ziel nach und entfernt nur, was sicher ist', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { cleanupArea } = await import('./cleanup.ts');
		const { createMapping } = await import('./mappings.ts');
		const db = getDb();

		// Von fileshift angelegt: Team mit zwei Kanälen und deren Adressen
		const [team] = await db
			.insert(s.provisionedTeams)
			.values({ name: 'Finanzen', nameKey: 'finanzen', groupId: 'g1', status: 'ready' })
			.returning();
		const channel = (name: string, folderUrl: string) => ({
			teamId: team.id,
			name,
			nameKey: name.toLowerCase(),
			type: 'standard',
			channelId: name,
			folderUrl
		});
		await db
			.insert(s.provisionedChannels)
			.values([
				channel('General', `${SITE}/Shared%20Documents/General`),
				channel('Controlling', `${SITE}-Controlling/Shared%20Documents/Controlling`)
			]);
		// Eine weitere Zeile zielt genau dorthin, wo ein mitkopierter Ordner läge
		const [src] = await db.select().from(s.sources).limit(1);
		const clash = await createMapping(src.id, 'Finanzen/Sub', null, {
			areaId: ids.fin,
			targetKind: 'team',
			teamName: 'Finanzen',
			channelName: '',
			channelType: 'standard',
			targetFolder: 'Sicherung'
		});
		await db
			.update(s.mappings)
			.set({ status: 'provisioned', targetSiteUrl: `${SITE}/Shared%20Documents/General` })
			.where(eq(s.mappings.id, clash.id));

		const items: Record<string, { id: string; folder?: object }> = {
			'site-fin|General/Controlling': { id: 'i2', folder: { childCount: 1 } },
			// eine Datei, wo ein Ordner erwartet wird
			'site-fin|General/Einkauf': { id: 'i3' },
			'site-fin|General/Kasse.accdb': { id: 'i4' },
			'site-ctl|Controlling/Ablage/Plan.accdb': { id: 'i5' }
		};
		const calls: string[] = [];
		let denied = false;
		const ok = (): GraphResponse => ({
			status: 204,
			location: null,
			contentLocation: null,
			body: null
		});
		const client: GraphClient = {
			async get(path) {
				const p = decodeURIComponent(path);
				calls.push(`GET ${p}`);
				if (denied) throw new GraphError(403, 'accessDenied', 'Graph antwortet mit 403');
				if (p.startsWith('/sites/example.sharepoint.com:/sites/Finanzen-Controlling?'))
					return { id: 'site-ctl' };
				if (p.startsWith('/sites/example.sharepoint.com:/sites/Finanzen?'))
					return { id: 'site-fin' };
				const m = /^\/sites\/(site-\w+)\/drive\/root:\/(.+)\?/.exec(p);
				const hit = m ? items[`${m[1]}|${m[2]}`] : undefined;
				if (!hit) throw new GraphError(404, 'itemNotFound', 'Graph antwortet mit 404');
				return hit;
			},
			async post() {
				throw new Error('unerwartet');
			},
			async delete(path) {
				calls.push(`DELETE ${path}`);
				return ok();
			}
		};
		const states = (r: Awaited<ReturnType<typeof cleanupArea>>) =>
			Object.fromEntries(r!.items.map((i) => [i.targetPath, i.state]));

		const check = await cleanupArea(ids.fin, 'check', client);
		expect(states(check)).toEqual({
			'General/Controlling': 'found',
			'General/Einkauf': 'error',
			'General/Sicherung': 'conflict',
			'General/Sub': 'missing',
			'General/Kasse.accdb': 'found',
			'Controlling/Ablage/Plan.accdb': 'found'
		});
		expect(calls.some((c) => c.startsWith('DELETE'))).toBe(false);
		// Für den Konflikt wird Graph gar nicht gefragt
		expect(calls.some((c) => c.includes('General/Sicherung'))).toBe(false);

		// Vor dem Tag des Umzugs wird nichts entfernt, auch nicht in der Ruhephase: Weitere Läufe
		// kopierten es wieder mit
		const early = await cleanupArea(ids.fin, 'delete', client);
		expect(early).toMatchObject({ ok: false, items: [] });
		expect(early!.error).toContain('erst am Tag des Umzugs');
		await db.update(s.areas).set({ phase: 'quiet' }).where(eq(s.areas.id, ids.fin));
		expect((await cleanupArea(ids.fin, 'delete', client))!.ok).toBe(false);

		await db.update(s.areas).set({ phase: 'cutover' }).where(eq(s.areas.id, ids.fin));
		// Eine Site, die fileshift nicht (mehr) kennt, bleibt unberührt
		await db.delete(s.provisionedChannels).where(eq(s.provisionedChannels.nameKey, 'controlling'));
		calls.length = 0;
		const done = await cleanupArea(ids.fin, 'delete', client);
		expect(done!.ok).toBe(true);
		expect(states(done)).toMatchObject({
			'General/Controlling': 'deleted',
			'General/Einkauf': 'error',
			'General/Sicherung': 'conflict',
			'General/Kasse.accdb': 'deleted',
			'Controlling/Ablage/Plan.accdb': 'foreign'
		});
		expect(calls.filter((c) => c.startsWith('DELETE'))).toEqual([
			'DELETE /sites/site-fin/drive/items/i2',
			'DELETE /sites/site-fin/drive/items/i4'
		]);
		expect(done!.counts).toMatchObject({ deleted: 2, conflict: 1, foreign: 1, error: 1 });

		// Fehlende Berechtigung: verständliche Meldung, Abbruch
		denied = true;
		const refused = await cleanupArea(ids.fin, 'delete', client);
		expect(refused!.ok).toBe(false);
		expect(refused!.error).toContain('Schreibzugriff');
		expect(await cleanupArea('00000000-0000-4000-8000-00000000ffff', 'check', client)).toBeNull();
	});

	it('nennt Kopien an früheren Zielen und schont, was jetzt einem anderen Bereich gehört', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		const { areaExport } = await import('./export-plan.ts');
		const db = getDb();
		const site = 'https://example.sharepoint.com/sites/Umzug';
		await db.insert(s.exportSnapshots).values({
			areaId: ids.fin,
			kind: 'full',
			rows: [
				{
					source: '\\\\nas-a\\abt\\Finanzen\\Umzug',
					site,
					library: 'Dokumente',
					folder: 'General/Umzug',
					sourceName: 'Abteilungen',
					sourcePath: 'Finanzen/Umzug'
				}
			]
		});
		const stale = async () =>
			(await areaExport(ids.fin))!.leftovers.find((l) => l.targetPath === 'General/Umzug');
		expect(await stale()).toMatchObject({
			site,
			kind: 'folder',
			conflict: false,
			reason: 'Zieht nicht mehr um, stand aber schon in einem Export'
		});
		// Der Ordner gehört inzwischen einem anderen Bereich und hat dort dasselbe Ziel
		await db
			.update(s.mappings)
			.set({ targetSiteUrl: `${site}/Shared%20Documents/General/Umzug` })
			.where(eq(s.mappings.areaId, ids.eink));
		expect((await stale())!.conflict).toBe(true);
	});
});
