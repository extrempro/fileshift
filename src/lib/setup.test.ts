import { describe, expect, it } from 'vitest';
import type { MappingTarget } from './mapping.ts';
import {
	FOLDER_ROLES,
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
	it('sagt, ob ein Team mit Kanälen oder mehrere Teams entstehen', async () => {
		const { isAddMode, pickSummary } = await import('./setup.ts');
		expect(pickSummary('channels', [], '')).toBe('Noch kein Ordner angehakt.');
		expect(pickSummary('channels', ['Finanzen'], 'Finanzen')).toBe(
			'Es entsteht ein Team „Finanzen“. Der Ordner „Finanzen“ wird das Team; hat der Bereich schon eins, wird er ein Kanal darin.'
		);
		expect(pickSummary('channels', ['A', 'B'], ' Einkauf ')).toBe(
			'Es entsteht ein Team „Einkauf“ mit 2 Kanälen: „A“, „B“.'
		);
		expect(pickSummary('channels', ['A', 'B'], '')).toBe(
			'Es entsteht ein Team mit dem Namen des Bereichs mit 2 Kanälen: „A“, „B“.'
		);
		expect(pickSummary('teams', ['A'], 'X')).toBe('Es entsteht ein Team „A“.');
		expect(pickSummary('teams', ['A', 'B', 'C', 'D', 'E', 'F'], 'X')).toBe(
			'Es entstehen 6 Teams: „A“, „B“, „C“, „D“ und 2 weitere.'
		);
		expect(isAddMode('teams')).toBe(true);
		expect(isAddMode('team')).toBe(false);
	});
});
