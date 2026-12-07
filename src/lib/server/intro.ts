/** Zahlen für die Einführung der Verantwortlichen (docs/spec.md, „So läuft der Umzug“). */
import { and, asc, eq, sql } from 'drizzle-orm';
import type { IntroFacts } from '../intro.ts';
import { DEFAULT_CHANNEL } from '../mapping.ts';
import { getDb } from './db/index.ts';
import { mappings } from './db/schema.ts';

/** Eine Abfrage für die Zahlen, eine für höchstens drei Beispiele; beides je Bereich klein. */
export async function introFacts(areaId: string): Promise<IntroFacts> {
	const db = getDb();
	const team = sql`lower(trim(${mappings.teamName}))`;
	const [[n], examples] = await Promise.all([
		db
			.select({
				folders: sql<number>`count(*)::int`,
				teams: sql<number>`count(distinct ${team}) filter (where ${mappings.targetKind} = 'team')::int`,
				archives: sql<number>`count(distinct ${team}) filter (where ${mappings.targetKind} = 'archive')::int`,
				share: sql<number>`count(*) filter (where ${mappings.targetKind} = 'nas')::int`
			})
			.from(mappings)
			.where(eq(mappings.areaId, areaId)),
		db
			.select({ path: mappings.sourcePath, channel: mappings.channelName })
			.from(mappings)
			.where(and(eq(mappings.areaId, areaId), eq(mappings.targetKind, 'team')))
			.orderBy(asc(mappings.sourcePath))
			.limit(3)
	]);
	return {
		folders: n?.folders ?? 0,
		teams: n?.teams ?? 0,
		archives: n?.archives ?? 0,
		share: n?.share ?? 0,
		examples: examples.map((e) => ({
			folder: e.path.split('/').pop() || e.path,
			channel: (e.channel ?? '').trim() || DEFAULT_CHANNEL
		}))
	};
}
