/** Neue Ablage außerhalb von Teams: Plan, Skript und Schritte gegen eine echte Datenbank. */
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Neue Ablage – Schritt für Schritt', () => {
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
		const account = async (n: number, displayName: string, sam: string | null) =>
			(
				await db
					.insert(s.accounts)
					.values({
						entraId: `00000000-0000-4000-8000-00000000e${String(n).padStart(3, '0')}`,
						displayName,
						userPrincipalName: `${n}@example.com`,
						onPremSid: sam ? `S-1-5-21-1-2-3-${n}` : null,
						onPremSamAccountName: sam
					})
					.returning()
			)[0].id;
		ids.ina = await account(1, 'Ina Beispiel', 'ina.beispiel');
		ids.max = await account(2, 'Max Muster', 'max.muster');
		ids.cloud = await account(3, 'Cora Cloud', null);
		ids.fin = (await createArea('Finanzen', false)).id;
		ids.eink = (await createArea('Einkauf', false)).id;

		await db.insert(s.areaRoles).values({ areaId: ids.fin, accountId: ids.ina, role: 'owner' });

		const target = (areaId: string, channelName = '') => ({
			areaId,
			targetKind: 'team' as const,
			teamName: 'Finanzen',
			channelName,
			channelType: 'standard' as const,
			targetFolder: ''
		});
		await createMapping(src.id, 'Finanzen', null, target(ids.fin));
		// Ein ganzer Ordner, den die IT der neuen Ablage zugeordnet hat
		await createMapping(src.id, 'Finanzen/Alt', null, {
			...target(ids.fin),
			targetKind: 'nas' as const,
			teamName: ''
		});
		await createMapping(src.id, 'Einkauf', null, { ...target(ids.eink), teamName: 'Einkauf' });

		const [scan] = await db.insert(s.scans).values({ status: 'done' }).returning();
		const f = (path: string, rule: string) => ({
			scanId: scan.id,
			sourceId: src.id,
			path,
			rule,
			severity: 'warning'
		});
		await db
			.insert(s.findings)
			.values([
				f('Finanzen/Kasse.accdb', 'type_access'),
				f('Finanzen/Alt/Uralt.accdb', 'type_access'),
				f('Finanzen/Post.pst', 'type_pst'),
				f('Einkauf/Lager.accdb', 'type_access')
			]);
		await db.insert(s.specialDecisions).values([
			{ areaId: ids.fin, groupKey: 'type_access', decision: 'keep_nas' },
			{ areaId: ids.fin, groupKey: 'type_pst', decision: 'move' },
			// Einkauf hat nichts für die neue Ablage gewählt
			{ areaId: ids.eink, groupKey: 'type_access', decision: 'move' }
		]);
		await db.insert(s.shareRights).values([
			{ areaId: ids.fin, accountId: ids.max, right: 'read' },
			{ areaId: ids.fin, accountId: ids.cloud, right: 'none' }
		]);
	});

	afterAll(closeTestDb);

	it('nennt, was vorab fehlt', async () => {
		const { movePlan, moveView } = await import('./share-move.ts');
		expect(await movePlan('00000000-0000-4000-8000-000000000000')).toBeNull();
		const plan = (await movePlan(ids.fin))!;
		expect(plan.problems).toEqual([
			'In den Einstellungen fehlt: Volume der NAS, Name der Freigabe für die neue Ablage, Schreibweise der Konten, Name der Domäne, mindestens ein weiterer Eintrag mit „voll“ (zum Beispiel die Administratoren).',
			'Bereich „Finanzen“ ist noch nicht freigegeben.'
		]);
		expect((await moveView(ids.fin))!.step).toBe(1);
		const empty = (await movePlan(ids.eink))!;
		expect(empty.count).toBe(0);
	});

	it('speichert nur gültige Angaben zur NAS', async () => {
		const { loadNasSettings, saveNasSettings } = await import('./share-move.ts');
		const bad = await saveNasSettings({ volume: '/etc', share: 'x' }, ids.ina);
		expect(bad.errors.volume).toBeDefined();
		expect((await loadNasSettings()).volume).toBe('');
		const ok = await saveNasSettings(
			{
				volume: '/volume1',
				share: 'sonderdaten',
				accountFormat: 'backslash',
				domain: 'FIRMA-A',
				extraEntries: 'group:administrators voll'
			},
			ids.ina
		);
		expect(ok.errors).toEqual({});
		expect(await loadNasSettings()).toEqual({
			volume: '/volume1',
			share: 'sonderdaten',
			accountFormat: 'backslash',
			domain: 'FIRMA-A',
			groupPattern: 'fs-ablage-{bereich}-{recht}',
			extraEntries: 'group:administrators voll',
			lockPrincipal: ''
		});
	});

	it('baut den Plan: ganze Ordner, einzelne Dateien, Rechte', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { movePlan } = await import('./share-move.ts');
		await getDb().update(s.areas).set({ releaseStatus: 'released' }).where(eq(s.areas.id, ids.fin));
		const plan = (await movePlan(ids.fin))!;
		expect(plan.problems).toEqual([]);
		expect(plan.sourcePaths).toEqual([{ name: 'Abteilungen', path: '/volume1/abt' }]);
		expect(plan.areas).toHaveLength(1);
		expect(plan.areas[0]).toMatchObject({
			name: 'Finanzen',
			folder: '/volume1/sonderdaten/Finanzen',
			items: 2,
			groups: [
				{
					name: 'fs-ablage-finanzen-aendern',
					right: 'change',
					members: [{ displayName: 'Ina Beispiel', sam: 'ina.beispiel' }]
				},
				{
					name: 'fs-ablage-finanzen-lesen',
					right: 'read',
					members: [{ displayName: 'Max Muster', sam: 'max.muster' }]
				}
			]
		});
		expect(plan.script).toContain(
			"right '/volume1/sonderdaten/Finanzen' 'group:FIRMA-A\\fs-ablage-finanzen-aendern' rwxpdDaARWc--"
		);
		expect(plan.script).not.toContain('ina.beispiel');
		expect(plan.count).toBe(2);
		expect(plan.rightCount).toBe(3);
		// Der Bereichsordner erbt nichts; die Verwaltung steht ausdrücklich da
		expect(plan.script).toContain(
			"right '/volume1/sonderdaten/Finanzen' 'group:administrators' rwxpdDaARWcCo"
		);
		// Der zugeordnete Ordner als Ganzes; die Datei darin wird nicht noch einmal genannt
		expect(plan.script).toContain(
			"move '/volume1/abt/Finanzen/Alt' '/volume1/sonderdaten/Finanzen/Abteilungen/Finanzen/Alt'"
		);
		expect(plan.script).toContain(
			"move '/volume1/abt/Finanzen/Kasse.accdb' '/volume1/sonderdaten/Finanzen/Abteilungen/Finanzen/Kasse.accdb'"
		);
		expect(plan.script).not.toContain('Uralt.accdb');
		expect(plan.script).not.toContain('Post.pst');
		expect(plan.script).not.toContain('Lager.accdb');
		expect(plan.token).toMatch(/^[0-9a-f]{8}$/);
		// Dieselbe Liste ergibt dieselbe Kennung, auch an einem anderen Tag
		expect((await movePlan(ids.fin, new Date(2030, 0, 1)))!.token).toBe(plan.token);
	});

	it('nimmt ganze Ordner mit, die die IT der neuen Ablage zugeordnet hat', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { createMapping } = await import('./mappings.ts');
		const { movePlan } = await import('./share-move.ts');
		const { areaSpecial, hasShareFolders } = await import('./area-special.ts');
		const db = getDb();
		const [src] = await db.select().from(s.sources).limit(1);
		const nas = {
			targetKind: 'nas' as const,
			teamName: '',
			channelName: '',
			channelType: 'standard' as const,
			targetFolder: ''
		};
		// Einkauf hat in Schritt 4 nichts für die neue Ablage gewählt, bekommt aber einen ganzen Ordner
		expect(await hasShareFolders(ids.eink)).toBe(false);
		expect((await areaSpecial(ids.eink)).keeps).toBe(false);
		const programs = await createMapping(src.id, 'Einkauf/Programme', null, {
			...nas,
			areaId: ids.eink
		});
		// Ein Ordner unterhalb eines Ordners, der schon als Ganzes verschoben wird
		const inner = await createMapping(src.id, 'Finanzen/Alt/Tief', null, {
			...nas,
			areaId: ids.fin
		});
		expect(await hasShareFolders(ids.eink)).toBe(true);
		expect((await areaSpecial(ids.eink)).keeps).toBe(true);
		await db.insert(s.areaRoles).values({ areaId: ids.eink, accountId: ids.max, role: 'owner' });
		// Eine neue Zuordnung hebt die Freigabe des Bereichs auf; hier gelten beide wieder als freigegeben
		const release = () =>
			db
				.update(s.areas)
				.set({ releaseStatus: 'released' })
				.where(inArray(s.areas.id, [ids.eink, ids.fin]));
		await release();

		const plan = (await movePlan(ids.fin))!;
		expect(plan.problems).toEqual([]);
		expect(plan.areas.map((a) => [a.name, a.items])).toEqual([['Finanzen', 2]]);
		// „Finanzen/Alt/Tief“ steckt in „Finanzen/Alt“ und wird nicht eigens verschoben
		expect(plan.script).not.toContain("Finanzen/Alt/Tief'");

		// Jeder Bereich hat seinen eigenen Plan
		const other = (await movePlan(ids.eink))!;
		expect(other.problems).toEqual([]);
		expect(other.area).toMatchObject({ name: 'Einkauf' });
		expect(other.areas.map((a) => [a.name, a.items])).toEqual([['Einkauf', 1]]);
		expect(other.script).toContain(
			"move '/volume1/abt/Einkauf/Programme' '/volume1/sonderdaten/Einkauf/Abteilungen/Einkauf/Programme'"
		);
		expect(other.script).toContain("'group:FIRMA-A\\fs-ablage-einkauf-aendern'");
		expect(other.script).not.toContain('Finanzen');
		expect(other.token).not.toBe(plan.token);

		// Für die folgenden Tests wieder wie vorher
		await db.delete(s.mappings).where(eq(s.mappings.id, programs.id));
		await db.delete(s.mappings).where(eq(s.mappings.id, inner.id));
		await db.delete(s.areaRoles).where(eq(s.areaRoles.areaId, ids.eink));
		await release();
	});

	it('meldet Personen ohne Konto im lokalen Verzeichnis', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { movePlan } = await import('./share-move.ts');
		const db = getDb();
		await db
			.update(s.shareRights)
			.set({ right: 'change' })
			.where(eq(s.shareRights.accountId, ids.cloud));
		expect((await movePlan(ids.fin))!.problems).toEqual([
			'„Cora Cloud“ (Bereich „Finanzen“) hat kein Konto im lokalen Verzeichnis und kann in keine Gruppe aufgenommen werden.'
		]);
		await db
			.update(s.shareRights)
			.set({ right: 'none' })
			.where(eq(s.shareRights.accountId, ids.cloud));
	});

	it('führt Schritt für Schritt und nimmt nur passende Ergebnisse an', async () => {
		const m = await import('./share-move.ts');
		const step = async () => (await m.moveView(ids.fin))!.step;
		expect(await step()).toBe(2);
		expect((await m.keepScript(ids.fin, ids.ina)).ok).toBe(false);
		expect(
			(await m.submitResult(ids.fin, 'probe', 'ERGEBNIS probe 00000000 2 0 0 0 0', ids.ina)).ok
		).toBe(false);
		expect((await m.confirmPrepared(ids.fin, ids.ina)).ok).toBe(true);
		expect((await m.confirmPrepared(ids.fin, ids.ina)).ok).toBe(false);
		expect(await step()).toBe(3);
		expect((await m.keepScript(ids.fin, ids.ina)).ok).toBe(true);
		const view = (await m.moveView(ids.fin))!;
		expect(view.step).toBe(4);
		expect(view.kept).toMatchObject({ count: 2, rights: 3, stale: false });
		expect(view.kept!.hash).toMatch(/^[0-9a-f]{64}$/);
		const t = view.kept!.token;

		const wrong = await m.submitResult(ids.fin, 'probe', `ERGEBNIS probe ${t} 1 1 0 0 0`, ids.ina);
		expect(wrong).toMatchObject({
			ok: false,
			problems: ['1 von 2 Einträgen sind in Ordnung.', '1 Einträge fehlen in der Quelle.']
		});
		expect((await m.submitResult(ids.fin, 'probe', 'unsinn', ids.ina)).ok).toBe(false);
		expect((await m.submitResult(ids.fin, 'run', `ERGEBNIS run ${t} 2 0 0 0 3`, ids.ina)).ok).toBe(
			false
		);
		expect(await step()).toBe(4);
		expect(
			(await m.submitResult(ids.fin, 'probe', `Ausgabe\nERGEBNIS probe ${t} 2 0 0 0 0\n`, ids.ina))
				.ok
		).toBe(true);
		expect(await step()).toBe(5);
	});

	it('geht vor dem Verschieben zurück zu Schritt 3, wenn sich die Liste ändert', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const m = await import('./share-move.ts');
		const db = getDb();
		await db
			.update(s.shareRights)
			.set({ right: 'change' })
			.where(eq(s.shareRights.accountId, ids.max));
		let view = (await m.moveView(ids.fin))!;
		expect(view.step).toBe(3);
		expect(view.kept?.stale).toBe(true);
		expect((await m.keepScript(ids.fin, ids.ina)).ok).toBe(true);
		view = (await m.moveView(ids.fin))!;
		// Der Probelauf muss mit dem neuen Skript wiederholt werden
		expect(view.step).toBe(4);
		const t = view.kept!.token;
		expect(
			(await m.submitResult(ids.fin, 'probe', `ERGEBNIS probe ${t} 2 0 0 0 0`, ids.ina)).ok
		).toBe(true);
		expect((await m.submitResult(ids.fin, 'run', `ERGEBNIS run ${t} 2 0 0 0 1`, ids.ina)).ok).toBe(
			false
		);
		expect((await m.submitResult(ids.fin, 'run', `ERGEBNIS run ${t} 2 0 0 0 2`, ids.ina)).ok).toBe(
			true
		);
		expect((await m.moveView(ids.fin))!.step).toBe(6);
	});

	it('nach dem Verschieben gilt das festgehaltene Skript; Abschluss vermerkt die Rechte', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const m = await import('./share-move.ts');
		const db = getDb();
		// Der nächste Scan findet die verschobenen Dateien nicht mehr
		await db.delete(s.findings);
		let view = (await m.moveView(ids.fin))!;
		expect(view.step).toBe(6);
		expect(view.kept).toMatchObject({ count: 2, stale: false });
		expect((await m.keepScript(ids.fin, ids.ina)).ok).toBe(false);
		expect((await m.finishMove(ids.fin, ids.ina)).ok).toBe(false);
		const t = view.kept!.token;
		expect(
			(await m.submitResult(ids.fin, 'check', `ERGEBNIS check ${t} 2 0 0 0 2`, ids.ina)).ok
		).toBe(true);
		expect((await m.finishMove(ids.fin, ids.ina)).ok).toBe(true);
		view = (await m.moveView(ids.fin))!;
		expect(view.step).toBe(8);
		const rights = await db.select().from(s.shareRights).where(eq(s.shareRights.areaId, ids.fin));
		expect(rights.every((r) => r.appliedAt !== null)).toBe(true);
		const row = (await m.moveState(ids.fin))!;
		expect(row.updatedBy).toBe(ids.ina);
		expect(row.script).toContain('ERGEBNIS');
	});
});
