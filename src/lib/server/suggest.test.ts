import { describe, expect, it } from 'vitest';
import type { AclEntry, FolderAcl } from './scan/acl.ts';
import {
	buildSuggestions,
	channelNameFrom,
	teamNameFrom,
	type SuggestAccount,
	type SuggestFolder,
	manualTeamName,
	type SuggestPrincipal
} from './suggest.ts';

const D = 'S-1-5-21-1-2-3';
const acl = (...entries: [string, AclEntry['right'], AclEntry['type']?][]): FolderAcl => ({
	explicit: true,
	protected: false,
	entries: entries.map(([sid, right, type]) => ({
		sid,
		right,
		type: type ?? 'allow',
		inherited: false
	}))
});
const folder = (
	path: string,
	a: FolderAcl | null,
	extra: Partial<SuggestFolder> = {}
): SuggestFolder => ({
	sourceId: 's1',
	sourceName: 'Abteilungen',
	path,
	filesTotal: 100,
	bytesTotal: '1000',
	inactiveShare3y: 10,
	acl: a,
	...extra
});
const account = (id: string, department: string | null, enabled = true): SuggestAccount => ({
	id,
	displayName: `Person ${id}`,
	department,
	enabled
});
const accounts = [
	...['a1', 'a2', 'a3', 'a4', 'a5'].map((id) => account(id, 'Finanzen')),
	...['b1', 'b2', 'b3'].map((id) => account(id, 'Einkauf')),
	account('x1', 'Finanzen', false)
];
const principals: SuggestPrincipal[] = [
	{
		sid: `${D}-1001`,
		kind: 'group',
		name: 'Finanzen',
		accountId: null,
		members: ['a1', 'a2', 'a3', 'a4', 'a5', 'x1']
	},
	{
		sid: `${D}-1002`,
		kind: 'group',
		name: 'Einkauf',
		accountId: null,
		members: ['b1', 'b2', 'b3']
	},
	{
		sid: `${D}-1003`,
		kind: 'group',
		name: 'Finanzen Leitung',
		accountId: null,
		members: ['a1', 'a2']
	},
	{ sid: `${D}-2001`, kind: 'user', name: 'Person a1', accountId: 'a1', members: null },
	{ sid: `${D}-512`, kind: 'group', name: 'Domänen-Admins', accountId: null, members: ['b1'] },
	{ sid: `${D}-9999`, kind: 'unknown', name: null, accountId: null, members: null }
];
const one = (tops: SuggestFolder[], subs: SuggestFolder[] = []) =>
	buildSuggestions(tops, subs, principals, accounts)[0];

describe('Namen', () => {
	it('Kanalname ohne unzulässige Zeichen', () => {
		expect(channelNameFrom('Löhne & Gehälter #1.')).toBe('Löhne Gehälter 1');
		expect(channelNameFrom('_intern')).toBe('intern');
		expect(channelNameFrom('###')).toBe('Kanal');
		expect(channelNameFrom('x'.repeat(80))).toHaveLength(50);
	});
	it('Teamname', () => {
		expect(teamNameFrom('  Finanzen   2024 ')).toBe('Finanzen 2024');
		expect(teamNameFrom('***')).toBe('Team ***');
	});
});

