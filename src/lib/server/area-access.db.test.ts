/** Bereichsansicht Schritt 3 gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

const D = 'S-1-5-21-1-2-3';
const acl = (...entries: [string, string][]) => ({
	explicit: true,
	protected: false,
	entries: entries.map(([sid, right]) => ({ sid, right, type: 'allow', inherited: false }))
});

describe.skipIf(!testDbUrl)('Bereichsansicht: Zugriff bestätigen', () => {
	const ids: Record<string, string> = {};
	const TEAM = 'team:Finanzen';
	const CHANNEL = 'channel:Finanzen/Löhne';

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const { accounts, folders, principals, scans, sources } = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { assignRole, createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const { eq } = await import('drizzle-orm');
		const db = getDb();
		const [s] = await db
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		for (const [i, [key, department]] of [
			['ina', 'Finanzen'],
			['max', 'Finanzen'],
			['lea', 'Finanzen'],
			['tom', 'Einkauf'],
			['eva', 'Finanzen'],
			['neu', 'Personal']
		].entries()) {
			const a = await upsertAccountFromLogin({
				entraId: `00000000-0000-4000-8000-0000000000d${i}`,
				displayName: `${key} Beispiel`,
				userPrincipalName: `${key}@example.com`
			});
			await db
				.update(accounts)
				.set({ department, enabled: key !== 'eva' })
				.where(eq(accounts.id, a.id));
			ids[key] = a.id;
		}
		await db.insert(principals).values([
			{
				sid: `${D}-1001`,
				kind: 'group',
				name: 'Finanzen',
				// ein ungültiger Eintrag darf nichts kaputt machen
				members: [ids.ina, ids.max, ids.lea, ids.tom, ids.eva, 'kaputt'],
				unmatchedMembers: 1
			},
			{ sid: `${D}-1002`, kind: 'group', name: 'Löhne', members: [ids.ina, ids.max] },
			{ sid: `${D}-2001`, kind: 'user', name: 'lea', accountId: ids.lea }
		]);
		const [scan] = await db.insert(scans).values({ status: 'done' }).returning();
		const f = (path: string, a: object | null) => ({
			scanId: scan.id,
			sourceId: s.id,
			path,
			depth: path.split('/').length,
			acl: a
		});
		await db
			.insert(folders)
			.values([
				f('Finanzen', acl([`${D}-1001`, 'change'], [`${D}-2001`, 'read'])),
				f('Finanzen/Löhne', acl([`${D}-1002`, 'change'])),
				f('Finanzen/Berichte', null),
				f('Finanzen/Berichte/Intern', acl([`${D}-1002`, 'read'])),
				f('Finanzen/Löhne/Geheim', acl([`${D}-2001`, 'full'])),
				f('Einkauf', acl(['S-1-1-0', 'change']))
			]);
		ids.area = (await createArea('Finanzen', false)).id;
		ids.other = (await createArea('Einkauf', false)).id;
		await assignRole(ids.area, ids.ina, 'owner');
		const target = (extra: object = {}) => ({
			targetKind: 'team' as const,
			teamName: 'Finanzen',
			channelName: '',
			channelType: 'standard' as const,
			targetFolder: '',
			areaId: ids.area,
			...extra
		});
		await createMapping(s.id, 'Finanzen', null, target());
		// ohne eigene Rechte: erbt von „Finanzen“
		await createMapping(s.id, 'Finanzen/Berichte', null, target({ channelName: 'Berichte' }));
		await createMapping(
			s.id,
			'Finanzen/Löhne',
			null,
			target({ channelName: 'Löhne', channelType: 'private' })
		);
		await createMapping(s.id, 'Einkauf', null, target({ teamName: 'Einkauf', areaId: ids.other }));
	});

	afterAll(closeTestDb);

	it('bildet Räume mit Personen, Herkunft und Vorschlag', async () => {
		const { accessProgress, areaAccess } = await import('./area-access.ts');
		const spaces = await areaAccess(ids.area);
		expect(spaces.map((s) => [s.key, s.kind, s.folders])).toEqual([
			[TEAM, 'team', ['Finanzen', 'Finanzen/Berichte']],
			[CHANNEL, 'private', ['Finanzen/Löhne']]
		]);
		const team = spaces[0];
		expect(team.title).toBe('Team „Finanzen“');
		expect(team.people.map((p) => [p.displayName.split(' ')[0], p.suggested, p.choice])).toEqual([
			['eva', 'none', ''],
			['ina', 'owner', ''],
			['lea', 'member', ''],
			['max', 'member', ''],
			['tom', 'member', '']
		]);
		const lea = team.people.find((p) => p.accountId === ids.lea)!;
		expect(lea.origins).toEqual(['über „Finanzen“ (Ändern)', 'direkt eingetragen (Lesen)']);
		expect(team.people.find((p) => p.accountId === ids.tom)!.otherDepartment).toBe(true);
		expect(lea.otherDepartment).toBe(false);
		expect(team).toMatchObject({
			withoutAccount: 1,
			everyone: false,
			pending: 5,
			owners: 0,
			rightsUnknown: false
		});
		// eigene Rechte unterhalb, nicht in einer tieferen Zeile
		expect(team.deviating).toEqual({ paths: ['Finanzen/Berichte/Intern'], count: 1 });
		expect(spaces[1].people.map((p) => p.accountId).sort()).toEqual([ids.ina, ids.max].sort());
		expect(spaces[1].deviating.paths).toEqual(['Finanzen/Löhne/Geheim']);
		expect(accessProgress(spaces)).toEqual({
			pending: 7,
			decided: 0,
			people: 7,
			withoutOwner: 2,
			done: false
		});

		const other = await areaAccess(ids.other);
		expect(other[0]).toMatchObject({ key: 'team:Einkauf', everyone: true, people: [] });
	});

	it('speichert nur gültige Entscheidungen des eigenen Raums', async () => {
		const { areaAccess, saveAccess } = await import('./area-access.ts');
		expect(await saveAccess(ids.area, 'team:Einkauf', new Map(), ids.ina)).toBeNull();
		const changes = await saveAccess(
			ids.area,
			TEAM,
			new Map([
				[ids.ina, 'owner'],
				[ids.lea, 'member'],
				[ids.tom, 'none'],
				[ids.max, 'reader'], // gibt es nicht mehr
				[ids.neu, 'owner'] // steht in diesem Raum nicht zur Wahl
			]),
			ids.ina
		);
		expect(changes).toEqual([
			{ accountId: ids.ina, from: '', to: 'owner' },
			{ accountId: ids.lea, from: '', to: 'member' },
			{ accountId: ids.tom, from: '', to: 'none' }
		]);
		const team = (await areaAccess(ids.area))[0];
		expect(team.people.map((p) => p.choice)).toEqual(['', 'owner', 'member', '', 'none']);
		expect(team).toMatchObject({ pending: 2, owners: 1 });
		// zurück auf offen; unverändert zählt nicht als Änderung
		expect(
			await saveAccess(
				ids.area,
				TEAM,
				new Map([
					[ids.lea, ''],
					[ids.ina, 'owner']
				]),
				ids.ina
			)
		).toEqual([{ accountId: ids.lea, from: 'member', to: '' }]);
	});

	it('Vorschläge übernehmen; Person hinzufügen und wieder entfernen', async () => {
		const { accessProgress, acceptSuggested, addAccessPerson, areaAccess, saveAccess } =
			await import('./area-access.ts');
		const changes = await acceptSuggested(ids.area, TEAM, ids.ina);
		expect(changes!.map((c) => c.to).sort()).toEqual(['member', 'member', 'none']);
		expect(await acceptSuggested(ids.area, 'team:Einkauf', ids.ina)).toBeNull();

		expect(await addAccessPerson(ids.area, 'team:Einkauf', ids.neu, ids.ina)).toBe('no-space');
		expect(await addAccessPerson(ids.area, TEAM, ids.eva, ids.ina)).toBe('no-account');
		expect(await addAccessPerson(ids.area, TEAM, ids.max, ids.ina)).toBe('exists');
		expect(await addAccessPerson(ids.area, TEAM, ids.neu, ids.ina)).toEqual({
			displayName: 'neu Beispiel'
		});
		// wer abgelehnt war, kommt als Mitglied zurück
		expect(await addAccessPerson(ids.area, TEAM, ids.tom, ids.ina)).toEqual({
			displayName: 'tom Beispiel'
		});
		let team = (await areaAccess(ids.area))[0];
		expect(team.people.find((p) => p.accountId === ids.neu)).toMatchObject({
			extra: 'added',
			choice: 'member',
			origins: []
		});
		expect(team.people.find((p) => p.accountId === ids.tom)).toMatchObject({
			extra: null,
			choice: 'member'
		});
		expect(team.pending).toBe(0);

		await saveAccess(ids.area, TEAM, new Map([[ids.neu, 'none']]), ids.ina);
		team = (await areaAccess(ids.area))[0];
		expect(team.people.some((p) => p.accountId === ids.neu)).toBe(false);

		// Kanal: fertig erst mit Besitzer
		await acceptSuggested(ids.area, CHANNEL, ids.ina);
		const spaces = await areaAccess(ids.area);
		expect(spaces[1].people.map((p) => p.choice).sort()).toEqual(['member', 'owner']);
		expect(accessProgress(spaces)).toMatchObject({ pending: 0, withoutOwner: 0, done: true });
	});

	it('frühere Entscheidung bleibt sichtbar, wenn das Recht entfällt', async () => {
		const { getDb } = await import('./db/index.ts');
		const { principals } = await import('./db/schema.ts');
		const { eq } = await import('drizzle-orm');
		const { areaAccess } = await import('./area-access.ts');
		await getDb()
			.update(principals)
			.set({ members: [ids.ina] })
			.where(eq(principals.sid, `${D}-1002`));
		const channel = (await areaAccess(ids.area))[1];
		expect(channel.people.find((p) => p.accountId === ids.max)).toMatchObject({
			extra: 'former',
			choice: 'member'
		});
	});
});
