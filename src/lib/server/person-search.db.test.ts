/** Personensuche gegen eine echte Datenbank und ein nachgestelltes Graph. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';
import type { GraphGet } from './graph.ts';

const INA = '00000000-0000-4000-8000-00000000aa01';
const TOM = '00000000-0000-4000-8000-00000000aa02';
const NEU = '00000000-0000-4000-8000-00000000aa03';
const WEG = '00000000-0000-4000-8000-00000000aa04';

describe.skipIf(!testDbUrl)('Personensuche', () => {
	const calls: string[] = [];
	const directory: Record<string, object> = {
		[NEU]: {
			id: NEU,
			displayName: 'Nora Neu',
			mail: 'nora.neu@example.com',
			userPrincipalName: 'nneu@example.com',
			department: 'Einkauf',
			accountEnabled: true
		},
		[WEG]: {
			id: WEG,
			displayName: 'Willi Weg',
			userPrincipalName: 'weg@example.com',
			accountEnabled: false
		}
	};
	const graph: GraphGet = async (url) => {
		calls.push(url);
		if (url.startsWith('/users?')) {
			return {
				'@odata.count': 23,
				value: [
					{
						id: INA.toUpperCase(),
						displayName: 'Ina Beispiel',
						mail: 'ina.beispiel@example.com',
						userPrincipalName: 'ina@example.com'
					},
					directory[NEU],
					{ id: 'kaputt', displayName: 'Ohne Kennung' }
				]
			} as Awaited<ReturnType<GraphGet>>;
		}
		const hit = directory[url.slice('/users/'.length, url.indexOf('?'))];
		if (!hit) throw new Error('Graph antwortet mit 404');
		return hit as Awaited<ReturnType<GraphGet>>;
	};
	const down: GraphGet = async () => {
		throw new Error('Die Verbindung zu Microsoft ist nicht eingerichtet');
	};
	const accountCount = async () => {
		const { getDb } = await import('./db/index.ts');
		const { accounts } = await import('./db/schema.ts');
		return (await getDb().select().from(accounts)).length;
	};

	beforeAll(async () => {
		await resetTestDb();
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		const { getDb } = await import('./db/index.ts');
		const { accounts } = await import('./db/schema.ts');
		await upsertAccountFromLogin({
			entraId: INA,
			displayName: 'Ina Beispiel',
			userPrincipalName: 'ina@example.com'
		});
		await upsertAccountFromLogin({
			entraId: TOM,
			displayName: 'Tom 100%_Test',
			userPrincipalName: 'tom@example.com'
		});
		const gone = await upsertAccountFromLogin({
			entraId: WEG,
			displayName: 'Willi Weg',
			userPrincipalName: 'weg@example.com'
		});
		await getDb().update(accounts).set({ enabled: false }).where(eq(accounts.id, gone.id));
	});
	afterAll(closeTestDb);

	it('sucht live in Entra, ohne etwas zu speichern', async () => {
		const { searchPeople } = await import('./person-search.ts');
		const before = await accountCount();
		const r = await searchPeople('  beisp" ', graph);
		expect(r.source).toBe('entra');
		expect(r.total).toBe(23);
		expect(r.hits).toEqual([
			{
				entraId: INA,
				displayName: 'Ina Beispiel',
				mail: 'ina.beispiel@example.com',
				department: ''
			},
			{ entraId: NEU, displayName: 'Nora Neu', mail: 'nora.neu@example.com', department: 'Einkauf' }
		]);
		expect(decodeURIComponent(calls.at(-1)!.replaceAll('+', ' '))).toContain('"displayName:beisp"');
		expect(await accountCount()).toBe(before);
		// zu kurz: keine Anfrage
		const n = calls.length;
		expect((await searchPeople('a', graph)).hits).toEqual([]);
		expect(calls.length).toBe(n);
	});

	it('sucht in den bekannten Konten, wenn Graph nicht erreichbar ist', async () => {
		const { searchPeople } = await import('./person-search.ts');
		const r = await searchPeople('ina', down);
		expect(r).toEqual({
			hits: [
				{ entraId: INA, displayName: 'Ina Beispiel', mail: 'ina@example.com', department: '' }
			],
			total: 1,
			source: 'local'
		});
		// Platzhalter der Datenbank zählen als Text; deaktivierte Konten fehlen
		expect((await searchPeople('100%_', down)).hits.map((h) => h.displayName)).toEqual([
			'Tom 100%_Test'
		]);
		expect((await searchPeople('%%', down)).hits).toEqual([]);
		expect((await searchPeople('Willi', down)).hits).toEqual([]);
	});

	it('findet oder legt das Konto zur gewählten Person an', async () => {
		const { getDb } = await import('./db/index.ts');
		const { accounts } = await import('./db/schema.ts');
		const { accountForEntraId } = await import('./person-search.ts');
		// bekannt: keine Anfrage an Graph
		const n = calls.length;
		expect(await accountForEntraId(INA.toUpperCase(), graph)).toMatchObject({
			displayName: 'Ina Beispiel'
		});
		expect(calls.length).toBe(n);
		// unbekannt: fileshift fragt Entra selbst und legt das Konto an
		const created = await accountForEntraId(NEU, graph);
		expect(created?.displayName).toBe('Nora Neu');
		const [row] = await getDb().select().from(accounts).where(eq(accounts.entraId, NEU));
		expect(row).toMatchObject({
			userPrincipalName: 'nneu@example.com',
			department: 'Einkauf',
			enabled: true
		});
		// deaktiviert, unbekannt, keine Kennung, Graph gestört
		expect(await accountForEntraId(WEG, graph)).toBeNull();
		expect(await accountForEntraId('00000000-0000-4000-8000-00000000aaff', graph)).toBeNull();
		expect(await accountForEntraId("x' or 1=1", graph)).toBeNull();
		expect(await accountForEntraId('00000000-0000-4000-8000-00000000aafe', down)).toBeNull();
	});

	it('liefert Treffer für die freie Eingabe als Konten', async () => {
		const { getDb } = await import('./db/index.ts');
		const { accounts } = await import('./db/schema.ts');
		const { searchPeopleAsAccounts } = await import('./person-search.ts');
		const hits = await searchPeopleAsAccounts('beisp', graph);
		expect(hits.map((h) => [h.displayName, h.userPrincipalName])).toEqual([
			['Ina Beispiel', 'ina@example.com'],
			['Nora Neu', 'nneu@example.com']
		]);
		const local = await searchPeopleAsAccounts('ina', down);
		const [ina] = await getDb().select().from(accounts).where(eq(accounts.entraId, INA));
		expect(local).toEqual([
			{
				id: ina.id,
				displayName: 'Ina Beispiel',
				userPrincipalName: 'ina@example.com',
				department: null
			}
		]);
	});
});
