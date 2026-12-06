/** Löschen der alten Ordner: Frist, Plan, Skript und Schritte gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Alte Ordner löschen – Schritt für Schritt', () => {
	const ids: Record<string, string> = {};
	const none = '00000000-0000-4000-8000-000000000000';
	const months = (n: number) => new Date(Date.now() + n * 31 * 24 * 60 * 60 * 1000);

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const { saveNasSettings } = await import('./share-move.ts');
		const db = getDb();
		const [src] = await db
			.insert(s.sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		const [ina] = await db
			.insert(s.accounts)
			.values({
				entraId: '00000000-0000-4000-8000-00000000e101',
				displayName: 'Ina Beispiel',
				userPrincipalName: 'ina.beispiel@example.com'
			})
			.returning();
		ids.ina = ina.id;
		ids.fin = (await createArea('Finanzen', false)).id;
		ids.eink = (await createArea('Einkauf', false)).id;
		const target = (areaId: string, teamName: string) => ({
			areaId,
			targetKind: 'team' as const,
			teamName,
			channelName: '',
			channelType: 'standard' as const,
			targetFolder: ''
		});
		await createMapping(src.id, 'Finanzen', null, target(ids.fin, 'Finanzen'));
		// Ein Unterordner gehört einem anderen Bereich: Er verschwindet mit „Finanzen“
		await createMapping(src.id, 'Finanzen/Einkauf', null, target(ids.eink, 'Einkauf'));
		await saveNasSettings(
			{ volume: '/volume1', lockPrincipal: 'group:FIRMA-A\\Domain Users' },
			ids.ina
		);
	});

	afterAll(closeTestDb);

	it('merkt sich, seit wann der Bereich abgeschlossen ist', async () => {
		const { getDb } = await import('./db/index.ts');
		const { areas } = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		const { setAreaPhase } = await import('./move.ts');
		const doneAt = async () =>
			(await getDb().select({ d: areas.doneAt }).from(areas).where(eq(areas.id, ids.fin)))[0].d;
		await setAreaPhase(ids.fin, 'done');
		const first = await doneAt();
		expect(first).toBeInstanceOf(Date);
		// Nochmal „abgeschlossen“ ändert das Datum nicht
		await setAreaPhase(ids.fin, 'done');
		expect(await doneAt()).toEqual(first);
		// Zurück hält die Frist an
		await setAreaPhase(ids.fin, 'cutover');
		expect(await doneAt()).toBeNull();
	});

	it('nennt, was vorab fehlt', async () => {
		const m = await import('./purge.ts');
		expect(await m.purgePlan(none)).toBeNull();
		const plan = (await m.purgePlan(ids.fin))!;
		expect(plan.problems).toEqual([
			'Der Stand des Bereichs ist noch nicht „abgeschlossen“.',
			'Der Schreibschutz von fileshift steht für diesen Bereich nicht. Das Skript löscht nur Ordner, an denen er steht.',
			'Unter „Finanzen“ liegt „Finanzen/Einkauf“ des Bereichs „Einkauf“. Dieser Bereich ist noch nicht abgeschlossen.'
		]);
		expect((await m.purgeView(ids.fin))!.step).toBe(1);
		expect(await m.keepPurgeScript(ids.fin, ids.ina)).toMatchObject({ ok: false });
	});

	it('löscht erst nach sechs Monaten und nur, was der Schreibschutz gesperrt hat', async () => {
		const { getDb } = await import('./db/index.ts');
		const { areas } = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		const wl = await import('./write-lock.ts');
		const m = await import('./purge.ts');
		// Schreibschutz setzen und prüfen: „Finanzen/Einkauf“ würde mitgesperrt, also nur mit Grund
		const warned = (await wl.lockPlan(ids.fin))!.warnings;
		expect(warned).toEqual([
			'Unter „Finanzen“ liegt „Finanzen/Einkauf“ des Bereichs „Einkauf“. Er würde mitgesperrt, obwohl er noch nicht umzieht.'
		]);
		expect(await wl.keepLockScript(ids.fin, ids.ina)).toEqual({
			ok: false,
			error: 'Ordner anderer Bereiche würden mitgesperrt.',
			problems: warned
		});
		expect(
			await wl.keepLockScript(ids.fin, ids.ina, { reason: 'Einkauf zieht am selben Tag um' })
		).toEqual({ ok: true });
		const t = (await wl.lockView(ids.fin))!.kept!.token;
		for (const mode of ['probe', 'lock', 'check'] as const)
			expect(
				await wl.submitLockResult(ids.fin, mode, `ERGEBNIS ${mode} ${t} 1 0 0`, ids.ina)
			).toEqual({ ok: true });
		// Abgeschlossen vor zwei Monaten: Die Frist läuft noch
		await getDb()
			.update(areas)
			.set({ phase: 'done', doneAt: months(-2) })
			.where(eq(areas.id, ids.fin));
		await getDb()
			.update(areas)
			.set({ phase: 'done', doneAt: months(-7) })
			.where(eq(areas.id, ids.eink));
		let plan = (await m.purgePlan(ids.fin))!;
		expect(plan.problems).toHaveLength(1);
		expect(plan.problems[0]).toMatch(
			/^Die alten Ordner bleiben bis \S+ \d\d\.\d\d\.\d{4} schreibgeschützt stehen\.$/
		);
		// Nach Ablauf ist der Weg frei
		await getDb()
			.update(areas)
			.set({ doneAt: months(-7) })
			.where(eq(areas.id, ids.fin));
		plan = (await m.purgePlan(ids.fin))!;
		expect(plan.problems).toEqual([]);
		expect(plan.folders).toEqual(['/volume1/abt/Finanzen']);
		expect(plan.script).toContain(`ENTRY='group:FIRMA-A\\Domain Users:deny:-w-pdD-A-W-Co:fd--'`);

		// Aufheben geht nach „abgeschlossen“ nicht mehr
		expect(
			await wl.submitLockResult(ids.fin, 'unlock', `ERGEBNIS unlock ${t} 1 0 0`, ids.ina)
		).toMatchObject({ ok: false });

		expect((await m.purgeView(ids.fin))!.step).toBe(2);
		expect(await m.keepPurgeScript(ids.fin, ids.ina)).toEqual({ ok: true });
		const view = (await m.purgeView(ids.fin))!;
		expect(view.step).toBe(3);
		const p = view.kept!.token;
		expect(p).not.toBe(t);
		expect(view.kept).toMatchObject({ count: 1, stale: false });
		// falscher Schritt, übersprungener Ordner
		expect(
			(await m.submitPurgeResult(ids.fin, 'delete', `ERGEBNIS delete ${p} 1 0 0`, ids.ina)).ok
		).toBe(false);
		expect(
			await m.submitPurgeResult(ids.fin, 'probe', `ERGEBNIS probe ${p} 0 1 0`, ids.ina)
		).toMatchObject({
			ok: false,
			problems: expect.arrayContaining([expect.stringContaining('ohne den Schreibschutz')])
		});
		expect(
			await m.submitPurgeResult(ids.fin, 'probe', `ERGEBNIS probe ${p} 1 0 0`, ids.ina)
		).toEqual({ ok: true });
		expect(await m.isPurged(ids.fin)).toBe(false);
		expect(
			await m.submitPurgeResult(ids.fin, 'delete', `ERGEBNIS delete ${p} 1 0 0`, ids.ina)
		).toEqual({ ok: true });
		expect(await m.isPurged(ids.fin)).toBe(true);
		expect(
			await m.submitPurgeResult(ids.fin, 'check', `ERGEBNIS check ${p} 1 0 0`, ids.ina)
		).toEqual({ ok: true });
		expect((await m.purgeView(ids.fin))!.step).toBe(6);
		// Danach bleibt das Skript, wie es ist
		expect(await m.keepPurgeScript(ids.fin, ids.ina)).toMatchObject({ ok: false });
	});

	it('sperrt den Weg zurück, wenn gelöscht ist', async () => {
		const { phaseFacts } = await import('./move.ts');
		const { phaseCheck } = await import('../move.ts');
		const facts = (await phaseFacts(ids.fin))!;
		expect(facts.facts.purged).toBe(true);
		expect(phaseCheck('done', 'cutover', facts.facts).hard).toEqual([
			'Die alten Ordner sind schon gelöscht. Zurück geht es nur, solange sie noch da sind.'
		]);
		expect((await phaseFacts(ids.eink))!.facts.purged).toBe(false);
	});

	it('warnt nicht, wenn der Bereich darunter selbst gesperrt oder umgezogen ist', async () => {
		const { getDb } = await import('./db/index.ts');
		const { areas } = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		const wl = await import('./write-lock.ts');
		await getDb()
			.update(areas)
			.set({ phase: 'cutover', doneAt: null })
			.where(eq(areas.id, ids.eink));
		expect((await wl.lockPlan(ids.fin))!.warnings).toEqual([]);
		await getDb().update(areas).set({ phase: 'quiet' }).where(eq(areas.id, ids.eink));
		expect((await wl.lockPlan(ids.fin))!.warnings).toHaveLength(1);
		// Der untere Bereich selbst sieht keinen Bereich unter sich
		expect((await wl.lockPlan(ids.eink))!.warnings).toEqual([]);
	});
});
