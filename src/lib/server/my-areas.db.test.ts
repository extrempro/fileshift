/** Stand mehrerer Bereiche einer Person gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

describe.skipIf(!testDbUrl)('Mehrere Bereiche einer Person', () => {
	const ids: Record<string, string> = {};

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./db/index.ts');
		const { areas } = await import('./db/schema.ts');
		const { createArea } = await import('./areas.ts');
		const { eq } = await import('drizzle-orm');
		ids.fin = (await createArea('Finanzen', false)).id;
		ids.eink = (await createArea('Einkauf', false)).id;
		await getDb()
			.update(areas)
			.set({ releaseStatus: 'released', dueDate: new Date('2026-12-01T00:00:00Z') })
			.where(eq(areas.id, ids.eink));
	});

	afterAll(closeTestDb);

	it('bündelt Schritte, Freigabe und Frist je Bereich und merkt sich den Stand kurz', async () => {
		const { forgetMyAreas, myAreas } = await import('./my-areas.ts');
		forgetMyAreas();
		const memberships = [
			{ areaId: ids.fin, areaName: 'Finanzen', role: 'owner' as const },
			{ areaId: ids.eink, areaName: 'Einkauf', role: 'deputy' as const }
		];
		const list = await myAreas(memberships);
		expect(list.map((a) => [a.areaName, a.role, a.released])).toEqual([
			['Finanzen', 'owner', false],
			['Einkauf', 'deputy', true]
		]);
		// Ohne Ordner und Scan ist Schritt 1 offen
		expect(list[0].next).toEqual({ nr: 1, label: 'Struktur prüfen' });
		expect(list[1]).toMatchObject({ next: null, due: { kind: 'done' } });

		// Der Bereich, in dem jemand arbeitet, kommt frisch und überschreibt den gemerkten Stand
		const fresh = await myAreas(memberships, {
			areaId: ids.fin,
			steps: [true, true, false, false]
		});
		expect(fresh[0]).toMatchObject({ done: 2, next: { nr: 3 } });
		expect((await myAreas(memberships))[0].done).toBe(2);
		forgetMyAreas();
		expect((await myAreas(memberships))[0].done).toBe(list[0].done);
	});
});
