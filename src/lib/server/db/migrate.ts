/**
 * Spielt beim Start die Migrationen aus ./drizzle ein. Mehrere Prozesse
 * (Anwendung, Worker) sind sicher: drizzle sperrt per Transaktion, und
 * vorher holt ein Advisory Lock die Prozesse nacheinander.
 */
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { sql } from 'drizzle-orm';
import { getDb } from './index.ts';

const LOCK_ID = 727274; // beliebige, feste Zahl für pg_advisory_lock

export async function runMigrations(folder = './drizzle'): Promise<void> {
	const db = getDb();
	await db.execute(sql`select pg_advisory_lock(${LOCK_ID})`);
	try {
		await migrate(db, { migrationsFolder: folder });
	} finally {
		await db.execute(sql`select pg_advisory_unlock(${LOCK_ID})`);
	}
}
