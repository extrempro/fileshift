/** Hilfen für Tests gegen eine echte PostgreSQL (TEST_DATABASE_URL). */
import { sql } from 'drizzle-orm';

export const testDbUrl = process.env.TEST_DATABASE_URL;

/** Leert die Testdatenbank und spielt die Migrationen ein. */
export async function resetTestDb() {
	process.env.DATABASE_URL = testDbUrl;
	const { getDb } = await import('./index.ts');
	await getDb().execute(sql`drop schema if exists public cascade`);
	await getDb().execute(sql`drop schema if exists drizzle cascade`);
	await getDb().execute(sql`create schema public`);
	const { runMigrations } = await import('./migrate.ts');
	await runMigrations();
}

export async function closeTestDb() {
	const { closeDb } = await import('./index.ts');
	await closeDb();
}
