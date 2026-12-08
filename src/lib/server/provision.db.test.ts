/** Teams-Anlage gegen eine echte Datenbank und ein nachgestelltes Microsoft Graph. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';
import { GraphError, type GraphClient, type GraphResponse } from './graph.ts';

const TEAM_ID = '11111111-2222-4333-8444-555555555555';
const ARCHIVE_ID = '66666666-2222-4333-8444-555555555555';

/** Nachbildung von Graph: merkt sich alle Aufrufe und lässt sich je Test umstellen. */
function fakeGraph() {
	const state = {
		calls: [] as string[],
		posts: [] as { path: string; body: Record<string, unknown> }[],
		existingGroups: [] as unknown[],
		teamReady: false,
		filesAllowed: false,
		failGroups: false,
		denyCreate: false,
		archiveSite: 'missing' as 'missing' | 'denied' | 'ready',
		memberAnswer: 'ok' as 'ok' | 'exists' | 'denied',
		nicknameTaken: false
	};
	const ok = (body: unknown, extra: Partial<GraphResponse> = {}): GraphResponse => ({
		status: 201,
		location: null,
		contentLocation: null,
		body,
		...extra
	});
	const client: GraphClient = {
		async get(path) {
			const p = decodeURIComponent(path);
			state.calls.push(`GET ${p}`);
			if (p.startsWith('/groups?')) {
				if (state.failGroups) throw new GraphError(500, '', 'Graph antwortet mit 500');
				return { value: state.existingGroups };
			}
			if (p.startsWith(`/groups/${ARCHIVE_ID}/drive/root`)) {
				if (state.archiveSite === 'denied')
					throw new GraphError(403, 'Forbidden', 'Graph antwortet mit 403');
				if (state.archiveSite === 'missing')
					throw new GraphError(404, '', 'Graph antwortet mit 404');
				return {
					webUrl: 'https://firma-a.sharepoint.com/sites/Finanzen-Archiv/Shared%20Documents'
				};
			}
			if (p.startsWith(`/groups/${TEAM_ID}`)) {
				return { id: TEAM_ID, resourceProvisioningOptions: state.teamReady ? ['Team'] : [] };
			}
			if (p.includes('/primaryChannel'))
				return { id: '19:allgemein@thread.tacv2', displayName: 'Allgemein' };
			if (p.includes('/filesFolder')) {
				if (!state.filesAllowed) throw new GraphError(403, 'Forbidden', 'Graph antwortet mit 403');
				const channel = p.includes('loehne')
					? 'L%C3%B6hne'
					: p.includes('berichte')
						? 'Berichte'
						: 'General';
				return {
					webUrl: p.includes('loehne')
						? `https://firma-a.sharepoint.com/sites/ABT-Finanzen-Lhne/Shared%20Documents/${channel}`
						: `https://firma-a.sharepoint.com/sites/ABT-Finanzen/Shared%20Documents/${channel}`
				};
			}
			throw new GraphError(404, '', `unerwartet: ${p}`);
		},
		async delete(path) {
			state.calls.push(`DELETE ${path}`);
			return ok(null, { status: 204 });
		},
		async post(path, body) {
			state.calls.push(`POST ${path}`);
			state.posts.push({ path, body: body as Record<string, unknown> });
			if (path === '/teams') {
				if (state.denyCreate) throw new GraphError(403, 'Forbidden', 'Graph antwortet mit 403');
				return ok(null, {
					status: 202,
					location: `/teams('${TEAM_ID}')/operations('op1')`,
					contentLocation: `/teams('${TEAM_ID}')`
				});
			}
			if (path === '/groups') {
				if (state.nicknameTaken)
					throw new GraphError(
						400,
						'Request_BadRequest',
						'Another object with the same value for property mailNickname already exists.'
					);
				return ok({ id: ARCHIVE_ID });
			}
			if (path.endsWith('/members') || path.endsWith('/members/$ref')) {
				if (state.memberAnswer === 'denied')
					throw new GraphError(403, 'Forbidden', 'Graph antwortet mit 403');
				if (state.memberAnswer === 'exists')
					throw new GraphError(409, 'Conflict', 'Graph antwortet mit 409');
				return ok({});
			}
			if (path.endsWith('/channels')) {
				const name = String((body as { displayName: string }).displayName);
				return ok({ id: name === 'Löhne' ? '19:loehne@thread.tacv2' : '19:berichte@thread.tacv2' });
			}
			throw new GraphError(404, '', `unerwartet: ${path}`);
		}
	};
	return { client, state };
}

