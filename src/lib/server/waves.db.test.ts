/** Wellen gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseDay } from '../waves.ts';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Wellen', () => {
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

	it('anlegen, Bereiche zuordnen, Speicherbedarf', async () => {
		const w = await import('./waves.ts');
		const wave = await w.createWave({
			name: 'Welle 1',
			cutoverDate: parseDay('2027-03-15'),
			dueDate: parseDay('2027-03-01')
		});
		ids.wave = wave.id;
		let list = await w.listWaves();
		expect(list.waves[0]).toMatchObject({
			name: 'Welle 1',
			phase: 'planning',
			areas: [],
			forecastBytes: '0'
		});
		expect(list.unassigned.map((a) => a.name)).toEqual(['Einkauf', 'Finanzen']);

		expect(await w.assignAreaToWave(ids.fin, '00000000-0000-4000-8000-000000000000')).toBeNull();
		expect(await w.assignAreaToWave(ids.fin, ids.wave)).toEqual({ before: null, after: ids.wave });
		list = await w.listWaves();
		// 1000 − 400 (bleibt auf der NAS) = 600, plus 10 % für Versionen
		expect(list.waves[0]).toMatchObject({ forecastBytes: '660', released: 0 });
		expect(list.waves[0].areas.map((a) => a.name)).toEqual(['Finanzen']);
		// Größte Ordner: nur was umzieht; ohne Kontingent ist der Speicher unbewertet
		expect(list.waves[0].largest).toEqual([
			{ areaName: 'Finanzen', path: 'Finanzen', bytes: 1000, old: false }
		]);
		expect(list.waves[0].storage).toEqual({ light: 'unknown', missingBytes: 0 });
		expect(list.unassigned.map((a) => a.name)).toEqual(['Einkauf']);
		expect(await w.areasWithoutWave()).toMatchObject([{ name: 'Einkauf' }]);
		expect(await w.waveOfArea(ids.fin)).toMatchObject({ name: 'Welle 1', phase: 'planning' });
		expect(await w.waveOfArea(ids.eink)).toBeNull();
	});

	it('ändern, Phase setzen; ab der Ruhephase bleibt die Freigabe bestehen', async () => {
		const { getDb } = await import('./db/index.ts');
		const { areaRoles } = await import('./db/schema.ts');
		const w = await import('./waves.ts');
		const { withdrawRelease } = await import('./area-release.ts');
		const changed = await w.updateWave(ids.wave, {
			name: 'Welle A',
			cutoverDate: null,
			dueDate: null
		});
		expect(changed!.before.name).toBe('Welle 1');
		expect(changed!.after).toMatchObject({ name: 'Welle A', cutoverDate: null });
		expect(await w.setWavePhase(ids.wave, 'quiet')).toEqual({ before: 'planning', after: 'quiet' });

		await getDb().update(areaRoles).set({ releasedAt: new Date() });
		expect(await withdrawRelease(ids.fin, ids.ina)).toBe('too-late');
		await w.setWavePhase(ids.wave, 'preparation');
		expect(await withdrawRelease(ids.fin, ids.ina)).toBe('ok');
	});

	it('löschen: Bereiche bleiben und stehen ohne Welle da', async () => {
		const w = await import('./waves.ts');
		expect(await w.deleteWave(ids.wave)).toMatchObject({ name: 'Welle A' });
		expect(await w.deleteWave(ids.wave)).toBeNull();
		const list = await w.listWaves();
		expect(list.waves).toEqual([]);
		expect(list.unassigned).toHaveLength(2);
	});
});
