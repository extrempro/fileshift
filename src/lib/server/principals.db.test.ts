/**
 * Berechtigungen lesen und Kennungen auflösen, mit nachgestelltem smbcacls
 * und nachgestelltem Graph. Ohne TEST_DATABASE_URL übersprungen.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';
import type { GraphGet } from './graph.ts';
import type { AclReader, FolderAcl } from './scan/acl.ts';

const D = 'S-1-5-21-1-2-3';
const allow = (sid: string, right: 'full' | 'change' | 'read', inherited: boolean) => ({
	sid,
	type: 'allow' as const,
	inherited,
	right
});
const inheritedOnly: FolderAcl = {
	entries: [allow(`${D}-1001`, 'change', true)],
	explicit: false,
	protected: false
};

/** Rechte je Pfad; alles andere erbt nur. */
const ACLS: Record<string, FolderAcl> = {
	'': { entries: [allow('S-1-5-32-544', 'full', false)], explicit: true, protected: true },
	Finanzen: {
		entries: [allow(`${D}-1001`, 'change', false), allow(`${D}-2001`, 'read', false)],
		explicit: true,
		protected: true
	},
	'Finanzen/Personalkosten': {
		entries: [allow(`${D}-2001`, 'full', false), allow(`${D}-9999`, 'read', false)],
		explicit: true,
		protected: true
	},
	'Finanzen/Offen': inheritedOnly
};

const user = (n: number, name: string, enabled = true) => ({
	id: `00000000-0000-4000-8000-00000000000${n}`,
	displayName: name,
	userPrincipalName: `${name.toLowerCase().replace(' ', '.')}@example.com`,
	onPremisesSecurityIdentifier: `${D}-200${n}`,
	department: 'Finanzen',
	accountEnabled: enabled
});

