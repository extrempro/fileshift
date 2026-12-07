/** Bereichsansicht Schritt 1 und Rückfragen gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Bereichsansicht: Struktur prüfen', () => {
	const ids: Record<string, string> = {};
	const team = (extra: object = {}) => ({
		targetKind: 'team' as const,
		teamName: 'Finanzen',
		channelName: '',
		channelType: 'standard' as const,
		targetFolder: '',
		areaId: ids.area,
		...extra
	});

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const { sources } = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const [s] = await getDb()
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		const a = await upsertAccountFromLogin({
			entraId: '00000000-0000-4000-8000-0000000000c1',
			displayName: 'Ina Beispiel',
			userPrincipalName: 'ina@example.com'
		});
		ids.ina = a.id;
		ids.area = (await createArea('Finanzen', false)).id;
		ids.other = (await createArea('Einkauf', false)).id;
		ids.m1 = (await createMapping(s.id, 'Finanzen', null, team())).id;
		ids.m2 = (
			await createMapping(
				s.id,
				'Finanzen/Löhne',
				null,
				team({ channelName: 'Löhne', channelType: 'private' })
			)
		).id;
		ids.foreign = (
			await createMapping(s.id, 'Einkauf', null, team({ teamName: 'Einkauf', areaId: ids.other }))
		).id;
	});

	afterAll(closeTestDb);

	it('zeigt nur die Zeilen des eigenen Bereichs', async () => {
		const v = await import('./area-view.ts');
		const rows = await v.areaStructure(ids.area);
		expect(rows.map((r) => [r.sourcePath, r.agreed, r.openWish])).toEqual([
			['Finanzen', false, false],
			['Finanzen/Löhne', false, false]
		]);
		expect(v.structureProgress(rows)).toEqual({ total: 2, agreed: 0, done: false });
		expect(v.structureProgress([])).toEqual({ total: 0, agreed: 0, done: false });
	});

	it('bestätigen, zurücknehmen; fremde Zeilen sind tabu', async () => {
		const v = await import('./area-view.ts');
		expect(await v.confirmMapping(ids.area, ids.foreign)).toBeNull();
		expect(await v.requestChange(ids.area, ids.foreign, 'bitte anders', ids.ina)).toBeNull();
		expect(await v.unconfirmMapping(ids.area, ids.foreign)).toBeNull();
		expect(await v.confirmMapping(ids.area, ids.m1)).toMatchObject({ sourcePath: 'Finanzen' });
		expect(await v.confirmMapping(ids.area, ids.m1)).toBeNull();
		expect((await v.areaStructure(ids.area))[0].agreed).toBe(true);
		expect(await v.unconfirmMapping(ids.area, ids.m1)).not.toBeNull();
		expect((await v.areaStructure(ids.area))[0].agreed).toBe(false);
	});

	it('Änderungswunsch: Zeile wieder offen, „Alles passt“ lässt sie aus', async () => {
		const v = await import('./area-view.ts');
		const r = await import('./requests.ts');
		expect(r.validateRequestText(' a ')).not.toBeNull();
		expect(r.validateRequestText('x'.repeat(2001))).not.toBeNull();
		expect(r.validateRequestText('Bitte eigener Kanal')).toBeNull();
		await v.confirmMapping(ids.area, ids.m2);
		const wish = await v.requestChange(ids.area, ids.m2, '  Bitte anderer Name  ', ids.ina);
		ids.wish = wish!.id;
		expect(wish).toMatchObject({
			kind: 'change',
			reference: ids.m2,
			text: 'Bitte anderer Name',
			status: 'open'
		});
		expect(await r.openRequestCount()).toBe(1);

		expect((await v.confirmAll(ids.area)).map((x) => x.id)).toEqual([ids.m1]);
		const rows = await v.areaStructure(ids.area);
		expect(rows.map((x) => [x.agreed, x.openWish])).toEqual([
			[true, false],
			[false, true]
		]);
		// der andere Bereich bleibt unberührt
		expect((await v.areaStructure(ids.other))[0].agreed).toBe(false);
	});

	it('IT antwortet und erledigt; der Bereich sieht die Antwort', async () => {
		const v = await import('./area-view.ts');
		const r = await import('./requests.ts');
		const list = await r.listRequests();
		expect(list).toHaveLength(1);
		expect(list[0]).toMatchObject({
			areaName: 'Finanzen',
			createdByName: 'Ina Beispiel',
			mappingId: ids.m2,
			mappingPath: 'Finanzen/Löhne'
		});
		expect(await r.answerRequest(ids.wish, 'Machen wir.', ids.ina)).toMatchObject({
			status: 'answered'
		});
		expect(await r.openRequestCount()).toBe(0);
		const row = (await v.areaStructure(ids.area))[1];
		expect(row.openWish).toBe(false);
		expect(row.wishes[0]).toMatchObject({ answer: 'Machen wir.', status: 'answered' });
		// „Alle passen“ nimmt eine Antwort der IT nicht mit, die Person entscheidet einzeln
		expect(await v.confirmAll(ids.area)).toEqual([]);
		expect(await v.confirmMapping(ids.area, ids.m2)).not.toBeNull();

		expect(await r.closeRequest(ids.wish)).toMatchObject({ status: 'closed' });
		expect(await r.closeRequest(ids.wish)).toBeNull();
		expect(await r.answerRequest(ids.wish, 'nochmal', ids.ina)).toBeNull();
		expect((await v.areaStructure(ids.area))[1].wishes).toEqual([]);
		expect(await r.listRequests()).toEqual([]);
		expect(await r.listRequests(['closed'])).toHaveLength(1);
	});

	it('ändert die IT das Ziel, muss der Bereich neu bestätigen', async () => {
		const v = await import('./area-view.ts');
		const { updateMapping } = await import('./mappings.ts');
		// nur der Bereich geändert: Bestätigung bleibt
		await updateMapping(ids.m1, team());
		expect((await v.areaStructure(ids.area))[0].agreed).toBe(true);
		await updateMapping(ids.m1, team({ teamName: 'Finanzen und Controlling' }));
		const rows = await v.areaStructure(ids.area);
		expect(rows[0].agreed).toBe(false);
		expect(v.structureProgress(rows)).toEqual({ total: 2, agreed: 1, done: false });
	});

	it('Schritt 2: Funde des Bereichs, gebündelt; tiefste Zeile entscheidet', async () => {
		const { getDb } = await import('./db/index.ts');
		const { findings, scans, sources } = await import('./db/schema.ts');
		const v = await import('./area-view.ts');
		const { createMapping, updateMapping } = await import('./mappings.ts');
		const db = getDb();
		expect(await v.areaFindingGroups(ids.area)).toBeNull();
		const [src] = await db.select().from(sources).limit(1);
		const [scan] = await db
			.insert(scans)
			.values({ status: 'done', finishedAt: new Date() })
			.returning();
		const f = (path: string, rule: string, severity: string, extra: object = {}) => ({
			scanId: scan.id,
			sourceId: src.id,
			path,
			rule,
			severity,
			...extra
		});
		await db.insert(findings).values([
			f('Finanzen/a:b.txt', 'invalid_char', 'blocker'),
			f('Finanzen/Löhne/lang.docx', 'path_length', 'blocker', { details: { total: 420 } }),
			f('Finanzen/Sub/alt.xlsx', 'excel_links', 'warning'),
			f('Finanzen/big.bin', 'very_large', 'warning'),
			f('Finanzen/Thumbs.db', 'excluded_windows', 'excluded'),
			f('Finanzen/ok?.txt', 'invalid_char', 'blocker', { status: 'exception' }),
			f('Finanzen/geheim', 'unreadable', 'blocker'),
			f('Einkauf/x?.txt', 'invalid_char', 'blocker'),
			// gleicher Anfang, aber anderer Ordner
			f('Finanzenplan/y:.txt', 'invalid_char', 'blocker')
		]);
		const g = (await v.areaFindingGroups(ids.area))!;
		expect(g.groups.map((x) => [x.rule, x.blocker, x.count])).toEqual([
			['path_length', true, 1],
			['invalid_char', true, 1],
			['excel_links', false, 1]
		]);
		expect(g.groups[0].items[0]).toMatchObject({
			path: 'Finanzen/Löhne/lang.docx',
			hint: '20 Zeichen zu lang'
		});
		expect(g.groups[1].items[0].hint).toBe('Vorschlag: „a-b.txt“');
		expect(g).toMatchObject({ blockers: 2, later: 1, unreadable: 1, excluded: 1, exceptions: 1 });

		const all = await v.areaFindingsCsv(ids.area, null);
		expect(all.rows).toBe(3);
		expect(all.csv).toContain('"Finanzen/Löhne";"lang.docx";"20 Zeichen zu lang"');
		expect(all.csv).not.toContain('Einkauf');
		expect((await v.areaFindingsCsv(ids.area, 'excel_links')).rows).toBe(1);

		// Unterordner gehört einem anderen Bereich: seine Funde wandern mit
		await createMapping(
			src.id,
			'Finanzen/Sub',
			null,
			team({ teamName: 'Einkauf', areaId: ids.other })
		);
		// Ordner bleibt auf der NAS: seine Funde zählen nicht mehr
		await updateMapping(ids.m2, team({ targetKind: 'nas' }));
		const after = (await v.areaFindingGroups(ids.area))!;
		expect(after.groups.map((x) => x.rule)).toEqual(['invalid_char']);
		expect((await v.areaFindingGroups(ids.other))!.groups.map((x) => [x.rule, x.count])).toEqual([
			['invalid_char', 1],
			['excel_links', 1]
		]);
	});

	it('Schritt 2: Einträge je Ordner, Ordner oder Datei, Pfad für Nutzer, weitere nachladen', async () => {
		const { getDb } = await import('./db/index.ts');
		const { findings, folders, scans, sources } = await import('./db/schema.ts');
		const { desc, eq } = await import('drizzle-orm');
		const v = await import('./area-view.ts');
		const db = getDb();
		const [src] = await db.select().from(sources).limit(1);
		const [scan] = await db.select().from(scans).orderBy(desc(scans.startedAt)).limit(1);
		const f = (path: string) => ({
			scanId: scan.id,
			sourceId: src.id,
			path,
			rule: 'reserved_name',
			severity: 'blocker'
		});
		await db
			.insert(folders)
			.values({ scanId: scan.id, sourceId: src.id, path: 'Finanzen/Neu/aux', depth: 3 });
		await db.insert(findings).values([
			f('Finanzen/con.txt'),
			f('Finanzen/Neu/aux'),
			...[1, 2, 3, 4, 5, 6].map((n) => f(`Finanzen/Neu/nul${n}.pdf`)),
			// gehört einem anderen Bereich
			f('Finanzen/Sub/prn.txt'),
			f('Einkauf/lpt1.txt')
		]);
		await db.update(sources).set({ userPath: 'S:\\' }).where(eq(sources.id, src.id));

		// Zu lange Pfade nennen, wie viele Zeichen der Eintrag braucht und wie viele ihm zustehen
		await db.insert(findings).values({
			scanId: scan.id,
			sourceId: src.id,
			path: 'Finanzen/Neu/sehr lang.docx',
			rule: 'path_length',
			severity: 'blocker',
			details: { relLength: 323, prefixLength: 85, total: 408, provisional: false }
		});
		expect((await v.areaLongPaths(ids.area))!).toMatchObject({
			limit: 400,
			prefix: { min: 85, max: 85, provisional: false }
		});

		// Lange Namen am PC: dieselbe Rechnung mit der Grenze aus den Einstellungen
		await db.insert(findings).values({
			scanId: scan.id,
			sourceId: src.id,
			path: 'Finanzen/Neu/lang am PC.docx',
			rule: 'local_path_length',
			severity: 'warning',
			details: { relLength: 210, prefixLength: 60, total: 270, provisional: true }
		});
		const local = (await v.areaLongPaths(ids.area, 'local_path_length', 255))!;
		expect(local).toMatchObject({ limit: 255, worst: 15, prefix: { min: 60, max: 60 } });
		expect(
			(await v.areaFindingFolders(ids.area, 255))!.get('local_path_length')!.folders[0].items[0]
		).toMatchObject({ name: 'lang am PC.docx', hint: '210 von 195 Zeichen' });
		// Ohne Grenze bleibt der Hinweis leer
		expect(
			(await v.areaFindingFolders(ids.area))!.get('local_path_length')!.folders[0].items[0].hint
		).toBe('');
		expect(
			(await v.areaFolderItems(ids.area, 'local_path_length', src.id, 'Finanzen/Neu', 0, 255))[0]
				.hint
		).toBe('210 von 195 Zeichen');

		const groups = (await v.areaFindingFolders(ids.area))!;
		expect(groups.get('path_length')!.folders[0].items).toEqual([
			{ name: 'sehr lang.docx', isFolder: false, hint: '323 von 315 Zeichen', suggestion: '' }
		]);
		const reserved = groups.get('reserved_name')!;
		expect(reserved.folderCount).toBe(2);
		// Der Ordner mit den meisten Einträgen zuerst; je Ordner nur die ersten Einträge
		expect(reserved.folders.map((x) => [x.folder, x.count, x.items.length, x.userPath])).toEqual([
			['Finanzen/Neu', 7, v.FOLDER_ITEMS_SHOWN, 'S:\\Finanzen\\Neu'],
			['Finanzen', 1, 1, 'S:\\Finanzen']
		]);
		expect(reserved.folders[0].items[0]).toEqual({
			name: 'aux',
			isFolder: true,
			hint: '',
			suggestion: ''
		});
		expect(reserved.folders[0].items[1]).toMatchObject({ name: 'nul1.pdf', isFolder: false });
		// Der Namensvorschlag steht eigens da, nicht mehr im Hinweis
		expect(groups.get('invalid_char')!.folders[0].items).toEqual([
			{ name: 'a:b.txt', isFolder: false, hint: '', suggestion: 'a-b.txt' }
		]);
		// Fremde Ordner fehlen
		expect(
			(await v.areaFindingFolders(ids.other))!.get('reserved_name')!.folders.map((x) => x.folder)
		).toEqual(['Einkauf', 'Finanzen/Sub']);

		// Weitere Einträge desselben Ordners, nur direkt darin
		const more = await v.areaFolderItems(ids.area, 'reserved_name', src.id, 'Finanzen/Neu', 5);
		expect(more.map((x) => x.name)).toEqual(['nul5.pdf', 'nul6.pdf']);
		expect(
			(await v.areaFolderItems(ids.area, 'reserved_name', src.id, 'Finanzen', 0)).map((x) => x.name)
		).toEqual(['con.txt']);
		// Ordner eines anderen Bereichs und unbekannte Arten liefern nichts
		expect(await v.areaFolderItems(ids.area, 'reserved_name', src.id, 'Finanzen/Sub', 0)).toEqual(
			[]
		);
		expect(await v.areaFolderItems(ids.area, 'quatsch', src.id, 'Finanzen', 0)).toEqual([]);
	});

	it('Schritt 2: IT um Hilfe bitten', async () => {
		const v = await import('./area-view.ts');
		const r = await import('./requests.ts');
		expect(await v.requestHelp(ids.area, 'gibt_es_nicht', 'Hilfe bitte', ids.ina)).toBeNull();
		const row = await v.requestHelp(
			ids.area,
			'invalid_char',
			'Wie benenne ich 200 Dateien um?',
			ids.ina
		);
		expect(row).toMatchObject({ kind: 'help', reference: 'invalid_char', status: 'open' });
		expect((await r.listRequests())[0]).toMatchObject({
			kind: 'help',
			rule: 'invalid_char',
			mappingId: null
		});
		await r.answerRequest(row!.id, 'Wir schicken dir ein Werkzeug.', ids.ina);
		expect(await v.areaHelpRequests(ids.area)).toMatchObject([
			{ rule: 'invalid_char', status: 'answered', answer: 'Wir schicken dir ein Werkzeug.' }
		]);
		expect(await v.areaHelpRequests(ids.other)).toEqual([]);
	});

	it('Bitte um Hilfe zu einem Schritt', async () => {
		const v = await import('./area-view.ts');
		const r = await import('./requests.ts');
		expect(await v.requestStepHelp(ids.area, 6, 'Hilfe bitte', ids.ina)).toBeNull();
		expect(await v.requestStepHelp(ids.area, 1.5, 'Hilfe bitte', ids.ina)).toBeNull();
		const row = await v.requestStepHelp(ids.area, 3, ' Wer soll Besitzer werden? ', ids.ina);
		expect(row).toMatchObject({
			kind: 'help',
			reference: 'step:3',
			status: 'open',
			text: 'Wer soll Besitzer werden?'
		});
		const general = await v.requestStepHelp(ids.area, 0, 'Wann ziehen wir um?', ids.ina);
		expect(general).toMatchObject({ reference: 'step:0' });
		expect((await r.listRequests())[0]).toMatchObject({ kind: 'help', mappingId: null });
		const mine = await v.areaHelpRequests(ids.area);
		expect(mine.map((x) => x.rule)).toEqual(expect.arrayContaining(['step:3', 'step:0']));
		expect((await v.areaHelpRequests(ids.other)).map((x) => x.rule)).not.toContain('step:3');
	});
});
