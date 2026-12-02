/** Konten aus Entra anlegen bzw. aktualisieren. */
import { sql } from 'drizzle-orm';
import { getDb } from './db/index.ts';
import { accounts } from './db/schema.ts';

export async function upsertAccountFromLogin(input: {
	entraId: string;
	displayName: string;
	userPrincipalName: string;
}): Promise<{ id: string; enabled: boolean }> {
	const now = new Date();
	const [row] = await getDb()
		.insert(accounts)
		.values({ ...input, lastLoginAt: now })
		.onConflictDoUpdate({
			target: accounts.entraId,
			set: {
				displayName: input.displayName,
				userPrincipalName: input.userPrincipalName,
				lastLoginAt: now,
				updatedAt: sql`now()`
			}
		})
		.returning({ id: accounts.id, enabled: accounts.enabled });
	return row;
}
