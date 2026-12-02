/** Einstellungen (Tabelle setting). */
import { eq, sql } from 'drizzle-orm';
import { getDb } from './db/index.ts';
import { settings } from './db/schema.ts';

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
	const [row] = await getDb().select().from(settings).where(eq(settings.key, key)).limit(1);
	return row ? (row.value as T) : fallback;
}

export async function setSetting(key: string, value: unknown, accountId: string | null) {
	await getDb()
		.insert(settings)
		.values({ key, value, updatedBy: accountId })
		.onConflictDoUpdate({
			target: settings.key,
			set: { value, updatedBy: accountId, updatedAt: sql`now()` }
		});
}
