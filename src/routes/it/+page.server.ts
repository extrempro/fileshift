import { count } from 'drizzle-orm';
import { getDb } from '#lib/server/db/index.ts';
import { areas, scans, sources } from '#lib/server/db/schema.ts';

export async function load() {
	const db = getDb();
	const [[s], [a], [c]] = await Promise.all([
		db.select({ n: count() }).from(sources),
		db.select({ n: count() }).from(areas),
		db.select({ n: count() }).from(scans)
	]);
	return { counts: { sources: s.n, areas: a.n, scans: c.n } };
}
