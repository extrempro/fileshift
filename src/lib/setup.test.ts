import { describe, expect, it } from 'vitest';
import type { MappingTarget } from './mapping.ts';
import {
	FOLDER_ROLES,
	TREE_FILTERS,
	ancestors,
	isTreeFilter,
	showsNode,
	folderName,
	isFolderRole,
	roleOfTarget,
	suggestRole,
	targetForRole,
	teamsPreview,
	topMost
} from './setup.ts';

const t = (o: Partial<MappingTarget>): MappingTarget => ({
	targetKind: 'team',
	teamName: 'Finanzen',
	channelName: '',
	channelType: 'standard',
	targetFolder: '',
	...o
});

describe('Rolle eines Ordners', () => {
	it('liest die Rolle aus der Zuordnung', () => {
		expect(roleOfTarget(t({}))).toBe('team');
		expect(roleOfTarget(t({ channelName: 'Buchhaltung' }))).toBe('channel');
		expect(roleOfTarget(t({ channelName: 'Löhne', channelType: 'private' }))).toBe('private');
		expect(roleOfTarget(t({ targetKind: 'archive' }))).toBe('archive');
		expect(roleOfTarget(t({ targetKind: 'nas' }))).toBe('share');
	});

	it('baut das Ziel zu einer Rolle; hin und zurück ergibt dieselbe Rolle', () => {
		const names = { team: ' Finanzen ', channel: ' Löhne ' };
		expect(targetForRole('inherit', names)).toBeNull();
		expect(targetForRole('private', names)).toEqual(
			t({ channelName: 'Löhne', channelType: 'private' })
		);
		expect(targetForRole('share', names)).toEqual(t({ targetKind: 'nas', teamName: '' }));
		for (const role of FOLDER_ROLES) {
			const target = targetForRole(role, names);
			if (target) expect(roleOfTarget(target)).toBe(role);
		}
		expect(isFolderRole('channel')).toBe(true);
		expect(isFolderRole('reader')).toBe(false);
	});

	it('schlägt eine Rolle vor und sagt, warum', () => {
		const base = { hasTeam: false, under: false, ownRights: false, inactiveShare3y: 10 };
		expect(suggestRole(base).role).toBe('team');
		expect(suggestRole({ ...base, hasTeam: true }).role).toBe('channel');
		expect(suggestRole({ ...base, hasTeam: true, under: true }).role).toBe('inherit');
		expect(suggestRole({ ...base, hasTeam: true, under: true, ownRights: true })).toMatchObject({
			role: 'private'
		});
		expect(suggestRole({ ...base, hasTeam: true, ownRights: true }).role).toBe('private');
		// Alt geht vor: auch der erste Ordner
		expect(suggestRole({ ...base, inactiveShare3y: 95 }).role).toBe('archive');
		expect(suggestRole({ ...base, inactiveShare3y: null }).reason).toContain('erste Ordner');
	});
});

describe('teamsPreview', () => {
	it('ordnet Ordner nach Team und Kanal, Archive und neue Ablage darunter', () => {
		const p = teamsPreview([
			{ sourcePath: 'Finanzen/Löhne', target: t({ channelName: 'Löhne', channelType: 'private' }) },
			{ sourcePath: 'Finanzen', target: t({}) },
			{ sourcePath: 'Finanzen/Buchhaltung', target: t({ channelName: 'Buchhaltung' }) },
			{
				sourcePath: 'Finanzen/Belege',
				target: t({ teamName: 'finanzen ', targetFolder: 'Belege' })
			},
			{
				sourcePath: 'Finanzen/Alt',
				target: t({ targetKind: 'archive', teamName: 'Finanzen Alt' })
			},
			{ sourcePath: 'Finanzen/Programme', target: t({ targetKind: 'nas', teamName: '' }) }
		]);
		expect(p.teams).toEqual([
			{
				name: 'Finanzen',
				channels: [
					{
						name: 'Allgemein',
						private: false,
						folders: ['Finanzen', 'Finanzen/Belege → Ordner „Belege“']
					},
					{ name: 'Buchhaltung', private: false, folders: ['Finanzen/Buchhaltung'] },
					{ name: 'Löhne', private: true, folders: ['Finanzen/Löhne'] }
				]
			}
		]);
		expect(p.archives).toEqual([{ name: 'Finanzen Alt', folders: ['Finanzen/Alt'] }]);
		expect(p.share).toEqual(['Finanzen/Programme']);
		expect(p.privateChannels).toBe(1);
	});

	it('zeigt „Allgemein“ auch leer und kommt mit nichts zurecht', () => {
		const p = teamsPreview([{ sourcePath: 'A/B', target: t({ channelName: 'B' }) }]);
		expect(p.teams[0].channels.map((c) => [c.name, c.folders.length])).toEqual([
			['Allgemein', 0],
			['B', 1]
		]);
		expect(teamsPreview([])).toEqual({ teams: [], archives: [], share: [], privateChannels: 0 });
	});
});

