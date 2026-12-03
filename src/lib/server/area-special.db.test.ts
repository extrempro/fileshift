/** Bereichsansicht Schritt 4 gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Bereichsansicht: Sonderfälle', () => {
	const ids: Record<string, string> = {};

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const { accessDecisions, accounts, findings, folders, scans, sources } =
			await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { assignRole, createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const { eq } = await import('drizzle-orm');
		const db = getDb();
		const [s] = await db
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		for (const [i, key] of ['ina', 'max', 'lea', 'tom', 'cloud'].entries()) {
			const a = await upsertAccountFromLogin({
				entraId: `00000000-0000-4000-8000-0000000000e${i}`,
				displayName: `${key} Beispiel`,
				userPrincipalName: `${key}@example.com`
			});
			if (key !== 'cloud') {
				await db
					.update(accounts)
					.set({ onPremSid: `S-1-5-21-1-2-3-200${i}` })
					.where(eq(accounts.id, a.id));
			}
			ids[key] = a.id;
		}
		ids.area = (await createArea('Finanzen', false)).id;
		ids.other = (await createArea('Einkauf', false)).id;
		await assignRole(ids.area, ids.ina, 'owner');
		const target = (areaId: string, team: string) => ({
			targetKind: 'team' as const,
			teamName: team,
			channelName: '',
			channelType: 'standard' as const,
			targetFolder: '',
			areaId
		});
		ids.m1 = (await createMapping(s.id, 'Finanzen', null, target(ids.area, 'Finanzen'))).id;
		ids.m2 = (await createMapping(s.id, 'Altprojekte', null, target(ids.area, 'Altprojekte'))).id;
		await createMapping(s.id, 'Einkauf', null, target(ids.other, 'Einkauf'));
		const [scan] = await db.insert(scans).values({ status: 'done' }).returning();
		await db.insert(folders).values([
			{
				scanId: scan.id,
				sourceId: s.id,
				path: 'Finanzen',
				depth: 1,
				filesTotal: 50,
				inactiveShare3y: 20
			},
			{
				scanId: scan.id,
				sourceId: s.id,
				path: 'Altprojekte',
				depth: 1,
				filesTotal: 300,
				bytesTotal: 5000n,
				inactiveShare3y: 96
			}
		]);
		const f = (path: string, rule: string, details: object = {}) => ({
			scanId: scan.id,
			sourceId: s.id,
			path,
			rule,
			severity: 'warning',
			details
		});
		await db
			.insert(findings)
			.values([
				f('Finanzen/kasse.accdb', 'type_access'),
				f('Finanzen/alt.mdb', 'type_access'),
				f('Finanzen/video.mp4', 'very_large', { bytes: 3000 }),
				f('Finanzen/abbild.iso', 'very_large', { bytes: 7000 }),
				f('Finanzen/riesig.bak', 'too_large', { bytes: 9 }),
				f('Finanzen/a:b.txt', 'invalid_char'),
				f('Einkauf/post.pst', 'type_pst')
			]);
		// Schritt 3: max und lea Mitglied, tom kein Zugriff, cloud Mitglied
		const decided = (accountId: string, role: string, decision = 'accept') => ({
			areaId: ids.area,
			space: 'team:Finanzen',
			accountId,
			role,
			decision
		});
		await db
			.insert(accessDecisions)
			.values([
				decided(ids.max, 'member'),
				decided(ids.lea, 'member'),
				decided(ids.tom, 'member', 'reject'),
				decided(ids.cloud, 'member')
			]);
	});

	afterAll(closeTestDb);

	it('bildet Gruppen aus den Funden des Bereichs und dem Altbestand', async () => {
		const { areaSpecial } = await import('./area-special.ts');
		const v = await areaSpecial(ids.area);
		expect(v.groups.map((g) => [g.key, g.count, g.bytes, g.decision])).toEqual([
			['too_large', 1, '9', ''],
			['very_large', 2, '10000', ''],
			['type_access', 2, null, ''],
			[`old:${ids.m2}`, 300, '5000', '']
		]);
		expect(v.groups[2].examples).toEqual(['Finanzen/alt.mdb', 'Finanzen/kasse.accdb']);
		expect(v.groups[3]).toMatchObject({ folder: 'Altprojekte', rule: null });
		expect(v).toMatchObject({ keeps: false, people: [] });
		expect(v.progress).toEqual({ groups: 4, pendingGroups: 4, pendingRights: 0, done: false });
		expect((await areaSpecial(ids.other)).groups.map((g) => g.key)).toEqual(['type_pst']);
	});

	it('speichert nur zulässige Entscheidungen', async () => {
		const { saveSpecialDecision, specialGroups } = await import('./area-special.ts');
		const save = (key: string, decision: string, note = '') =>
			saveSpecialDecision(ids.area, key, decision, note, ids.ina).then((r) => r.result);
		expect(await save('type_pst', 'move')).toBe('unknown'); // Gruppe eines anderen Bereichs
		expect(await save('too_large', 'move')).toBe('invalid'); // über 250 GB kann nicht umziehen
		expect(await save('very_large', 'quatsch')).toBe('invalid');
		expect(await save(`old:${ids.m2}`, 'move_rework')).toBe('invalid');
		// „Kommt woanders hin“ gibt es nicht mehr
		expect(await save('very_large', 'other_target', 'Bitte auf den Videoserver')).toBe('invalid');
		expect(await save('very_large', 'keep_nas', '  Bitte bald  ')).toBe('ok');
		expect((await specialGroups(ids.area)).find((x) => x.key === 'very_large')).toMatchObject({
			decision: 'keep_nas',
			note: 'Bitte bald'
		});
		expect(await save('very_large', 'move')).toBe('ok');
		const g = (await specialGroups(ids.area)).find((x) => x.key === 'very_large')!;
		expect(g).toMatchObject({ decision: 'move', note: '' });
	});

	it('Vorschläge übernehmen; Rechte erst, wenn etwas auf dem Speicher bleibt', async () => {
		const { acceptSpecialSuggestions, areaSpecial, saveShareRights } =
			await import('./area-special.ts');
		const done = await acceptSpecialSuggestions(ids.area, ids.ina);
		expect(done).toEqual([
			{ key: 'too_large', decision: 'keep_nas' },
			{ key: 'type_access', decision: 'keep_nas' },
			{ key: `old:${ids.m2}`, decision: 'move' }
		]);
		let v = await areaSpecial(ids.area);
		expect(v.keeps).toBe(true);
		// Verantwortliche fest, abgelehnte Person fehlt, Cloud-Konto ohne Möglichkeit
		expect(
			v.people.map((p) => [p.displayName.split(' ')[0], p.fixed, p.possible, p.suggested, p.right])
		).toEqual([
			['cloud', false, false, 'change', ''],
			['ina', true, true, 'change', 'change'],
			['lea', false, true, 'change', ''],
			['max', false, true, 'change', '']
		]);
		expect(v.progress).toMatchObject({ pendingGroups: 0, pendingRights: 2, done: false });

		const changes = await saveShareRights(
			ids.area,
			new Map([
				[ids.lea, 'read'],
				[ids.max, 'none'],
				[ids.ina, 'none'], // fest: bleibt
				[ids.cloud, 'change'], // nicht möglich
				[ids.tom, 'change'], // steht nicht zur Wahl
				[ids.lea + 'x', 'change']
			])
		);
		expect(changes).toEqual([
			{ accountId: ids.lea, from: '', to: 'read' },
			{ accountId: ids.max, from: '', to: 'none' }
		]);
		v = await areaSpecial(ids.area);
		expect(v.people.find((p) => p.accountId === ids.ina)!.right).toBe('change');
		expect(v.progress.done).toBe(true);
		expect(await saveShareRights(ids.area, new Map([[ids.max, 'quatsch']]))).toEqual([]);
		expect(await saveShareRights(ids.area, new Map([[ids.max, '']]))).toEqual([
			{ accountId: ids.max, from: 'none', to: '' }
		]);
	});
});
