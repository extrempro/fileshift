/** Umzug je Bereich gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseDay } from '../move.ts';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Umzug je Bereich', () => {
	const ids: Record<string, string> = {};

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const { folders, scans, sources } = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { assignRole, createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const db = getDb();
		const [s] = await db
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		const a = await upsertAccountFromLogin({
			entraId: '00000000-0000-4000-8000-000000000a01',
			displayName: 'Ina Beispiel',
			userPrincipalName: 'ina@example.com'
		});
		ids.ina = a.id;
		ids.fin = (await createArea('Finanzen', false)).id;
		ids.eink = (await createArea('Einkauf', false)).id;
		await assignRole(ids.fin, ids.ina, 'owner');
		const [scan] = await db.insert(scans).values({ status: 'done' }).returning();
		const f = (path: string, bytes: bigint) => ({
			scanId: scan.id,
			sourceId: s.id,
			path,
			depth: path.split('/').length,
			bytesTotal: bytes
		});
		await db
			.insert(folders)
			.values([f('Finanzen', 1000n), f('Finanzen/Alt', 400n), f('Einkauf', 5000n)]);
		const target = (areaId: string, kind: 'team' | 'nas' = 'team') => ({
			targetKind: kind,
			teamName: 'Team',
			channelName: '',
			channelType: 'standard' as const,
			targetFolder: '',
			areaId
		});
		await createMapping(s.id, 'Finanzen', null, target(ids.fin));
		await createMapping(s.id, 'Finanzen/Alt', null, target(ids.fin, 'nas'));
		await createMapping(s.id, 'Einkauf', null, target(ids.eink));
	});

	afterAll(closeTestDb);

	it('Speicherbedarf und größte Ordner je Bereich', async () => {
		const m = await import('./move.ts');
		const forecasts = await m.areaForecasts();
		// 1000 − 400 (neue Ablage) = 600, plus 10 % für Versionen
		expect(forecasts.get(ids.fin)).toBe(660n);
		expect(forecasts.get(ids.eink)).toBe(5500n);
		const list = await m.listMoves();
		expect(list.map((a) => a.name)).toEqual(['Einkauf', 'Finanzen']);
		const fin = list.find((a) => a.id === ids.fin)!;
		expect(fin).toMatchObject({
			phase: 'preparation',
			forecastBytes: '660',
			dueDate: null,
			cutoverDate: null,
			released: false
		});
		// Größte Ordner: nur was umzieht; ohne Kontingent ist der Speicher unbewertet
		expect(fin.largest).toEqual([{ areaName: 'Finanzen', path: 'Finanzen', bytes: 1000 }]);
		expect(fin.storage).toEqual({ light: 'unknown', missingBytes: 0 });
	});

	it('Stationen und Status je Bereich', async () => {
		const { getDb } = await import('./db/index.ts');
		const { requests } = await import('./db/schema.ts');
		const m = await import('./move.ts');
		expect((await m.areaWork()).get(ids.fin)).toEqual({
			mappings: 2,
			targets: 1,
			targetsReady: 0,
			openRequests: 0,
			writeLocked: false,
			doneAt: null,
			purged: false
		});
		const list = await m.listMoves();
		// Einkauf hat Ordner, aber niemanden, der verantwortlich ist
		expect(list.find((a) => a.id === ids.eink)!.status).toMatchObject({
			current: 'owners',
			word: 'Verantwortliche fehlen',
			who: 'it'
		});
		expect(list.find((a) => a.id === ids.fin)!.status).toMatchObject({
			current: 'agree',
			word: 'in Abstimmung',
			who: 'area'
		});
		// Eine offene Rückfrage: Jetzt ist die IT dran
		const [req] = await getDb()
			.insert(requests)
			.values({ areaId: ids.fin, kind: 'help', text: 'Wie geht das?', createdBy: ids.ina })
			.returning();
		const one = await m.statusOfArea(ids.fin);
		expect(one).toMatchObject({ current: 'agree', who: 'it', link: 'requests' });
		await getDb()
			.delete(requests)
			.where((await import('drizzle-orm')).eq(requests.id, req.id));
		expect((await m.statusOfArea(ids.fin))!.who).toBe('area');
		expect(await m.statusOfArea('00000000-0000-4000-8000-000000000000')).toBeNull();
	});

	it('Frist setzen, verlängern, entfernen; Tag des Umzugs', async () => {
		const m = await import('./move.ts');
		const { parseDueForm } = await import('../move.ts');
		const form = (v: Record<string, string>) => ({ get: (k: string) => v[k] });
		const none = '00000000-0000-4000-8000-000000000000';
		expect(await m.moveOfArea(none)).toBeNull();
		expect(await m.setDue(none, { dueDate: null, dueFirst: null, dueNote: null })).toBeNull();
		expect(await m.setCutoverDate(none, null)).toBeNull();

		let current = (await m.moveOfArea(ids.fin))!;
		const first = parseDueForm(form({ due: '2027-03-01' }), current);
		await m.setDue(ids.fin, first.next!);
		current = (await m.moveOfArea(ids.fin))!;
		expect(current).toMatchObject({
			name: 'Finanzen',
			dueDate: parseDay('2027-03-01'),
			dueFirst: parseDay('2027-03-01'),
			dueNote: null,
			released: false
		});

		const longer = parseDueForm(form({ due: '2027-03-15', note: 'Urlaub' }), current);
		const result = await m.setDue(ids.fin, longer.next!);
		expect(result!.before.dueDate).toEqual(parseDay('2027-03-01'));
		current = (await m.moveOfArea(ids.fin))!;
		expect(current).toMatchObject({
			dueDate: parseDay('2027-03-15'),
			dueFirst: parseDay('2027-03-01'),
			dueNote: 'Urlaub'
		});

		expect(await m.setCutoverDate(ids.fin, parseDay('2027-04-01'))).toEqual({
			before: null,
			after: parseDay('2027-04-01')
		});
		expect((await m.moveOfArea(ids.fin))!.cutoverDate).toEqual(parseDay('2027-04-01'));

		await m.setDue(ids.fin, parseDueForm(form({ due: '' }), current).next!);
		expect(await m.moveOfArea(ids.fin)).toMatchObject({
			dueDate: null,
			dueFirst: null,
			dueNote: null
		});
	});

	it('Stand setzen; ab der Ruhephase bleibt die Freigabe bestehen', async () => {
		const { getDb } = await import('./db/index.ts');
		const { areaRoles } = await import('./db/schema.ts');
		const m = await import('./move.ts');
		const { withdrawRelease } = await import('./area-release.ts');
		expect(await m.setAreaPhase('00000000-0000-4000-8000-000000000000', 'quiet')).toBeNull();
		expect(await m.setAreaPhase(ids.fin, 'quiet')).toEqual({
			before: 'preparation',
			after: 'quiet'
		});
		// Der andere Bereich ist davon nicht betroffen
		expect((await m.moveOfArea(ids.eink))!.phase).toBe('preparation');

		await getDb().update(areaRoles).set({ releasedAt: new Date() });
		expect(await withdrawRelease(ids.fin, ids.ina)).toBe('too-late');
		await m.setAreaPhase(ids.fin, 'preparation');
		expect(await withdrawRelease(ids.fin, ids.ina)).toBe('ok');
	});

	it('ein Team oder Archiv gehört genau einem Bereich', async () => {
		const { parseMappingForm, sharedTeams, teamOwner } = await import('./mappings.ts');
		const { getDb } = await import('./db/index.ts');
		const { mappings } = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		// Aus der Zeit vor der Regel: Finanzen und Einkauf teilen sich „Team“
		expect(await sharedTeams()).toEqual([
			{ kind: 'team', name: 'Team', areas: ['Einkauf', 'Finanzen'] }
		]);
		const db = getDb();
		await db.update(mappings).set({ teamName: 'Einkauf' }).where(eq(mappings.areaId, ids.eink));
		expect(await sharedTeams()).toEqual([]);

		const t = (
			teamName: string,
			areaId: string | null,
			targetKind: 'team' | 'archive' | 'nas' = 'team'
		) => ({
			targetKind,
			teamName,
			areaId
		});
		expect(await teamOwner(t(' TEAM ', ids.eink))).toBe('Finanzen');
		expect(await teamOwner(t('Team', ids.fin))).toBeNull();
		expect(await teamOwner(t('Neu', ids.eink))).toBeNull();
		// Ein Archiv gleichen Namens ist ein anderes Ziel; ohne Bereich oder für die neue Ablage gilt die Regel nicht
		expect(await teamOwner(t('Team', ids.eink, 'archive'))).toBeNull();
		expect(await teamOwner(t('Team', null))).toBeNull();
		expect(await teamOwner(t('Team', ids.eink, 'nas'))).toBeNull();

		const form = (v: Record<string, string>) => {
			const f = new FormData();
			for (const [k, x] of Object.entries(v)) f.set(k, x);
			return f;
		};
		const taken = await parseMappingForm(
			form({ targetKind: 'team', teamName: 'Team', channelType: 'standard', areaId: ids.eink })
		);
		expect(taken.errors.teamName).toContain('gehört schon zum Bereich „Finanzen“');
		const own = await parseMappingForm(
			form({ targetKind: 'team', teamName: 'Team', channelType: 'standard', areaId: ids.fin })
		);
		expect(own.errors).toEqual({});

		// Die Zeile selbst zählt nicht mit, wenn sie den Bereich wechselt
		const [row] = await db.select().from(mappings).where(eq(mappings.areaId, ids.eink));
		expect(await teamOwner(t('Einkauf', ids.fin), row.id)).toBeNull();
		expect(await teamOwner(t('Einkauf', ids.fin))).toBe('Einkauf');
	});

	it('Fakten für den Wechsel des Stands', async () => {
		const { getDb } = await import('./db/index.ts');
		const { areas, mappings, writeLocks } = await import('./db/schema.ts');
		const { and, eq, ne } = await import('drizzle-orm');
		const { phaseCheck } = await import('../move.ts');
		const m = await import('./move.ts');
		const db = getDb();
		expect(await m.phaseFacts('00000000-0000-4000-8000-000000000000')).toBeNull();
		await db
			.update(areas)
			.set({ phase: 'preparation', releaseStatus: 'open' })
			.where(eq(areas.id, ids.fin));
		await db.delete(writeLocks);
		await db.update(mappings).set({ status: 'draft' }).where(eq(mappings.areaId, ids.fin));
		// Ein Ordner zieht nach Teams, einer in die neue Ablage: ein Ziel, noch nicht angelegt
		const before = (await m.phaseFacts(ids.fin))!;
		expect(before).toEqual({
			phase: 'preparation',
			facts: { released: false, targets: 1, targetsReady: 0, writeLocked: false, purged: false }
		});
		expect(phaseCheck(before.phase, 'quiet', before.facts).skippable).toHaveLength(2);

		await db.update(areas).set({ releaseStatus: 'released' }).where(eq(areas.id, ids.fin));
		await db
			.update(mappings)
			.set({ status: 'provisioned' })
			.where(and(eq(mappings.areaId, ids.fin), ne(mappings.targetKind, 'nas')));
		await db
			.insert(writeLocks)
			.values({ areaId: ids.fin, lockedAt: new Date(), checkedAt: new Date() });
		const after = (await m.phaseFacts(ids.fin))!;
		expect(after.facts).toEqual({
			released: true,
			targets: 1,
			targetsReady: 1,
			writeLocked: true,
			purged: false
		});
		expect(phaseCheck('preparation', 'quiet', after.facts)).toEqual({ hard: [], skippable: [] });
		// Der andere Bereich ist davon nicht betroffen
		expect((await m.phaseFacts(ids.eink))!.facts.writeLocked).toBe(false);
	});
});
