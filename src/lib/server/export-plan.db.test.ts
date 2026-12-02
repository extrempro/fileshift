/** Export für Migration Manager gegen eine echte Datenbank. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATION_HEADER } from '../migration-csv.ts';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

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
		const [wave] = await db.insert(s.waves).values({ name: 'Welle 1' }).returning();
		ids.wave = wave.id;
		const [other] = await db.insert(s.waves).values({ name: 'Welle 2' }).returning();
		ids.other = other.id;
		await db.update(s.areas).set({ waveId: wave.id }).where(eq(s.areas.id, ids.fin));
		await db.update(s.areas).set({ waveId: other.id }).where(eq(s.areas.id, ids.eink));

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
		ids.old = (
			await createMapping(src.id, 'Finanzen/Altbestand', null, target(ids.fin, 'team', 'Alt'))
		).id;
		// Zeile eines anderen Bereichs in einer anderen Welle, mitten im exportierten Ordner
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
			{ areaId: ids.fin, groupKey: 'type_pst', decision: 'move' },
			{ areaId: ids.fin, groupKey: `old:${ids.old}`, decision: 'delete' }
		]);
	});

	afterAll(closeTestDb);

	it('sperrt, solange nichts freigegeben und angelegt ist', async () => {
		const { waveExport } = await import('./export-plan.ts');
		const plan = await waveExport(ids.wave);
		expect(plan?.ready).toBe(false);
		expect(plan?.rows.map((r) => r.sourcePath)).toEqual(['Finanzen', 'Finanzen/Controlling']);
		expect(plan?.rows[0].problems).toEqual([
			'Bereich ist nicht freigegeben',
			'Team oder Kanal ist noch nicht angelegt'
		]);
		expect(plan?.skipped.map((x) => [x.sourcePath, x.reason])).toEqual([
			['Finanzen/Altbestand', 'Alter Bestand: Wird nicht mehr gebraucht'],
			['Finanzen/Sicherung', 'Bleibt auf dem Laufwerk (Zuordnung)']
		]);
	});

	it('meldet fehlende und unbrauchbare Adressen', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { waveExport } = await import('./export-plan.ts');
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
		const plan = await waveExport(ids.wave);
		expect(plan?.rows.map((r) => r.problems)).toEqual([
			['Adresse des Dateiordners fehlt (Seite „Teams“)'],
			['Adresse des Dateiordners ist keine SharePoint-Adresse']
		]);
	});

	it('schreibt die Datei und nennt die Nacharbeit', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { leftoversCsv, migrationCsv, saveLibraryName, waveExport } =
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
		const plan = (await waveExport(ids.wave))!;
		expect(plan.ready).toBe(true);
		expect(migrationCsv(plan).split('\r\n')).toEqual([
			MIGRATION_HEADER,
			`\\\\nas-a\\abt\\Finanzen,,,${SITE},Dokumente,General`,
			`\\\\nas-a\\abt\\Finanzen\\Controlling,,,${SITE}-Controlling,Dokumente,Controlling/Ablage`,
			''
		]);
		expect(plan.leftovers.map((l) => [l.path, l.kind, l.reason, l.targetPath])).toEqual([
			['Finanzen/Altbestand', 'folder', 'Zieht nicht mit um (Schritt 4)', 'General/Altbestand'],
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
			['Finanzen/Sicherung', 'folder', 'Bleibt auf dem Laufwerk', 'General/Sicherung'],
			[
				'Finanzen/Controlling/Plan.accdb',
				'file',
				'Access-Datenbanken: Bleibt auf dem Laufwerk',
				'Controlling/Ablage/Plan.accdb'
			],
			[
				'Finanzen/Kasse.accdb',
				'file',
				'Access-Datenbanken: Bleibt auf dem Laufwerk',
				'General/Kasse.accdb'
			]
		]);
		const csv = leftoversCsv(plan);
		expect(csv.startsWith('﻿"Bereich"')).toBe(true);
		expect(csv).toContain('"Finanzen/Kasse.accdb";"Datei"');
	});

	it('sperrt wieder, wenn ein Blocker dazukommt', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { waveExport } = await import('./export-plan.ts');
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
		const plan = await waveExport(ids.wave);
		expect(plan?.ready).toBe(false);
		expect(plan?.rows[0].problems).toEqual(['1 offene Blocker im Bereich']);
	});

	it('kennt leere und unbekannte Wellen', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { waveExport } = await import('./export-plan.ts');
		expect(await waveExport('00000000-0000-4000-8000-00000000ffff')).toBeNull();
		const [empty] = await getDb().insert(s.waves).values({ name: 'Leer' }).returning();
		expect(await waveExport(empty.id)).toMatchObject({ rows: [], ready: false });
	});
});