/** Nachgestelltes Graph: 2001 ist eine Person, 1001 eine Gruppe mit zwei Mitgliedern (zwei Seiten). */
function fakeGraph(calls: string[]): GraphGet {
	return async (url) => {
		calls.push(url);
		const u = decodeURIComponent(url);
		if (u.startsWith('/users?'))
			return { value: u.includes(`'${D}-2001'`) ? [user(1, 'Ina Beispiel')] : [] };
		if (u.startsWith('/groups?')) {
			return {
				value: u.includes(`'${D}-1001'`)
					? [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', displayName: 'finanzen-schreiben' }]
					: []
			};
		}
		if (u.includes('/transitiveMembers/')) {
			return {
				value: [user(1, 'Ina Beispiel')],
				'@odata.nextLink': 'https://graph.microsoft.com/v1.0/seite2'
			};
		}
		if (u.endsWith('/seite2')) return { value: [user(2, 'Max Muster', false)] };
		throw new Error(`Unerwartet: ${u}`);
	};
}

describe.skipIf(!testDbUrl)('Berechtigungen und Kennungen', () => {
	let root: string;
	let scanId: string;

	beforeAll(async () => {
		await resetTestDb();
		root = await mkdtemp(join(tmpdir(), 'fileshift-acl-'));
		await mkdir(join(root, 'Finanzen/Personalkosten'), { recursive: true });
		await mkdir(join(root, 'Finanzen/Offen/Tief/Tiefer/Zu tief'), { recursive: true });
		await writeFile(join(root, 'Finanzen/Offen/a.txt'), 'x');
		const { getDb } = await import('./db/index.ts');
		const { sources } = await import('./db/schema.ts');
		await getDb()
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abteilungen', containerPath: root });
	});

	afterAll(async () => {
		await rm(root, { recursive: true, force: true });
		await closeTestDb();
	});

	it('liest Rechte bis zur Tiefe und speichert nur oberste Ebene und eigene Rechte', async () => {
		const { getDb } = await import('./db/index.ts');
		const { folders } = await import('./db/schema.ts');
		const { runScan } = await import('./scan/scan.ts');
		const { collectAcls } = await import('./scan/acl.ts');
		const asked: string[] = [];
		const read: AclReader = async (unc, rel) => {
			expect(unc).toBe('\\\\nas-a\\abteilungen');
			asked.push(rel);
			if (rel === 'Finanzen/Offen/Tief') throw new Error('smbcacls: Zeitüberschreitung');
			return ACLS[rel] ?? inheritedOnly;
		};
		let stats;
		scanId = await runScan({
			afterWalk: async (id) => {
				stats = await collectAcls(id, read, 3);
				return { acl: stats };
			}
		});
		expect(asked.sort()).toEqual([
			'',
			'Finanzen',
			'Finanzen/Offen',
			'Finanzen/Offen/Tief',
			'Finanzen/Personalkosten'
		]);
		expect(stats).toEqual({ folders: 5, stored: 3, errors: 1 });
		const rows = await getDb().select().from(folders).where(eq(folders.scanId, scanId));
		const acl = (p: string) =>
			rows.find((r) => r.path === p)!.acl as FolderAcl & { error?: string };
		expect(acl('Finanzen').entries).toHaveLength(2);
		expect(acl('Finanzen/Personalkosten').explicit).toBe(true);
		expect(acl('Finanzen/Offen')).toBeNull();
		expect(acl('Finanzen/Offen/Tief').error).toContain('Zeitüberschreitung');
	});

	it('bricht ab, wenn schon der erste Ordner fehlschlägt', async () => {
		const { collectAcls } = await import('./scan/acl.ts');
		let calls = 0;
		const stats = await collectAcls(
			scanId,
			async () => {
				calls++;
				throw new Error('smbcacls: NT_STATUS_LOGON_FAILURE');
			},
			3
		);
		expect(calls).toBe(1);
		expect(stats.message).toContain('LOGON_FAILURE');
	});

	it('löst Kennungen über Graph auf', async () => {
		const { getDb } = await import('./db/index.ts');
		const { accounts, principals } = await import('./db/schema.ts');
		const p = await import('./principals.ts');
		expect((await p.sidsOfScan(scanId)).sort()).toEqual([
			`${D}-1001`,
			`${D}-2001`,
			`${D}-9999`,
			'S-1-5-32-544'
		]);
		const calls: string[] = [];
		const stats = await p.resolvePrincipals(scanId, fakeGraph(calls));
		expect(stats.message).toBeUndefined();
		expect(stats).toEqual({ total: 4, resolved: 4, unknown: 1, errors: 0 });

		const rows = await getDb().select().from(principals);
		const by = (sid: string) => rows.find((r) => r.sid === sid)!;
		expect(by('S-1-5-32-544')).toMatchObject({
			kind: 'wellknown',
			name: 'Administratoren (lokal)'
		});
		expect(by(`${D}-2001`)).toMatchObject({ kind: 'user', name: 'Ina Beispiel' });
		expect(by(`${D}-1001`).kind).toBe('group');
		expect(by(`${D}-1001`).members).toHaveLength(2);
		expect(by(`${D}-9999`).kind).toBe('unknown');
		const accs = await getDb().select().from(accounts);
		expect(accs.map((a) => [a.displayName, a.enabled, a.onPremSid]).sort()).toEqual([
			['Ina Beispiel', true, `${D}-2001`],
			['Max Muster', false, `${D}-2002`]
		]);
		expect(by(`${D}-2001`).accountId).toBe(accs.find((a) => a.displayName === 'Ina Beispiel')!.id);

		// Frisch aufgelöste Kennungen werden nicht erneut abgefragt, nicht gefundene schon
		// (hier eine: je eine Suche nach Benutzer und nach Gruppe)
		const before = calls.length;
		await p.resolvePrincipals(scanId, fakeGraph(calls));
		expect(calls.length).toBe(before + 2);
		expect(calls.slice(before).every((c) => decodeURIComponent(c).includes(`'${D}-9999'`))).toBe(
			true
		);
	});

	it('Ansicht: Namen, Personenzahl, nicht zugeordnete Kennungen', async () => {
		const p = await import('./principals.ts');
		const all = await p.listFolderAcls(scanId, {});
		expect(all.rows.map((r) => r.path)).toEqual(['', 'Finanzen', 'Finanzen/Personalkosten']);
		const fin = all.rows[1];
		expect(fin.entries.map((e) => [e.name, e.kind, e.right, e.persons])).toEqual([
			['finanzen-schreiben', 'group', 'change', 2],
			['Ina Beispiel', 'user', 'read', 1]
		]);
		const own = await p.listFolderAcls(scanId, { onlyExplicit: true });
		expect(own.rows.map((r) => r.path)).toEqual(['Finanzen/Personalkosten']);
		expect((await p.listFolderAcls(scanId, { top: 'Marketing' })).total).toBe(0);
		expect(await p.unresolvedPrincipals(scanId)).toEqual({
			unknown: [{ sid: `${D}-9999`, kind: 'unknown' }],
			pending: 0
		});
	});

	it('mit lokalem AD: Gruppen und Mitglieder aus dem Verzeichnis, Personen über Entra zugeordnet', async () => {
		const { getDb } = await import('./db/index.ts');
		const { principals } = await import('./db/schema.ts');
		const p = await import('./principals.ts');
		const asked: string[] = [];
		const directory = {
			async findBySid(sid: string) {
				asked.push(sid);
				if (sid === `${D}-1001`)
					return {
						dn: 'CN=finanzen-schreiben,OU=Gruppen,DC=example,DC=com',
						name: 'finanzen-schreiben',
						isGroup: true
					};
				if (sid === `${D}-2001`)
					return { dn: 'CN=Ina Beispiel,DC=example,DC=com', name: 'Ina Beispiel', isGroup: false };
				return null;
			},
			async groupMembers(dn: string) {
				expect(dn).toContain('finanzen-schreiben');
				return [
					{ sid: `${D}-2001`, name: 'Ina Beispiel' },
					{ sid: `${D}-2002`, name: 'Max Muster' },
					{ sid: `${D}-2003`, name: 'Nur im AD' }
				];
			},
			async close() {}
		};
		// Graph liefert nur noch die Benutzerliste; eine Person ist ein reines Cloud-Konto
		const graph: GraphGet = async (url) => {
			expect(url.startsWith('/users?$select=')).toBe(true);
			return {
				value: [
					user(1, 'Ina Beispiel'),
					user(2, 'Max Muster'),
					{ id: '00000000-0000-4000-8000-000000000009', displayName: 'Nur Cloud' }
				]
			};
		};
		const stats = await p.resolvePrincipals(scanId, graph, 0, directory);
		expect(stats).toEqual({
			total: 4,
			resolved: 4,
			unknown: 1,
			errors: 0,
			source: 'ldap',
			entraUsers: 2
		});
		expect(asked.sort()).toEqual([`${D}-1001`, `${D}-2001`, `${D}-9999`]);

		const rows = await getDb().select().from(principals);
		const group = rows.find((r) => r.sid === `${D}-1001`)!;
		expect(group).toMatchObject({ kind: 'group', name: 'finanzen-schreiben', unmatchedMembers: 1 });
		expect(group.members).toHaveLength(2);
		expect(rows.find((r) => r.sid === `${D}-2001`)).toMatchObject({
			kind: 'user',
			name: 'Ina Beispiel'
		});
		expect(rows.find((r) => r.sid === `${D}-2001`)!.accountId).not.toBeNull();
		expect(rows.find((r) => r.sid === `${D}-9999`)!.kind).toBe('unknown');

		const view = await p.listFolderAcls(scanId, { top: 'Finanzen' });
		expect(view.rows[0].entries[0]).toMatchObject({
			name: 'finanzen-schreiben',
			persons: 3,
			withoutEntra: 1
		});
	});

	it('mit lokalem AD: Fehler beim Laden der Entra-Benutzer bricht ab', async () => {
		const p = await import('./principals.ts');
		const directory = {
			findBySid: async () => null,
			groupMembers: async () => [],
			close: async () => {}
		};
		const stats = await p.resolvePrincipals(
			scanId,
			async () => {
				throw new Error('Graph antwortet mit 403');
			},
			0,
			directory
		);
		expect(stats).toMatchObject({
			resolved: 0,
			errors: 1,
			message: 'Graph antwortet mit 403',
			source: 'ldap'
		});
	});

	it('Graph-Fehler brechen nach drei Versuchen ab und stehen in der Statistik', async () => {
		const p = await import('./principals.ts');
		let calls = 0;
		const stats = await p.resolvePrincipals(
			scanId,
			async () => {
				calls++;
				throw new Error('Graph antwortet mit 403');
			},
			0
		);
		expect(stats.errors).toBe(3);
		expect(stats.message).toContain('403');
		expect(calls).toBe(3);
	});
});
