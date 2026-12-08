/** Schreibschutz der alten Ordner: Plan, Skript und Schritte gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Schreibschutz – Schritt für Schritt', () => {
	const ids: Record<string, string> = {};
	const none = '00000000-0000-4000-8000-000000000000';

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
		ids.src = src.id;
		const [ina] = await db
			.insert(s.accounts)
			.values({
				entraId: '00000000-0000-4000-8000-00000000e001',
				displayName: 'Ina Beispiel',
				userPrincipalName: 'ina.beispiel@example.com'
			})
			.returning();
		ids.ina = ina.id;
		ids.fin = (await createArea('Finanzen', false)).id;
		ids.leer = (await createArea('Leer', false)).id;
		const target = (channelName = '') => ({
			areaId: ids.fin,
			targetKind: 'team' as const,
			teamName: 'Finanzen',
			channelName,
			channelType: 'standard' as const,
			targetFolder: ''
		});
		await createMapping(src.id, 'Finanzen', null, target());
		// liegt unter „Finanzen“ und erbt den Eintrag
		await createMapping(src.id, 'Finanzen/Alt', null, target('Alt'));
		await createMapping(src.id, "Buchhaltung & 'Co'", null, target('Buchhaltung'));
	});

	afterAll(closeTestDb);

	it('nennt, was vorab fehlt', async () => {
		const m = await import('./write-lock.ts');
		expect(await m.lockPlan(none)).toBeNull();
		expect(await m.lockView(none)).toBeNull();
		const plan = (await m.lockPlan(ids.fin))!;
		expect(plan.problems).toEqual([
			'In den Einstellungen fehlt: Volume der NAS, wem das Schreiben verweigert wird.'
		]);
		expect((await m.lockView(ids.fin))!.step).toBe(1);
		expect(await m.isWriteLocked(ids.fin)).toBe(false);
		expect(await m.keepLockScript(ids.fin, ids.ina)).toMatchObject({ ok: false });
	});

	it('baut den Plan aus den obersten Ordnern des Bereichs', async () => {
		const { saveNasSettings } = await import('./share-move.ts');
		const saved = await saveNasSettings(
			{ volume: '/volume1', lockPrincipal: 'group:FIRMA-A\\Domain Users' },
			ids.ina
		);
		expect(saved.errors).toEqual({});
		const m = await import('./write-lock.ts');
		const plan = (await m.lockPlan(ids.fin))!;
		expect(plan.problems).toEqual([]);
		expect(plan.folders).toEqual(["/volume1/abt/Buchhaltung & 'Co'", '/volume1/abt/Finanzen']);
		expect(plan.entry).toBe('group:FIRMA-A\\Domain Users:deny:-w-pdD-A-W-Co:fd--');
		expect(plan.script).toContain("folder '/volume1/abt/Finanzen'");
		expect(plan.script).toContain(`folder '/volume1/abt/Buchhaltung & '\\''Co'\\'''`);
		expect(plan.script).not.toContain('Finanzen/Alt');
		expect((await m.lockPlan(ids.leer))!.problems).toEqual([
			'Dem Bereich ist noch kein Ordner zugeordnet.'
		]);
	});

	it('führt Schritt für Schritt und nimmt nur passende Ergebnisse an', async () => {
		const m = await import('./write-lock.ts');
		expect((await m.lockView(ids.fin))!.step).toBe(2);
		expect(
			await m.submitLockResult(ids.fin, 'probe', 'ERGEBNIS probe 00000000 2 0 0', ids.ina)
		).toEqual({
			ok: false,
			error: 'Es gibt noch kein festgehaltenes Skript.',
			problems: []
		});
		expect(await m.keepLockScript(ids.fin, ids.ina)).toEqual({ ok: true });
		const view = (await m.lockView(ids.fin))!;
		expect(view.step).toBe(3);
		expect(view.kept).toMatchObject({ count: 2, stale: false });
		const t = view.kept!.token;
		const row = (await m.lockRow(ids.fin))!;
		expect(view.kept!.hash).toBe(m.lockScriptHash(row.script!));

		// falscher Schritt, falsche Kennung, falsche Zahlen
		expect(
			(await m.submitLockResult(ids.fin, 'lock', `ERGEBNIS lock ${t} 2 0 0`, ids.ina)).ok
		).toBe(false);
		expect(
			await m.submitLockResult(ids.fin, 'probe', 'ERGEBNIS probe 00000000 2 0 0', ids.ina)
		).toMatchObject({ ok: false, problems: [expect.stringContaining('anderen Skript')] });
		expect(
			await m.submitLockResult(ids.fin, 'probe', `ERGEBNIS probe ${t} 1 1 0`, ids.ina)
		).toMatchObject({
			ok: false,
			problems: expect.arrayContaining(['1 Ordner gibt es auf der NAS nicht.'])
		});
		expect((await m.submitLockResult(ids.fin, 'probe', 'nichts', ids.ina)).ok).toBe(false);

		expect(
			await m.submitLockResult(ids.fin, 'probe', `Ausgabe\nERGEBNIS probe ${t} 2 0 0\n`, ids.ina)
		).toEqual({ ok: true });
		expect((await m.lockView(ids.fin))!.step).toBe(4);
		// Aufheben geht erst, wenn der Schutz gesetzt ist
		expect(
			(await m.submitLockResult(ids.fin, 'unlock', `ERGEBNIS unlock ${t} 2 0 0`, ids.ina)).ok
		).toBe(false);
		expect(await m.submitLockResult(ids.fin, 'lock', `ERGEBNIS lock ${t} 2 0 0`, ids.ina)).toEqual({
			ok: true
		});
		expect((await m.lockView(ids.fin))!.step).toBe(5);
		expect(await m.isWriteLocked(ids.fin)).toBe(false);
		expect(
			await m.submitLockResult(ids.fin, 'check', `ERGEBNIS check ${t} 2 0 0`, ids.ina)
		).toEqual({ ok: true });
		expect((await m.lockView(ids.fin))!.step).toBe(6);
		expect(await m.isWriteLocked(ids.fin)).toBe(true);
	});

	it('steht der Schutz, gilt das festgehaltene Skript, auch wenn sich die Ordner ändern', async () => {
		const m = await import('./write-lock.ts');
		const { createMapping } = await import('./mappings.ts');
		const t = (await m.lockView(ids.fin))!.kept!.token;
		await createMapping(ids.src, 'Neu', null, {
			areaId: ids.fin,
			targetKind: 'team',
			teamName: 'Finanzen',
			channelName: 'Neu',
			channelType: 'standard',
			targetFolder: ''
		});
		const view = (await m.lockView(ids.fin))!;
		expect(view.plan.token).not.toBe(t);
		expect(view.step).toBe(6);
		expect(view.kept).toMatchObject({ token: t, stale: false });
		expect(await m.keepLockScript(ids.fin, ids.ina)).toMatchObject({ ok: false });
		// eine erneute Prüfung ist jederzeit möglich
		expect(
			await m.submitLockResult(ids.fin, 'check', `ERGEBNIS check ${t} 2 0 0`, ids.ina)
		).toEqual({ ok: true });
	});

	it('Stationen zeigen den Schreibschutz; Aufheben setzt alles zurück', async () => {
		const m = await import('./write-lock.ts');
		const { areaWork } = await import('./move.ts');
		expect((await areaWork()).get(ids.fin)!.writeLocked).toBe(true);
		const t = (await m.lockView(ids.fin))!.kept!.token;
		expect(
			(await m.submitLockResult(ids.fin, 'unlock', `ERGEBNIS unlock ${t} 1 0 1`, ids.ina)).ok
		).toBe(false);
		expect(await m.isWriteLocked(ids.fin)).toBe(true);
		// Am Tag des Umzugs aufgehoben: Der Stand geht zurück, er sagt sonst etwas Falsches aus
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		await getDb().update(s.areas).set({ phase: 'cutover' }).where(eq(s.areas.id, ids.fin));
		expect(
			await m.submitLockResult(ids.fin, 'unlock', `ERGEBNIS unlock ${t} 2 0 0`, ids.ina)
		).toEqual({ ok: true, phaseBack: true });
		const [area] = await getDb()
			.select({ phase: s.areas.phase })
			.from(s.areas)
			.where(eq(s.areas.id, ids.fin));
		expect(area.phase).toBe('quiet');
		expect(await m.isWriteLocked(ids.fin)).toBe(false);
		expect((await areaWork()).get(ids.fin)!.writeLocked).toBe(false);
		const view = (await m.lockView(ids.fin))!;
		// zurück zu Schritt 2: Jetzt gilt der neue Plan mit drei Ordnern
		expect(view.step).toBe(2);
		expect(view.kept).toBeNull();
		expect(view.unlockedAt).not.toBeNull();
		expect(view.plan.folders).toHaveLength(3);
	});
});
