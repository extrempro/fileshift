/**
 * Tests gegen eine echte PostgreSQL (TEST_DATABASE_URL). Ohne Variable übersprungen.
 * Prüft Migrationen, Sitzungen und die Warteschlange des Workers.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { closeTestDb, resetTestDb, testDbUrl } from './test-db.ts';

describe.skipIf(!testDbUrl)('Datenbank', () => {
	beforeAll(async () => {
		await resetTestDb();
		const { runMigrations } = await import('./migrate.ts');
		await runMigrations(); // zweimal: muss ohne Fehler durchlaufen
	});

	afterAll(closeTestDb);

	it('legt Konto und Sitzung an und prüft sie', async () => {
		const { upsertAccountFromLogin } = await import('../accounts.ts');
		const s = await import('../auth/session.ts');
		const acc = await upsertAccountFromLogin({
			entraId: '00000000-0000-4000-8000-0000000000aa',
			displayName: 'Ina Beispiel',
			userPrincipalName: 'ina@example.com'
		});
		const again = await upsertAccountFromLogin({
			entraId: '00000000-0000-4000-8000-0000000000aa',
			displayName: 'Ina B.',
			userPrincipalName: 'ina@example.com'
		});
		expect(again.id).toBe(acc.id);
		const { token } = await s.createSession(acc.id, ['IT.Lesen']);
		const valid = await s.validateSession(token);
		expect(valid?.principal.displayName).toBe('Ina B.');
		expect(valid?.principal.appRoles).toEqual(['IT.Lesen']);
		expect(await s.validateSession('falsch')).toBeNull();
		await s.deleteSession(valid!.sessionId);
		expect(await s.validateSession(token)).toBeNull();
	});

	it('Warteschlange: holen, Fehler mit Wiederholung, erledigen', async () => {
		const q = await import('../../../worker/jobs.ts');
		await q.enqueue('noop', { a: 1 });
		const job = await q.claimNext();
		expect(job?.type).toBe('noop');
		expect(await q.claimNext()).toBeNull(); // gesperrt
		await q.fail(job!, new Error('kaputt'));
		expect(await q.claimNext()).toBeNull(); // wartet auf Wiederholung
		await q.enqueue('noop');
		const second = await q.claimNext();
		await q.finish(second!.id);
		const { getDb } = await import('./index.ts');
		const { sql } = await import('drizzle-orm');
		const rows = await getDb().execute(
			sql`select status, attempts, error from job order by created_at`
		);
		expect(rows.map((r) => r.status)).toEqual(['queued', 'done']);
		expect(rows[0].error).toBe('kaputt');
	});
});
