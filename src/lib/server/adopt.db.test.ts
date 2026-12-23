/** Vorhandenes Team übernehmen, gegen eine echte Datenbank und ein nachgestelltes Microsoft Graph. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';
import { GraphError, type GraphClient, type GraphGet, type GraphResponse } from './graph.ts';

const TEAM_ID = '11111111-2222-4333-8444-555555555555';
const SITE = 'https://firma-a.sharepoint.com/sites/ABT-Finanzen';

function fakeGraph() {
	const state = {
		calls: [] as string[],
		groups: [
			{ id: TEAM_ID, displayName: 'ABT-Finanzen', resourceProvisioningOptions: ['Team'] }
		] as unknown[],
		channels: { Berichte: 'standard' } as Record<string, string>,
		filesAllowed: true,
		/** Pfade, die es am Ziel schon gibt */
		taken: [] as string[],
		deleted: [] as string[]
	};
	const answer = (status: number, body: unknown = null): GraphResponse => ({
		status,
		location: null,
		contentLocation: null,
		body
	});
	const client: GraphClient = {
		async get(path) {
			const p = decodeURIComponent(path);
			state.calls.push(`GET ${p}`);
			if (p.startsWith('/groups?')) return { value: state.groups };
			if (p.includes('/primaryChannel')) return { id: '19:allgemein', displayName: 'Allgemein' };
			if (p.includes('/channels?')) {
				const name = /displayName eq '([^']+)'/.exec(p)?.[1] ?? '';
				return name in state.channels
					? { value: [{ id: `19:${name.toLowerCase()}`, membershipType: state.channels[name] }] }
					: { value: [] };
			}
			if (p.includes('/filesFolder')) {
				if (!state.filesAllowed) throw new GraphError(403, 'Forbidden', 'Graph antwortet mit 403');
				return {
					webUrl: `${SITE}/Shared%20Documents/${p.includes('19:allgemein') ? 'General' : 'Berichte'}`
				};
			}
			if (p.startsWith('/sites/firma-a.sharepoint.com:')) return { id: 'site-1' };
			if (p.startsWith('/sites/site-1/drive/root:/')) {
				const at = p.slice('/sites/site-1/drive/root:/'.length).split('?')[0];
				if (state.taken.includes(at))
					return { id: `item:${at}`, name: at, folder: { childCount: 2 } };
				throw new GraphError(404, '', 'Graph antwortet mit 404');
			}
			throw new GraphError(404, '', `unerwartet: ${p}`);
		},
		async post(path) {
			state.calls.push(`POST ${path}`);
			return answer(201);
		},
		async delete(path) {
			state.calls.push(`DELETE ${path}`);
			state.deleted.push(decodeURIComponent(path));
			return answer(204);
		}
	};
	return { state, client };
}

