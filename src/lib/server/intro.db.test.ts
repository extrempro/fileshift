/** Zahlen für die Einführung gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Einführung: Zahlen des Bereichs', () => {
	const ids: Record<string, string> = {};
	const target = (extra: object) => ({
		targetKind: 'team' as const,
		teamName: 'Marketing',
		channelName: '',
		channelType: 'standard' as const,
		targetFolder: '',
		areaId: ids.area,
		...extra
	});

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const { sources } = await import('./db/schema.ts');
		const { createArea } = await import('./areas.ts');
		const { createMapping } = await import('./mappings.ts');
		const [s] = await getDb()
			.insert(sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		ids.area = (await createArea('Marketing', false)).id;
		ids.other = (await createArea('Presse', false)).id;
		await createMapping(s.id, 'Marketing', null, target({}));
		await createMapping(s.id, 'Marketing/Kampagnen', null, target({ channelName: 'Kampagnen' }));
		// Gleiches Team, anders geschrieben, zählt einmal
		await createMapping(
			s.id,
			'Marketing/Fotos',
			null,
			target({ teamName: ' marketing ', channelName: 'Fotos' })
		);
		await createMapping(
			s.id,
			'Marketing/Presse',
			null,
			target({ teamName: 'Presse', channelName: 'Spiegel' })
		);
		await createMapping(
			s.id,
			'Marketing/Alt',
			null,
			target({ targetKind: 'archive', teamName: 'Marketing Archiv' })
		);
		await createMapping(s.id, 'Marketing/Druck', null, target({ targetKind: 'nas', teamName: '' }));
		// fremder Bereich zählt nicht mit
		await createMapping(s.id, 'Presse', null, target({ teamName: 'Presse', areaId: ids.other }));
	});
	afterAll(closeTestDb);

	it('zählt Ordner, Teams, Archive und Ablage nur dieses Bereichs', async () => {
		const { introFacts } = await import('./intro.ts');
		const f = await introFacts(ids.area);
		expect(f).toMatchObject({ folders: 6, teams: 2, archives: 1, share: 1 });
		expect(f.examples).toEqual([
			{ folder: 'Marketing', channel: 'Allgemein' },
			{ folder: 'Fotos', channel: 'Fotos' },
			{ folder: 'Kampagnen', channel: 'Kampagnen' }
		]);
	});

	it('liefert für einen leeren Bereich Nullen', async () => {
		const { introFacts } = await import('./intro.ts');
		const { createArea } = await import('./areas.ts');
		const empty = (await createArea('Leer', false)).id;
		expect(await introFacts(empty)).toEqual({
			folders: 0,
			teams: 0,
			archives: 0,
			share: 0,
			examples: []
		});
	});
});