describe.skipIf(!testDbUrl)('Teams-Anlage', () => {
	const ids: Record<string, string> = {};
	const graph = fakeGraph();
	const NAME = 'ABT-Finanzen';

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const { accessDecisions, sources } = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { assignRole, createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const db = getDb();
		const [s] = await db
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		for (const [i, key] of ['ina', 'max'].entries()) {
			const a = await upsertAccountFromLogin({
				entraId: `00000000-0000-4000-8000-000000000c0${i}`,
				displayName: `${key} Beispiel`,
				userPrincipalName: `${key}@example.com`
			});
			ids[key] = a.id;
		}
		ids.area = (await createArea('Finanzen', false)).id;
		await assignRole(ids.area, ids.ina, 'owner');
		const target = (extra: object = {}) => ({
			targetKind: 'team' as const,
			teamName: NAME,
			channelName: '',
			channelType: 'standard' as const,
			targetFolder: '',
			areaId: ids.area,
			...extra
		});
		await createMapping(s.id, 'Finanzen', null, target());
		await createMapping(s.id, 'Finanzen/Berichte', null, target({ channelName: 'Berichte' }));
		await createMapping(
			s.id,
			'Finanzen/Löhne',
			null,
			target({ channelName: 'Löhne', channelType: 'private' })
		);
		const decide = (space: string, accountId: string, role: string) => ({
			areaId: ids.area,
			space,
			accountId,
			role,
			decision: 'accept'
		});
		await db
			.insert(accessDecisions)
			.values([
				decide(`team:${NAME}`, ids.max, 'owner'),
				decide(`channel:${NAME}/Löhne`, ids.max, 'owner'),
				decide(`team:${NAME}`, ids.ina, 'member')
			]);
	});

	afterAll(closeTestDb);

	const release = async (released: boolean) => {
		const { getDb } = await import('./db/index.ts');
		const { areaRoles, mappings } = await import('./db/schema.ts');
		const { recomputeRelease } = await import('./release-state.ts');
		await getDb().update(mappings).set({ status: 'agreed' });
		await getDb()
			.update(areaRoles)
			.set({ releasedAt: released ? new Date() : null });
		await recomputeRelease(ids.area);
	};
	const posted = () => graph.state.posts.map((p) => p.path);

	it('liest die Team-ID und prüft Adressen', async () => {
		const { isSharePointUrl, teamIdFrom } = await import('./provision.ts');
		expect(teamIdFrom(`/teams('${TEAM_ID}')`)).toBe(TEAM_ID);
		expect(teamIdFrom(`/teams('${TEAM_ID}')/operations('x')`)).toBe(TEAM_ID);
		expect(teamIdFrom('/teams/abc')).toBeNull();
		expect(teamIdFrom(null)).toBeNull();
		expect(
			isSharePointUrl('https://firma-a.sharepoint.com/sites/Team/Shared%20Documents/General')
		).toBe(true);
		expect(isSharePointUrl('http://firma-a.sharepoint.com/sites/Team')).toBe(false);
		expect(isSharePointUrl('https://example.com/sites/Team')).toBe(false);
		expect(isSharePointUrl('https://firma-a.sharepoint.com.example.com/sites/Team')).toBe(false);
		expect(isSharePointUrl('https://firma-a.sharepoint.com/')).toBe(false);
		expect(isSharePointUrl('kein link')).toBe(false);
	});

	it('legt nichts an, solange etwas im Weg steht', async () => {
		const { advanceTeam } = await import('./provision.ts');
		// nicht freigegeben
		let r = await advanceTeam(NAME, ids.ina, graph.client);
		expect(r.ok).toBe(false);
		expect(r.error).toContain('Noch nicht freigegeben');
		expect((await advanceTeam('Gibt es nicht', ids.ina, graph.client)).error).toContain(
			'nicht im Plan'
		);

		await release(true);
		// Bestand lässt sich nicht prüfen
		graph.state.failGroups = true;
		r = await advanceTeam(NAME, ids.ina, graph.client);
		expect(r.error).toContain('ließ sich nicht prüfen');
		graph.state.failGroups = false;
		// gleichnamiges fremdes Team: gesperrt
		graph.state.existingGroups = [
			{ id: 'fremd', displayName: NAME, resourceProvisioningOptions: ['Team'] }
		];
		r = await advanceTeam(NAME, ids.ina, graph.client);
		expect(r.ok).toBe(false);
		graph.state.existingGroups = [];
		// Berechtigung fehlt
		graph.state.denyCreate = true;
		r = await advanceTeam(NAME, ids.ina, graph.client);
		expect(r.error).toContain('Team.Create');
		graph.state.denyCreate = false;

		const { getDb } = await import('./db/index.ts');
		const { provisionedTeams } = await import('./db/schema.ts');
		expect(await getDb().select().from(provisionedTeams)).toEqual([]);
		// der einzige Schreibversuch war der abgelehnte
		expect(posted()).toEqual(['/teams']);
		graph.state.posts.length = 0;
	});

	it('legt das Team an und wartet, bis Microsoft 365 fertig ist', async () => {
		const { advanceTeam } = await import('./provision.ts');
		const r = await advanceTeam(NAME, ids.ina, graph.client);
		expect(r).toMatchObject({ ok: true, status: 'creating', error: null });
		expect(posted()).toEqual(['/teams']);
		const body = graph.state.posts[0].body as {
			displayName: string;
			visibility: string;
			members: { roles: string[]; 'user@odata.bind': string }[];
		};
		expect(body).toMatchObject({ displayName: NAME, visibility: 'Private' });
		// genau eine Person beim Anlegen, als Besitzer
		expect(body.members).toHaveLength(1);
		expect(body.members[0].roles).toEqual(['owner']);
		expect(body.members[0]['user@odata.bind']).toMatch(
			/users\('00000000-0000-4000-8000-000000000c0[01]'\)$/
		);

		// noch nicht fertig: kein zweites Team, keine Kanäle
		const again = await advanceTeam(NAME, ids.ina, graph.client);
		expect(again.status).toBe('creating');
		expect(posted()).toEqual(['/teams']);
	});

	it('setzt fort: Besitzer, Kanäle, Abschluss; Adressen ohne Berechtigung von Hand', async () => {
		const { getDb } = await import('./db/index.ts');
		const { mappings } = await import('./db/schema.ts');
		const { advanceTeam, setFolderUrl } = await import('./provision.ts');
		const { loadPlan } = await import('./provision-plan.ts');
		graph.state.teamReady = true;
		const r = await advanceTeam(NAME, ids.ina, graph.client);
		expect(r).toMatchObject({ ok: true, status: 'ready', error: null });
		expect(posted()).toEqual([
			'/teams',
			`/teams/${TEAM_ID}/members`,
			`/teams/${TEAM_ID}/channels`,
			`/teams/${TEAM_ID}/channels`
		]);
		const channelBodies = graph.state.posts.slice(2).map((p) => p.body);
		expect(channelBodies[0]).toEqual({ displayName: 'Berichte', membershipType: 'standard' });
		expect(channelBodies[1]).toMatchObject({ displayName: 'Löhne', membershipType: 'private' });
		expect((channelBodies[1].members as unknown[]).length).toBe(1);
		expect(r.steps.join(' ')).toContain('Files.Read.All');

		let rows = await getDb().select().from(mappings).orderBy(mappings.sourcePath);
		expect(rows.map((m) => [m.status, m.targetSiteUrl])).toEqual([
			['provisioned', null],
			['provisioned', null],
			['provisioned', null]
		]);

		// erneut: nichts wird doppelt angelegt
		const before = posted().length;
		expect((await advanceTeam(NAME, ids.ina, graph.client)).ok).toBe(true);
		expect(posted().length).toBe(before);

		const plan = await loadPlan({ areaId: null, check: false });
		const team = plan.teams[0];
		expect(team.action).toBe('ready');
		expect(team.provisioned!.channels.map((c) => [c.name, c.isPrimary, c.folderUrl])).toEqual([
			['Allgemein', true, null],
			['Berichte', false, null],
			['Löhne', false, null]
		]);
		const berichte = team.provisioned!.channels[1];
		expect(await setFolderUrl(berichte.id, 'https://example.com/x')).toBe('invalid');
		expect(await setFolderUrl('00000000-0000-4000-8000-000000000000', '')).toBe('unknown');
		const url = 'https://firma-a.sharepoint.com/sites/ABT-Finanzen/Shared%20Documents/Berichte';
		expect(await setFolderUrl(berichte.id, ` ${url} `)).toEqual({
			team: NAME,
			channel: 'Berichte'
		});
		rows = await getDb().select().from(mappings).orderBy(mappings.sourcePath);
		expect(rows.map((m) => m.targetSiteUrl)).toEqual([null, url, null]);
	});

	it('liest die übrigen Adressen selbst, sobald die Berechtigung da ist', async () => {
		const { getDb } = await import('./db/index.ts');
		const { mappings } = await import('./db/schema.ts');
		const { advanceTeam } = await import('./provision.ts');
		graph.state.filesAllowed = true;
		const before = posted().length;
		const r = await advanceTeam(NAME, ids.ina, graph.client);
		expect(r.ok).toBe(true);
		expect(posted().length).toBe(before);
		const rows = await getDb().select().from(mappings).orderBy(mappings.sourcePath);
		expect(rows.map((m) => m.targetSiteUrl)).toEqual([
			'https://firma-a.sharepoint.com/sites/ABT-Finanzen/Shared%20Documents/General',
			// die von Hand eingetragene Adresse bleibt
			'https://firma-a.sharepoint.com/sites/ABT-Finanzen/Shared%20Documents/Berichte',
			'https://firma-a.sharepoint.com/sites/ABT-Finanzen-Lhne/Shared%20Documents/L%C3%B6hne'
		]);
	});
	it('legt ein Archiv als Gruppe ohne Team an', async () => {
		const { getDb } = await import('./db/index.ts');
		const { mappings, provisionedTeams, sources } = await import('./db/schema.ts');
		const { createMapping } = await import('./mappings.ts');
		const { loadPlan } = await import('./provision-plan.ts');
		const { advanceArchive, mailNickname, setFolderUrl } = await import('./provision.ts');
		const db = getDb();
		const ARCHIVE = 'Finanzen Archiv';
		expect(mailNickname('Finanzen Archiv & Äpfel_2020')).toBe('FinanzenArchivApfel-2020');
		expect(mailNickname('###')).toBe('archiv');

		const [src] = await db.select().from(sources).limit(1);
		const row = await createMapping(src.id, 'Finanzen/Alt', null, {
			areaId: ids.area,
			targetKind: 'archive',
			teamName: ARCHIVE,
			channelName: '',
			channelType: 'standard',
			targetFolder: ''
		});
		// Neue Zeile hebt die Freigabe auf: erst nach der Freigabe wird angelegt
		const blocked = await advanceArchive(ARCHIVE, ids.ina, graph.client);
		expect(blocked.ok).toBe(false);
		expect(blocked.error).toContain('Noch nicht freigegeben');
		await release(true);
		expect((await advanceArchive('Gibt es nicht', ids.ina, graph.client)).error).toBe(
			'Dieses Archiv steht nicht im Plan.'
		);

		graph.state.nicknameTaken = true;
		const taken = await advanceArchive(ARCHIVE, ids.ina, graph.client);
		expect(taken.error).toContain('schon vergeben');
		expect(
			await db.select().from(provisionedTeams).where(eq(provisionedTeams.kind, 'archive'))
		).toEqual([]);
		graph.state.nicknameTaken = false;

		const r = await advanceArchive(ARCHIVE, ids.ina, graph.client);
		expect(r).toMatchObject({ ok: true, status: 'ready' });
		expect(r.steps.join(' ')).toContain('wird noch eingerichtet');
		const post = graph.state.posts.find((p) => p.path === '/groups')!;
		expect(post.body).toMatchObject({
			displayName: ARCHIVE,
			groupTypes: ['Unified'],
			mailEnabled: true,
			mailNickname: 'FinanzenArchiv',
			securityEnabled: false,
			visibility: 'Private'
		});
		expect((post.body['owners@odata.bind'] as string[]).length).toBe(1);
		const [m1] = await db.select().from(mappings).where(eq(mappings.id, row.id));
		expect([m1.status, m1.targetSiteUrl]).toEqual(['provisioned', null]);

		// Zweiter Lauf legt nichts mehr an; ohne Berechtigung bleibt die Adresse leer
		graph.state.archiveSite = 'denied';
		const again = await advanceArchive(ARCHIVE, ids.ina, graph.client);
		expect(again.steps.join(' ')).toContain('Files.Read.All');
		// ein abgelehnter und ein erfolgreicher Versuch, kein dritter
		expect(graph.state.posts.filter((p) => p.path === '/groups')).toHaveLength(2);

		const plan = await loadPlan({ areaId: null, check: false });
		const archive = plan.teams.find((t) => t.kind === 'archive')!;
		expect(archive.action).toBe('ready');
		expect(archive.provisioned!.channels.map((c) => [c.name, c.type, c.folderUrl])).toEqual([
			['Dokumente', 'library', null]
		]);
		// Das gleichnamige Team bleibt davon unberührt
		expect(plan.teams.find((t) => t.kind === 'team')!.action).toBe('ready');

		// Von Hand eintragen oder später selbst lesen
		const manual = 'https://firma-a.sharepoint.com/sites/Finanzen-Archiv/Freigegebene%20Dokumente';
		await setFolderUrl(archive.provisioned!.channels[0].id, manual);
		const [m2] = await db.select().from(mappings).where(eq(mappings.id, row.id));
		expect(m2.targetSiteUrl).toBe(manual);
		await setFolderUrl(archive.provisioned!.channels[0].id, '');
		graph.state.archiveSite = 'ready';
		await advanceArchive(ARCHIVE, ids.ina, graph.client);
		const [m3] = await db.select().from(mappings).where(eq(mappings.id, row.id));
		expect(m3.targetSiteUrl).toBe(
			'https://firma-a.sharepoint.com/sites/Finanzen-Archiv/Shared%20Documents'
		);
	});
	it('schaltet Mitglieder erst am Stichtag frei und trägt niemanden doppelt ein', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { activateMembers } = await import('./activate.ts');
		const { loadPlan, memberTargets } = await import('./provision-plan.ts');
		const db = getDb();
		const person = async (key: string, n: number) =>
			(
				await upsertAccountFromLogin({
					entraId: `00000000-0000-4000-8000-000000000e0${n}`,
					displayName: `${key} Beispiel`,
					userPrincipalName: `${key}@example.com`
				})
			).id;
		const tom = await person('tom', 1);
		const eva = await person('eva', 2);
		const weg = await person('weg', 3);
		await db.update(s.accounts).set({ enabled: false }).where(eq(s.accounts.id, weg));
		const decide = (space: string, accountId: string) => ({
			areaId: ids.area,
			space,
			accountId,
			role: 'member',
			decision: 'accept'
		});
		await db.insert(s.accessDecisions).values([
			decide(`team:${NAME}`, tom),
			decide(`team:${NAME}`, weg),
			decide(`channel:${NAME}/Löhne`, tom),
			// nur im privaten Kanal: muss dafür auch ins Team
			decide(`channel:${NAME}/Löhne`, eva),
			decide('archive:Finanzen Archiv', tom)
		]);

		expect(
			memberTargets({
				kind: 'team',
				owners: ['o'],
				laterIds: ['a'],
				channels: [
					{
						name: 'Löhne',
						type: 'private',
						owners: 1,
						ownerIds: ['o'],
						later: 2,
						laterIds: ['a', 'b']
					},
					{ name: 'Extern', type: 'shared', owners: 1, ownerIds: ['x'], later: 1, laterIds: ['c'] },
					{ name: 'Berichte', type: 'standard', owners: 0, ownerIds: [], later: 0, laterIds: [] }
				]
			})
		).toEqual([
			{ space: 'team', accountId: 'a' },
			{ space: 'team', accountId: 'b' },
			{ space: 'channel:löhne', accountId: 'a' },
			{ space: 'channel:löhne', accountId: 'b' },
			{ space: 'channel:extern', accountId: 'c' }
		]);

		// Vor dem Tag des Umzugs geht nichts
		const early = await activateMembers(NAME, 'team', graph.client);
		expect(early.ok).toBe(false);
		expect(early.error).toContain('erst am Tag des Umzugs');
		await db.update(s.areas).set({ phase: 'quiet' }).where(eq(s.areas.id, ids.area));
		expect((await activateMembers(NAME, 'team', graph.client)).ok).toBe(false);
		let view = (await loadPlan({ areaId: null, check: false })).teams.find(
			(t) => t.kind === 'team'
		)!;
		expect(view.activation).toEqual({ total: 5, done: 0, allowed: false, atCutover: false });
		await db.update(s.areas).set({ phase: 'cutover' }).where(eq(s.areas.id, ids.area));

		// Am Tag des Umzugs erst nach der Nacharbeit am Ziel; die IT-Verwaltung kann das übergehen
		const postsBefore = graph.state.posts.length;
		const waiting = await activateMembers(NAME, 'team', graph.client);
		expect(waiting).toMatchObject({ ok: false, added: 0 });
		expect(waiting.waiting).toContain('Nacharbeit');
		expect(graph.state.posts.length).toBe(postsBefore);
		const { confirmTask } = await import('./move-checklist.ts');
		await confirmTask(ids.area, 'cleanup', tom);

		// Fehlende Berechtigung: nichts gemerkt, verständliche Meldung
		graph.state.memberAnswer = 'denied';
		const denied = await activateMembers(NAME, 'team', graph.client);
		expect(denied.ok).toBe(false);
		expect(denied.error).toContain('TeamMember.ReadWrite.All');

		graph.state.memberAnswer = 'ok';
		const before = graph.state.posts.length;
		const r = await activateMembers(NAME, 'team', graph.client);
		expect(r).toMatchObject({ ok: true, added: 4, already: 0, skipped: 1, total: 5 });
		const calls = graph.state.posts.slice(before);
		expect(calls.map((c) => c.path)).toEqual([
			`/teams/${TEAM_ID}/members`,
			`/teams/${TEAM_ID}/members`,
			`/teams/${TEAM_ID}/channels/${encodeURIComponent('19:loehne@thread.tacv2')}/members`,
			`/teams/${TEAM_ID}/channels/${encodeURIComponent('19:loehne@thread.tacv2')}/members`
		]);
		expect(calls[0].body).toMatchObject({ roles: [] });

		// Zweiter Lauf: nichts mehr zu tun, kein weiterer Aufruf
		const again = await activateMembers(NAME, 'team', graph.client);
		expect(again).toMatchObject({ ok: true, added: 0, already: 4, skipped: 1 });
		expect(graph.state.posts.length).toBe(before + 4);
		view = (await loadPlan({ areaId: null, check: false })).teams.find((t) => t.kind === 'team')!;
		expect(view.activation).toEqual({ total: 5, done: 4, allowed: true, atCutover: true });
		expect(view).not.toHaveProperty('laterIds.0');

		// Archiv: Mitglied der Gruppe; „schon eingetragen“ zählt als erledigt
		graph.state.memberAnswer = 'exists';
		const archive = await activateMembers('Finanzen Archiv', 'archive', graph.client);
		expect(archive).toMatchObject({ ok: true, added: 0, already: 1, total: 1 });
		expect(graph.state.posts.at(-1)!.path).toBe(`/groups/${ARCHIVE_ID}/members/$ref`);
		expect((await activateMembers('Unbekannt', 'team', graph.client)).error).toBe(
			'fileshift hat das noch nicht angelegt.'
		);
	});
	it('nimmt Besitzer privater Kanäle vorab ins Team auf', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { advanceTeam } = await import('./provision.ts');
		const kai = (
			await upsertAccountFromLogin({
				entraId: '00000000-0000-4000-8000-000000000e09',
				displayName: 'kai Beispiel',
				userPrincipalName: 'kai@example.com'
			})
		).id;
		await getDb()
			.insert(s.accessDecisions)
			.values({
				areaId: ids.area,
				space: `channel:${NAME}/Löhne`,
				accountId: kai,
				role: 'owner',
				decision: 'accept'
			});
		graph.state.memberAnswer = 'ok';
		const before = graph.state.posts.length;
		const r = await advanceTeam(NAME, ids.ina, graph.client);
		expect(r.ok).toBe(true);
		expect(r.steps.join(' ')).toContain('vorab Mitglied des Teams');
		const posts = graph.state.posts.slice(before);
		expect(posts.map((p) => p.path)).toEqual([`/teams/${TEAM_ID}/members`]);
		expect(posts[0].body).toMatchObject({ roles: [] });
		// Beim nächsten Lauf nicht noch einmal
		await advanceTeam(NAME, ids.ina, graph.client);
		expect(graph.state.posts.length).toBe(before + 1);
	});
});