describe.skipIf(!testDbUrl)('Vorhandenes Team übernehmen', () => {
	const ids: Record<string, string> = {};
	const graph = fakeGraph();
	const NAME = 'ABT-Finanzen';
	const writes = () => graph.state.calls.filter((c) => !c.startsWith('GET '));

	const target = (extra: object = {}) => ({
		targetKind: 'team' as const,
		teamName: NAME,
		channelName: '',
		channelType: 'standard' as const,
		targetFolder: 'Buchhaltung',
		areaId: ids.area,
		...extra
	});
	const release = async () => {
		const { getDb } = await import('./db/index.ts');
		const { areaRoles } = await import('./db/schema.ts');
		const { recomputeRelease } = await import('./release-state.ts');
		await getDb().update(areaRoles).set({ releasedAt: new Date() });
		await recomputeRelease(ids.area);
	};
	const rows = async () => {
		const { getDb } = await import('./db/index.ts');
		const { mappings } = await import('./db/schema.ts');
		return (await getDb().select().from(mappings).orderBy(mappings.sourcePath)).map((m) => ({
			path: m.sourcePath,
			status: m.status,
			url: m.targetSiteUrl
		}));
	};

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const { sources, mappings } = await import('./db/schema.ts');
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { assignRole, createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const db = getDb();
		const [s] = await db
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		ids.src = s.id;
		ids.ina = (
			await upsertAccountFromLogin({
				entraId: '00000000-0000-4000-8000-000000000d01',
				displayName: 'Ina Beispiel',
				userPrincipalName: 'ina@example.com'
			})
		).id;
		ids.area = (await createArea('Finanzen', false)).id;
		await assignRole(ids.area, ids.ina, 'owner');
		ids.bare = (await createMapping(s.id, 'Finanzen', null, target({ targetFolder: '' }))).id;
		await db.update(mappings).set({ status: 'released' });
		await release();
	});

	afterAll(closeTestDb);

	it('nennt, was gegen das Übernehmen spricht', async () => {
		const { adoptionProblems } = await import('./provision-plan.ts');
		expect(adoptionProblems([])).toEqual(['In dieses Team zieht keine Zeile.']);
		expect(adoptionProblems([{ channelType: 'standard', targetFolder: 'A' }])).toEqual([]);
		expect(adoptionProblems([{ channelType: null, targetFolder: ' ' }])[0]).toContain(
			'Eine Zeile hat keinen Zielordner'
		);
		const mixed = adoptionProblems([
			{ channelType: 'private', targetFolder: 'A' },
			{ channelType: 'standard', targetFolder: '' },
			{ channelType: 'standard', targetFolder: null }
		]);
		expect(mixed).toHaveLength(2);
		expect(mixed[0]).toContain('Private und geteilte Kanäle');
		expect(mixed[1]).toContain('2 Zeilen haben keinen Zielordner');
	});

	it('übernimmt nicht ohne Zielordner, ohne den Kanal oder wenn der Zielordner schon da ist', async () => {
		const { getDb } = await import('./db/index.ts');
		const { mappings } = await import('./db/schema.ts');
		const { adoptTeam } = await import('./provision.ts');
		const { computePlan } = await import('./provision-plan.ts');
		const db = getDb();
		const plan = await computePlan({
			areaId: null,
			check: true,
			get: (url) => graph.client.get(url) as ReturnType<GraphGet>
		});
		expect(plan.teams[0]).toMatchObject({ action: 'exists', adopted: false });

		let r = await adoptTeam(NAME, ids.ina, graph.client);
		expect(r).toMatchObject({ ok: false, error: expect.stringContaining('keinen Zielordner') });
		await db.update(mappings).set({ targetFolder: 'Buchhaltung' }).where(eq(mappings.id, ids.bare));

		// Ein Kanal, den es im Team nicht gibt
		const { createMapping } = await import('./mappings.ts');
		const extra = await createMapping(
			ids.src,
			'Finanzen/Planung',
			null,
			target({ channelName: 'Planung', targetFolder: 'Planung' })
		);
		await db.update(mappings).set({ status: 'released' });
		await release();
		r = await adoptTeam(NAME, ids.ina, graph.client);
		expect(r.error).toContain('Den Kanal „Planung“ gibt es in diesem Team nicht');
		await db.update(mappings).set({ channelName: 'Berichte' }).where(eq(mappings.id, extra.id));

		// Privat im vorhandenen Team: nicht übernehmbar
		graph.state.channels.Berichte = 'private';
		r = await adoptTeam(NAME, ids.ina, graph.client);
		expect(r.error).toContain('privat oder geteilt');
		graph.state.channels.Berichte = 'standard';

		// Der Zielordner liegt dort schon
		graph.state.taken = ['General/Buchhaltung'];
		r = await adoptTeam(NAME, ids.ina, graph.client);
		expect(r.error).toContain('Am Ziel gibt es schon: Allgemein/Buchhaltung');
		graph.state.taken = [];

		expect(await db.select().from((await import('./db/schema.ts')).provisionedTeams)).toEqual([]);
		expect(writes()).toEqual([]);
	});

	it('übernimmt nur lesend, stellt die Zeilen bereit und schaltet niemanden frei', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { adoptTeam, advanceTeam } = await import('./provision.ts');
		const { computePlan, memberTargets } = await import('./provision-plan.ts');
		const { activateMembers } = await import('./activate.ts');
		const db = getDb();

		const r = await adoptTeam(NAME, ids.ina, graph.client);
		expect(r).toMatchObject({ ok: true, status: 'ready' });
		expect(r.steps.join(' ')).toContain('Die Zielordner gibt es am Ziel noch nicht');
		expect(writes()).toEqual([]);
		const [team] = await db.select().from(s.provisionedTeams);
		expect(team).toMatchObject({ adopted: true, status: 'ready', groupId: TEAM_ID });
		expect(await rows()).toEqual([
			{ path: 'Finanzen', status: 'provisioned', url: `${SITE}/Shared%20Documents/General` },
			{
				path: 'Finanzen/Planung',
				status: 'provisioned',
				url: `${SITE}/Shared%20Documents/Berichte`
			}
		]);

		const plan = await computePlan({ areaId: null, check: false });
		expect(plan.teams[0]).toMatchObject({ action: 'ready', adopted: true });
		expect(plan.teams[0].notes.join(' ')).toContain('Übernommen');
		expect(memberTargets({ ...plan.teams[0], laterIds: [ids.ina] })).toEqual([]);

		// „Erneut abgleichen“ legt nichts an; Freischalten ist abgelehnt
		const again = await advanceTeam(NAME, ids.ina, graph.client);
		expect(again).toMatchObject({ ok: true });
		expect(again.steps.join(' ')).toContain('abgeglichen');
		expect((await activateMembers(NAME, 'team', graph.client)).error).toContain('nur übernommen');
		expect(writes()).toEqual([]);
		expect(await db.select().from(s.provisionedTeams)).toHaveLength(1);
		expect(await db.select().from(s.provisionedChannels)).toHaveLength(2);
	});

	it('entfernt am Ziel nur innerhalb der Zielordner', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { cleanupArea } = await import('./cleanup.ts');
		const db = getDb();
		await db.update(s.areas).set({ phase: 'cutover' }).where(eq(s.areas.id, ids.area));
		// Früheres Ziel außerhalb der heutigen Zielordner und ein Unterordner mit eigener Zeile darin
		await db.insert(s.exportSnapshots).values({
			areaId: ids.area,
			kind: 'full',
			rows: [
				{
					source: '\\\\nas-a\\abt\\Finanzen\\Alt',
					site: SITE,
					library: 'Shared Documents',
					folder: 'General/Altes Ziel',
					sourceName: 'Abteilungen',
					sourcePath: 'Finanzen/Alt'
				}
			]
		});
		graph.state.taken = ['General/Altes Ziel', 'General/Buchhaltung/Planung'];
		const result = (await cleanupArea(ids.area, 'delete', graph.client))!;
		const state = (path: string) => result.items.find((i) => i.targetPath === path);
		expect(state('General/Altes Ziel')).toMatchObject({
			state: 'foreign',
			detail: expect.stringContaining('nur innerhalb der Zielordner')
		});
		// Die Kopie von „Planung“ unter „Buchhaltung“ liegt innerhalb eines Zielordners
		expect(state('General/Buchhaltung/Planung')).toMatchObject({ state: 'deleted' });
		expect(graph.state.deleted).toEqual([
			'/sites/site-1/drive/items/item:General/Buchhaltung/Planung'
		]);
		await db.update(s.areas).set({ phase: 'preparation' }).where(eq(s.areas.id, ids.area));
	});

	it('nimmt die Übernahme zurück, solange der Umzug nicht begonnen hat', async () => {
		const { getDb } = await import('./db/index.ts');
		const s = await import('./db/schema.ts');
		const { releaseAdoption } = await import('./provision.ts');
		const db = getDb();
		await db.update(s.areas).set({ phase: 'quiet' }).where(eq(s.areas.id, ids.area));
		expect(await releaseAdoption(NAME)).toMatchObject({
			ok: false,
			error: expect.stringContaining('hat schon begonnen')
		});
		await db.update(s.areas).set({ phase: 'preparation' }).where(eq(s.areas.id, ids.area));
		expect(await releaseAdoption(NAME)).toEqual({ ok: true });
		expect(await db.select().from(s.provisionedTeams)).toEqual([]);
		expect((await rows()).map((r) => [r.status, r.url])).toEqual([
			['released', null],
			['released', null]
		]);
		expect(await releaseAdoption(NAME)).toMatchObject({ ok: false });
		expect(writes().filter((c) => !c.startsWith('DELETE /sites/site-1'))).toEqual([]);
	});
});
