import { count, eq } from 'drizzle-orm';
import { areasOverview } from '#lib/server/area-release.ts';
import { getDb } from '#lib/server/db/index.ts';
import { areas, sources } from '#lib/server/db/schema.ts';
import { kpis, scanState } from '#lib/server/report.ts';
import { scanStatus } from '#lib/server/scan/queue.ts';

export async function load() {
	const db = getDb();
	const [[s], [a], state, pending] = await Promise.all([
		db.select({ n: count() }).from(sources).where(eq(sources.active, true)),
		db.select({ n: count() }).from(areas),
		scanState(),
		scanStatus()
	]);
	return {
		areas: await areasOverview(),
		counts: { sources: s.n, areas: a.n },
		status: pending,
		scan: state.latest
			? {
					startedAt: state.latest.startedAt,
					stats: state.latest.stats as { files?: number; bytes?: string },
					numbers: await kpis(state.latest.id)
				}
			: null
	};
}