describe('Vorschläge', () => {
	it('Abteilungsordner wird ein Team; Zuständige nach Rang', () => {
		const s = one([
			folder(
				'Finanzen',
				acl(
					[`${D}-1001`, 'change'],
					[`${D}-2001`, 'full'],
					[`${D}-512`, 'full'],
					[`${D}-1003`, 'change']
				)
			)
		]);
		expect(s).toMatchObject({ kind: 'team', teamName: 'Finanzen', shared: false, persons: 6 });
		expect(s.departments).toEqual([{ name: 'Finanzen', persons: 6 }]);
		// a1 direkt mit Vollzugriff, a2 über kleine Gruppe; Admins und deaktivierte Konten nie
		expect(s.owners.map((o) => [o.accountId, o.reason])).toEqual([
			['a1', 'Vollzugriff, direkt eingetragen'],
			['a2', 'Schreibrecht über „Finanzen Leitung“']
		]);
		expect(s.hints).toEqual([]);
	});

	it('engere Unterordner werden private Kanäle, gleiche und weitere nicht', () => {
		const s = one(
			[folder('Finanzen', acl([`${D}-1001`, 'change'], [`${D}-2001`, 'full']))],
			[
				folder('Finanzen/Löhne & Gehälter', acl([`${D}-1003`, 'change']), { filesTotal: 40 }),
				folder('Finanzen/Löhne & Gehälter/Geheim', acl([`${D}-2001`, 'full'])),
				folder('Finanzen/Gleich', acl([`${D}-1001`, 'read'])),
				folder('Finanzen/Mit Einkauf', acl([`${D}-1002`, 'change'])),
				folder('Finanzen/Allgemein', acl([`${D}-2001`, 'full'])),
				folder('Marketing/Fremd', acl([`${D}-2001`, 'full']))
			]
		);
		expect(s.channels).toEqual([
			{ path: 'Finanzen/Allgemein', name: 'Allgemein 2', persons: 1, filesTotal: 100 },
			{ path: 'Finanzen/Löhne & Gehälter', name: 'Löhne Gehälter', persons: 2, filesTotal: 40 }
		]);
		expect(s.hints).toHaveLength(2);
		expect(s.hints[0]).toContain('1 Unterordner');
		expect(s.hints[1]).toContain('Kanäle lassen sich nicht schachteln');
	});

	it('Transferordner zweier Abteilungen: gemeinsamer Bereich', () => {
		const s = one([folder('Transfer FE', acl([`${D}-1001`, 'change'], [`${D}-1002`, 'change']))]);
		expect(s).toMatchObject({ kind: 'team', shared: true });
		expect(s.departments.map((d) => d.name)).toEqual(['Finanzen', 'Einkauf']);
		expect(s.hints.join(' ')).toContain('Transferordner');
		// Einkauf ist eine kleine Gruppe mit Schreibrecht, Finanzen ist dafür zu groß
		expect(s.owners.map((o) => o.accountId)).toEqual(['b1', 'b2', 'b3']);
	});

	it('Teams folgen dem Namensmuster, Archive nicht', () => {
		const tops = [
			folder('Finanzen', acl([`${D}-1001`, 'change'])),
			folder('Altprojekte', acl([`${D}-1001`, 'change']), { inactiveShare3y: 95 })
		];
		const list = buildSuggestions(tops, [], principals, accounts, 'ABT-{name}');
		expect(list.map((s) => s.teamName)).toEqual(['ABT-Finanzen', 'Altprojekte Archiv']);
	});

	it('Ordner für alle: nur Hinweis, kein fertiger Vorschlag', () => {
		for (const sid of ['S-1-1-0', 'S-1-5-11', `${D}-513`]) {
			const s = one([folder('Transfer', acl([sid, 'change'], [`${D}-1001`, 'full']))]);
			expect(s.kind).toBe('review');
			expect(s.persons).toBeNull();
			expect(s.channels).toEqual([]);
		}
	});

	it('alter Bestand wird Archiv-Site', () => {
		const top = folder('Altprojekte', acl([`${D}-1001`, 'change']), { inactiveShare3y: 95 });
		const s = one([top], [folder('Altprojekte/X', acl([`${D}-1003`, 'read']))]);
		expect(s).toMatchObject({ kind: 'archive', teamName: 'Altprojekte Archiv', channels: [] });
		expect(s.hints).toHaveLength(2);
		// genau 90 % reicht nicht, leere Ordner auch nicht
		expect(one([{ ...top, inactiveShare3y: 90 }]).kind).toBe('team');
		expect(one([{ ...top, filesTotal: 0 }]).kind).toBe('team');
	});

	it('Hinweise: ohne Rechte, nicht zuordenbar, Verweigern, zu viele Dateien', () => {
		expect(one([folder('Ohne', null)])).toMatchObject({ kind: 'team', persons: null, owners: [] });
		const s = one([
			folder(
				'Groß',
				acl([`${D}-1001`, 'full'], [`${D}-9999`, 'change'], [`${D}-1002`, 'read', 'deny']),
				{
					filesTotal: 400_000
				}
			)
		]);
		expect(s.hints.some((h) => h.includes('niemandem zuordnen'))).toBe(true);
		expect(s.hints.some((h) => h.includes('Verweigern'))).toBe(true);
		expect(s.hints.some((h) => h.includes('400.000'))).toBe(true);
		// Verweigern zählt nicht als Zugriff
		expect(s.persons).toBe(6);
		expect(s.owners.map((o) => o.accountId)).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
	});
});

describe('manualTeamName', () => {
	const row = (sourcePath: string, teamName: string | null, targetKind = 'team') => ({
		sourcePath,
		targetKind,
		teamName
	});
	it('nimmt den Namen des Ordners selbst, nicht den des Sammelordners', () => {
		expect(manualTeamName('Sammlung/Einkauf', [], '{name}')).toBe('Einkauf');
		expect(manualTeamName('Einkauf', [], 'ABT-{name}')).toBe('ABT-Einkauf');
	});
	it('nimmt das Team des tiefsten zugeordneten Ordners darüber', () => {
		const rows = [
			row('Sammlung/Einkauf', 'Einkauf'),
			row('Sammlung/Einkauf/Alt', 'Einkauf Archiv', 'archive')
		];
		expect(manualTeamName('Sammlung/Einkauf/Verträge', rows, 'ABT-{name}')).toBe('Einkauf');
		expect(manualTeamName('Sammlung/Einkauf/Alt/2019', rows, '{name}')).toBe('Einkauf Archiv');
	});
	it('übergeht Ordner, die auf der NAS bleiben, und ähnliche Namen', () => {
		const rows = [row('Sammlung/Einkauf', null, 'nas'), row('Sammlung/Ein', 'Ein')];
		expect(manualTeamName('Sammlung/Einkauf/Verträge', rows, '{name}')).toBe('Verträge');
	});
});
