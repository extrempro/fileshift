import { describe, expect, it } from 'vitest';
import { buildPlan, findGroupsByName, type PlanArea, type PlanMapping } from './provision-plan.ts';

const area = (id: string, extra: Partial<PlanArea> = {}): PlanArea => ({
	id,
	name: id.toUpperCase(),
	released: true,
	phase: 'preparation',
	owners: [`${id}-chef`],
	...extra
});
const row = (areaId: string, extra: Partial<PlanMapping> = {}): PlanMapping => ({
	areaId,
	targetKind: 'team',
	teamName: 'Finanzen',
	channelName: null,
	channelType: 'standard',
	...extra
});
const decide = (areaId: string, space: string, accountId: string, role: string) => ({
	areaId,
	space,
	accountId,
	role
});
const plan = (over: Partial<Parameters<typeof buildPlan>[0]> = {}) =>
	buildPlan({
		mappings: [row('fin')],
		areas: [area('fin')],
		decisions: [],
		pattern: '{name}',
		existing: [],
		...over
	});

describe('buildPlan', () => {
	it('Team mit Kanälen, Besitzern und späteren Mitgliedern', () => {
		const [t] = plan({
			mappings: [
				row('fin'),
				row('fin', { channelName: 'Berichte' }),
				row('fin', { channelName: 'berichte' }), // gleicher Kanal, zweiter Ordner
				row('fin', { channelName: 'Löhne', channelType: 'private' }),
				row('fin', { targetKind: 'nas' })
			],
			decisions: [
				decide('fin', 'team:Finanzen', 'a1', 'owner'),
				decide('fin', 'team:Finanzen', 'a2', 'member'),
				decide('fin', 'team:Finanzen', 'a3', 'member'),
				decide('fin', 'team:Finanzen', 'fin-chef', 'member'),
				decide('fin', 'channel:Finanzen/Löhne', 'a1', 'owner'),
				decide('fin', 'channel:Finanzen/Löhne', 'a2', 'member')
			]
		});
		expect(t).toMatchObject({
			name: 'Finanzen',
			kind: 'team',
			action: 'create',
			problems: [],
			later: 2
		});
		// Verantwortliche des Bereichs werden Besitzer, auch wenn sie als Mitglied eingetragen sind
		expect(t.owners.sort()).toEqual(['a1', 'fin-chef']);
		expect(t.channels).toEqual([
			{ name: 'Berichte', type: 'standard', owners: 0, ownerIds: [], later: 0, laterIds: [] },
			{
				name: 'Löhne',
				type: 'private',
				owners: 1,
				ownerIds: ['a1'],
				later: 1,
				laterIds: ['a2']
			}
		]);
	});

	it('gesperrt: nicht freigegeben, kein Besitzer, Muster, Kanal ohne Besitzer', () => {
		const [t] = plan({
			areas: [area('fin', { released: false, owners: [] })],
			mappings: [row('fin'), row('fin', { channelName: 'Geheim', channelType: 'private' })],
			pattern: 'ABT-{name}'
		});
		expect(t.action).toBe('blocked');
		expect(t.problems).toHaveLength(4);
		expect(t.problems.join(' ')).toContain('Noch nicht freigegeben: FIN');
		expect(t.problems.join(' ')).toContain('Namensmuster „ABT-{name}“');
	});

	it('mehrere Bereiche in einem Team; Archiv ist eine Gruppe ohne Team', () => {
		const teams = plan({
			areas: [area('fin'), area('eink')],
			mappings: [
				row('fin'),
				row('eink', { teamName: 'finanzen ' }),
				row('fin', { targetKind: 'archive', teamName: 'Alt Archiv' })
			],
			decisions: [decide('fin', 'archive:Alt Archiv', 'a1', 'member')]
		});
		expect(teams.map((t) => [t.name, t.kind, t.areas])).toEqual([
			['Alt Archiv', 'archive', ['FIN']],
			['Finanzen', 'team', ['EINK', 'FIN']]
		]);
		expect(teams[1].owners.sort()).toEqual(['eink-chef', 'fin-chef']);
		// Archiv: Die Verantwortlichen des Bereichs werden Besitzer der Gruppe
		expect(teams[0]).toMatchObject({ action: 'create', later: 1, owners: ['fin-chef'] });
	});

	it('Abgleich mit Microsoft 365', () => {
		const team = { id: 'g1', displayName: 'FINANZEN', isTeam: true };
		const group = { id: 'g2', displayName: 'Finanzen', isTeam: false };
		expect(plan({ existing: null })[0]).toMatchObject({ action: 'check', existing: null });
		expect(plan({ existing: [] })[0].action).toBe('create');
		expect(plan({ existing: [team] })[0]).toMatchObject({ action: 'exists', problems: [] });
		expect(plan({ existing: [group] })[0].action).toBe('blocked');
		expect(plan({ existing: [team, group] })[0].action).toBe('blocked');
		// gesperrt bleibt gesperrt, auch wenn es das Team schon gibt
		expect(plan({ existing: [team], areas: [area('fin', { released: false })] })[0].action).toBe(
			'blocked'
		);
	});
});

describe('findGroupsByName', () => {
	it('fragt je Namen genau, mit maskiertem Hochkomma', async () => {
		const urls: string[] = [];
		const get = async (url: string) => {
			urls.push(decodeURIComponent(url));
			return url.includes('Finanzen')
				? { value: [{ id: 'g1', displayName: 'Finanzen', resourceProvisioningOptions: ['Team'] }] }
				: { value: [{ id: 'g2', displayName: "Müller's", resourceProvisioningOptions: [] }] };
		};
		const found = await findGroupsByName(['Finanzen', ' Finanzen ', "Müller's"], get);
		expect(urls).toHaveLength(2);
		expect(urls[1]).toContain("displayName eq 'Müller''s'");
		expect(found).toEqual([
			{ id: 'g1', displayName: 'Finanzen', isTeam: true },
			{ id: 'g2', displayName: "Müller's", isTeam: false }
		]);
	});
});
