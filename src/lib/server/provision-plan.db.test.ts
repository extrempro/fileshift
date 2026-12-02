/** Plan für die Teams-Anlage gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Plan für die Teams-Anlage', () => {
	const ids: Record<string, string> = {};

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const { accessDecisions, areaRoles, areas, sources } = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { assignRole, createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const { createWave, assignAreaToWave } = await import('./waves.ts');
		const { eq } = await import('drizzle-orm');
		const db = getDb();
		const [s] = await db
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		for (const [i, key] of ['ina', 'max'].entries()) {
			const a = await upsertAccountFromLogin({
				entraId: `00000000-0000-4000-8000-000000000b0${i}`,
				displayName: `${key} Beispiel`,
				userPrincipalName: `${key}@example.com`
			});
			ids[key] = a.id;
		}
		ids.fin = (await createArea('Finanzen', false)).id;
		ids.eink = (await createArea('Einkauf', false)).id;
		await assignRole(ids.fin, ids.ina, 'owner');
		const target = (areaId: string, teamName: string, extra: object = {}) => ({
			targetKind: 'team' as const,
			teamName,
			channelName: '',
			channelType: 'standard' as const,
			targetFolder: '',
			areaId,
			...extra
		});
		await createMapping(s.id, 'Finanzen', null, target(ids.fin, 'ABT-Finanzen'));
		await createMapping(s.id, 'Einkauf', null, target(ids.eink, 'Einkauf'));
		await createMapping(s.id, 'Lager', null, target(ids.eink, 'x', { targetKind: 'nas' }));
		await db.insert(accessDecisions).values({
			areaId: ids.fin,
			space: 'team:ABT-Finanzen',
			accountId: ids.max,
			role: 'member',
			decision: 'accept'
		});
		// Finanzen ist freigegeben
		await db.update(areaRoles).set({ releasedAt: new Date() }).where(eq(areaRoles.areaId, ids.fin));
		await db.update(areas).set({ releaseStatus: 'released' }).where(eq(areas.id, ids.fin));
		ids.wave = (await createWave({ name: 'Welle 1', cutoverDate: null, dueDate: null })).id;
		await assignAreaToWave(ids.fin, ids.wave);
	});

	afterAll(closeTestDb);

	it('Namensmuster speichern und laden', async () => {
		const p = await import('./provision-plan.ts');
		expect(await p.loadPattern()).toBe('{name}');
		expect(await p.savePattern(' ABT-{name} ', ids.ina)).toEqual({
			before: '{name}',
			after: 'ABT-{name}'
		});
		expect(await p.loadPattern()).toBe('ABT-{name}');
	});

	it('Plan ohne Prüfung, nach Welle gefiltert', async () => {
		const { loadPlan } = await import('./provision-plan.ts');
		const all = await loadPlan({ waveId: null, check: false });
		expect(all).toMatchObject({ pattern: 'ABT-{name}', checked: false, checkError: null });
		expect(all.teams.map((t) => [t.name, t.action, t.owners, t.later])).toEqual([
			['ABT-Finanzen', 'check', ['ina Beispiel'], 1],
			['Einkauf', 'blocked', [], 0]
		]);
		expect(all.teams[1].problems).toHaveLength(3);
		const wave = await loadPlan({ waveId: ids.wave, check: false });
		expect(wave.teams.map((t) => t.name)).toEqual(['ABT-Finanzen']);
	});

	it('Prüfung gegen Microsoft 365; ein Fehler lässt den Plan ungeprüft', async () => {
		const { loadPlan } = await import('./provision-plan.ts');
		const asked: string[] = [];
		const get = async (url: string) => {
			asked.push(decodeURIComponent(url));
			return { value: [] };
		};
		const checked = await loadPlan({ waveId: ids.wave, check: true, get });
		expect(asked).toHaveLength(1);
		expect(asked[0]).toContain("displayName eq 'ABT-Finanzen'");
		expect(checked).toMatchObject({ checked: true });
		expect(checked.teams[0]).toMatchObject({ action: 'create', existing: 0 });

		const failing = await loadPlan({
			waveId: ids.wave,
			check: true,
			get: async () => {
				throw new Error('Graph antwortet mit 403');
			}
		});
		expect(failing).toMatchObject({ checked: false, checkError: 'Graph antwortet mit 403' });
		expect(failing.teams[0].action).toBe('check');
	});
});
