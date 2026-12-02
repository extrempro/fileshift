import { json } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
import { getDb } from '#lib/server/db/index.ts';

/** Für den Healthcheck des Containers: Anwendung und Datenbank erreichbar. */
export async function GET() {
	try {
		await getDb().execute(sql`select 1`);
		return json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
	} catch {
		return json({ status: 'db' }, { status: 503 });
	}
}