describe('Auswahl', () => {
	it('behält nur die obersten Ordner', () => {
		const pick = (path: string, sourceId = 's1') => ({ sourceId, path });
		expect(
			topMost([pick('A/B'), pick('A/B/C'), pick('A/BC'), pick('A/B/C', 's2')]).map(
				(x) => `${x.sourceId}:${x.path}`
			)
		).toEqual(['s1:A/B', 's1:A/BC', 's2:A/B/C']);
		expect(folderName('A/B/C')).toBe('C');
		expect(folderName('A')).toBe('A');
	});
});

describe('pickSummary', () => {
	it('sagt, was aus den angehakten Ordnern entsteht', async () => {
		const { isAddMode, isPickRole, pickSummary } = await import('./setup.ts');
		const auto = (...names: string[]) => names.map((name) => ({ name, role: null }));
		expect(pickSummary('channels', [], '')).toBe('Noch kein Ordner angehakt.');
		expect(pickSummary('channels', auto('Finanzen'), 'Finanzen')).toBe(
			'Es entsteht: ein Team „Finanzen“ aus dem Ordner „Finanzen“.'
		);
		expect(pickSummary('channels', auto('A', 'B'), ' Einkauf ')).toBe(
			'Es entsteht: 2 Kanäle im Team „Einkauf“: „A“, „B“.'
		);
		expect(pickSummary('channels', auto('A', 'B'), '')).toBe(
			'Es entsteht: 2 Kanäle im Team mit dem Namen des Bereichs: „A“, „B“.'
		);
		expect(pickSummary('teams', auto('A'), 'X')).toBe('Es entsteht: ein eigenes Team: „A“.');
		expect(pickSummary('teams', auto('A', 'B', 'C', 'D', 'E', 'F'), 'X')).toBe(
			'Es entsteht: 6 eigene Teams: „A“, „B“, „C“, „D“ und 2 weitere.'
		);
		expect(isAddMode('teams')).toBe(true);
		expect(isAddMode('team')).toBe(false);
		expect(isPickRole('private')).toBe(true);
		expect(isPickRole('inherit')).toBe(false);
	});

	it('eigene Angaben je Ordner gehen vor', async () => {
		const { pickSummary } = await import('./setup.ts');
		expect(
			pickSummary(
				'channels',
				[
					{ name: 'Finanzen', role: 'team' },
					{ name: 'Löhne', role: 'private' },
					{ name: 'Berichte', role: null },
					{ name: 'Alt', role: 'archive' },
					{ name: 'Programme', role: 'share' }
				],
				'Finanzen'
			)
		).toBe(
			'Es entsteht: 2 Kanäle im Team „Finanzen“: „Löhne“, „Berichte“ (1 privat); ein eigenes Team: „Finanzen“; ein Archiv: „Alt“; 1 Ordner für die neue Ablage: „Programme“.'
		);
	});
});

describe('Filter über dem Baum', () => {
	const node = (over: Partial<Parameters<typeof showsNode>[1]> = {}) => ({
		assigned: false,
		container: false,
		suggested: false,
		blockers: 0,
		...over
	});
	it('kennt nur die vier Filter', () => {
		expect(TREE_FILTERS.every(isTreeFilter)).toBe(true);
		expect(isTreeFilter('weg')).toBe(false);
		expect(isTreeFilter(null)).toBe(false);
	});
	it('zeigt je Filter die passenden Ordner; Sammelordner bleiben als Weg stehen', () => {
		expect(showsNode('alle', node({ assigned: true }))).toBe(true);
		expect(showsNode('offen', node())).toBe(true);
		expect(showsNode('offen', node({ assigned: true }))).toBe(false);
		expect(showsNode('offen', node({ assigned: true, container: true }))).toBe(true);
		expect(showsNode('vorschlag', node({ suggested: true }))).toBe(true);
		expect(showsNode('vorschlag', node())).toBe(false);
		expect(showsNode('vorschlag', node({ container: true }))).toBe(true);
		expect(showsNode('hindernis', node({ blockers: 2 }))).toBe(true);
		expect(showsNode('hindernis', node({ container: true }))).toBe(false);
	});
	it('nennt die Ordner über einem Ordner', () => {
		expect(ancestors('A')).toEqual([]);
		expect(ancestors('A/B/C')).toEqual(['A', 'A/B']);
	});
});
