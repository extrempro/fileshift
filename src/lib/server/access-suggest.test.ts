import { describe, expect, it } from 'vitest';
import { rolesFor, spaceKey, spaceTitle } from '../access.ts';
import { candidatesFrom, majorityDepartment, suggestRole } from './access-suggest.ts';
import type { AclEntry, FolderAcl } from './scan/acl.ts';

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
const principals = [
	{
		sid: `${D}-1001`,
		kind: 'group',
		name: 'Finanzen',
		accountId: null,
		members: ['a1', 'a2'],
		unmatchedMembers: 2
	},
	{ sid: `${D}-1002`, kind: 'group', name: 'Leser', accountId: null, members: ['a2', 'a3'] },
	{ sid: `${D}-2001`, kind: 'user', name: 'x', accountId: 'a1', members: null },
	{ sid: `${D}-512`, kind: 'group', name: 'Admins', accountId: null, members: ['z9'] }
];

describe('candidatesFrom', () => {
	it('sammelt Personen mit höchstem Recht und Herkunft', () => {
		const c = candidatesFrom(
			[
				acl(
					[`${D}-1001`, 'change'],
					[`${D}-1002`, 'read'],
					[`${D}-512`, 'full'],
					[`${D}-2001`, 'read', 'deny']
				),
				acl([`${D}-2001`, 'full'], [`${D}-1001`, 'change'])
			],
			principals
		);
		expect([...c.people.keys()].sort()).toEqual(['a1', 'a2', 'a3']);
		expect(c.people.get('a1')).toEqual({
			accountId: 'a1',
			right: 'full',
			origins: ['über „Finanzen“ (Ändern)', 'direkt eingetragen (Vollzugriff)']
		});
		expect(c.people.get('a2')!.right).toBe('change');
		expect(c.people.get('a3')).toMatchObject({ right: 'read', origins: ['über „Leser“ (Lesen)'] });
		// Gruppe in zwei Ordnern: Personen ohne Konto nur einmal gezählt
		expect(c.withoutAccount).toBe(2);
		expect(c.everyone).toBe(false);
	});

	it('erkennt Zugriff für alle', () => {
		for (const sid of ['S-1-1-0', 'S-1-5-11', `${D}-513`]) {
			expect(candidatesFrom([acl([sid, 'read'])], principals)).toMatchObject({ everyone: true });
		}
	});
});

describe('Vorschlag und Abteilung', () => {
	it('Rolle', () => {
		const base = { enabled: true, isAreaOwner: false, ownerAllowed: true };
		expect(suggestRole('full', base)).toBe('member');
		expect(suggestRole('change', base)).toBe('member');
		// „Nur lesen“ gibt es in Teams nicht
		expect(suggestRole('read', base)).toBe('member');
		expect(suggestRole('read', { ...base, isAreaOwner: true })).toBe('owner');
		expect(suggestRole('full', { ...base, isAreaOwner: true, ownerAllowed: false })).toBe('member');
		expect(suggestRole('full', { ...base, enabled: false, isAreaOwner: true })).toBe('none');
	});
	it('Mehrheit der Abteilungen', () => {
		expect(majorityDepartment(['A', 'A', 'B', null])).toBe('A');
		expect(majorityDepartment(['A', 'B'])).toBeNull();
		expect(majorityDepartment([null, ''])).toBeNull();
	});
	it('Schlüssel und Titel', () => {
		expect(spaceKey('team', 'Finanzen')).toBe('team:Finanzen');
		expect(spaceKey('private', 'Finanzen', 'Löhne')).toBe('channel:Finanzen/Löhne');
		expect(spaceKey('archive', 'Alt')).toBe('archive:Alt');
		expect(spaceTitle('shared', 'Finanzen', 'Projekt')).toBe(
			'Geteilter Kanal „Projekt“ im Team „Finanzen“'
		);
		expect(rolesFor('archive')).toEqual(['member']);
		expect(rolesFor('team')).toEqual(['owner', 'member']);
	});
});
