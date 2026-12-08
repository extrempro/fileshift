/**
 * Dateien ohne Ziel aus dem letzten Scan (src/lib/loose-files.ts): Dateien direkt in der obersten
 * Ebene, in Sammelordnern und in Ordnern über den Zuordnungen. Eine Abfrage für alle Laufwerke,
 * nur Zahlen je Ordner.
 */
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { parentsWithoutTarget } from '../loose-files.ts';
import { getDb } from './db/index.ts';
import { areas, folders, mappings, sources, splitFolders } from './db/schema.ts';
import { latestScanId } from './mappings.ts';

export interface LooseFolder {
	sourceId: string;
	sourceName: string;
	/** leer: oberste Ebene des Laufwerks */
	path: string;
	files: number;
}

export interface LooseFiles {
	folders: LooseFolder[];
	files: number;
	/**
	 * Laufwerke, auf denen alle Bereiche umgezogen sind (Tag des Umzugs oder abgeschlossen): Dort
	 * sollte niemand mehr in die oberste Ebene schreiben.
	 */
	moved: { sourceId: string; sourceName: string }[];
}

/** Ordner mit Dateien ohne Ziel und Laufwerke, deren Bereiche alle umgezogen sind. */
export async function looseFiles(): Promise<LooseFiles> {
	const empty: LooseFiles = { folders: [], files: 0, moved: [] };
	const scanId = await latestScanId();
	if (!scanId) return empty;
	const db = getDb();
	const [sourceRows, mapped, splits] = await Promise.all([
		db.select({ id: sources.id, name: sources.name }).from(sources),
		db
			.select({ sourceId: mappings.sourceId, path: mappings.sourcePath, phase: areas.phase })
			.from(mappings)
			.leftJoin(areas, eq(areas.id, mappings.areaId)),
		db.select({ sourceId: splitFolders.sourceId, path: splitFolders.path }).from(splitFolders)
	]);
	if (sourceRows.length === 0) return empty;
	const nameOf = new Map(sourceRows.map((s) => [s.id, s.name]));
	const parents = parentsWithoutTarget(
		sourceRows.map((s) => s.id),
		mapped,
		splits
	);
	const scope = [...parents]
		.filter(([, paths]) => paths.length > 0)
		.map(
			([sourceId, paths]) =>
				sql`("folder"."source_id" = ${sourceId} and "folder"."path" collate "C" in (${sql.join(
					paths.map((p) => sql`${p}`),
					sql`, `
				)}))`
		);
	const rows =
		scope.length === 0
			? []
			: await db
					.select({ sourceId: folders.sourceId, path: folders.path, files: folders.filesDirect })
					.from(folders)
					.where(
						and(
							eq(folders.scanId, scanId),
							gt(folders.filesDirect, 0),
							inArray(folders.sourceId, [...parents.keys()]),
							sql`(${sql.join(scope, sql` or `)})`
						)
					);
	const list = rows
		.map((r) => ({ ...r, sourceName: nameOf.get(r.sourceId) ?? '' }))
		.sort(
			(a, b) => a.sourceName.localeCompare(b.sourceName, 'de') || a.path.localeCompare(b.path, 'de')
		);
	const moved = sourceRows
		.filter((s) => {
			const own = mapped.filter((m) => m.sourceId === s.id);
			return own.length > 0 && own.every((m) => m.phase === 'cutover' || m.phase === 'done');
		})
		.map((s) => ({ sourceId: s.id, sourceName: s.name }));
	return { folders: list, files: list.reduce((n, r) => n + r.files, 0), moved };
}
