/**
 * Export für Migration Manager merken und am Tag des Umzugs mit dem Stand von heute vergleichen
 * (docs/spec.md, „Export für Migration Manager“).
 */
import { and, between, desc, eq, inArray, sql } from 'drizzle-orm';
import {
	diffExport,
	parseSnapshotRows,
	type ExportDiff,
	type SnapshotRow
} from '../export-diff.ts';
import { isBelow } from '../setup.ts';
import { getDb } from './db/index.ts';
import { exportSnapshots, folders, mappings, scans, sources, writeLocks } from './db/schema.ts';
import { areaExport, type AreaExport } from './export-plan.ts';
import { latestScanId } from './mappings.ts';

/** So viele neue Ordner ohne Bereich zeigt der Vergleich höchstens. */
export const NEW_FOLDERS_SHOWN = 30;

/** Die Zeilen eines Exports, so wie sie gemerkt werden. */
export function snapshotRowsOf(plan: AreaExport): SnapshotRow[] {
	return plan.rows.map((r) => ({
		source: r.source,
		site: r.site,
		library: plan.library,
		folder: r.folder,
		sourceName: r.sourceName,
		sourcePath: r.sourcePath
	}));
}

/** Merkt sich, was gerade heruntergeladen wurde. */
export async function rememberExport(
	areaId: string,
	rows: SnapshotRow[],
	kind: 'full' | 'delta',
	actor: string
) {
	await getDb()
		.insert(exportSnapshots)
		.values({ areaId, rows, kind, scanId: await latestScanId(), createdBy: actor });
}

/** Wann die Bereiche zuletzt exportiert wurden (eine Abfrage für alle). */
export async function lastExports(areaIds: string[]): Promise<Map<string, Date>> {
	if (areaIds.length === 0) return new Map();
	const rows = await getDb()
		.select({ areaId: exportSnapshots.areaId, at: sql<Date>`max(${exportSnapshots.createdAt})` })
		.from(exportSnapshots)
		.where(inArray(exportSnapshots.areaId, areaIds))
		.groupBy(exportSnapshots.areaId);
	return new Map(rows.map((r) => [r.areaId, new Date(r.at)]));
}

/** Wie oft der Bereich schon exportiert wurde (ganze Listen und Zusatzlisten). */
export async function exportCount(areaId: string): Promise<number> {
	const [row] = await getDb()
		.select({ n: sql<number>`count(*)::int` })
		.from(exportSnapshots)
		.where(eq(exportSnapshots.areaId, areaId));
	return row?.n ?? 0;
}

/**
 * Dateiname für Migration Manager: Bereich, Tag und laufende Nummer, damit eine alte Datei im
 * Download-Ordner auffällt; die Zusatzliste trägt „zusatz“ im Namen.
 */
export function exportFileName(area: string, n: number, kind: 'full' | 'delta', now = new Date()) {
	const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
	const name = area.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60);
	return `migration-manager-${name}-${day}-${n}${kind === 'delta' ? '-zusatz' : ''}.csv`;
}

/** Der zuletzt gemerkte Export eines Bereichs; null, wenn es noch keinen gibt. */
export async function latestSnapshot(areaId: string) {
	const [row] = await getDb()
		.select()
		.from(exportSnapshots)
		.where(eq(exportSnapshots.areaId, areaId))
		.orderBy(desc(exportSnapshots.createdAt))
		.limit(1);
	if (!row) return null;
	return {
		createdAt: row.createdAt,
		kind: row.kind as 'full' | 'delta',
		scanId: row.scanId,
		rows: parseSnapshotRows(row.rows)
	};
}

export interface NewFolder {
	sourceName: string;
	path: string;
}

/**
 * Ordner, die seit dem Scan des Exports neu sind und unter keiner Zeile liegen: Sie zögen nicht
 * mit um. Gesucht wird in den Laufwerken des Bereichs bis zur Tiefe seiner Zeilen; je Fund nur der
 * oberste neue Ordner.
 */
async function newFoldersSince(
	areaId: string,
	oldScanId: string,
	newScanId: string
): Promise<{ list: NewFolder[]; more: boolean }> {
	const db = getDb();
	const all = await db
		.select({ areaId: mappings.areaId, sourceId: mappings.sourceId, path: mappings.sourcePath })
		.from(mappings);
	const own = all.filter((m) => m.areaId === areaId);
	if (own.length === 0) return { list: [], more: false };
	const sourceIds = [...new Set(own.map((m) => m.sourceId))];
	const depth = Math.max(...own.map((m) => m.path.split('/').length));
	const LIMIT = 500;
	const rows = await db
		.select({ sourceId: folders.sourceId, path: folders.path })
		.from(folders)
		.where(
			and(
				eq(folders.scanId, newScanId),
				inArray(folders.sourceId, sourceIds),
				between(folders.depth, 1, depth),
				sql`not exists (select 1 from ${folders} o where o.scan_id = ${oldScanId} and o.source_id = ${folders.sourceId} and o.path = ${folders.path})`
			)
		)
		.orderBy(folders.path)
		.limit(LIMIT);
	const covered = (sourceId: string, path: string) =>
		all.some((m) => m.sourceId === sourceId && (m.path === path || isBelow(path, m.path)));
	const fresh = rows.filter((r) => !covered(r.sourceId, r.path));
	const top = fresh.filter(
		(r) => !fresh.some((o) => o !== r && o.sourceId === r.sourceId && isBelow(r.path, o.path))
	);
	const names = new Map(
		(
			await db
				.select({ id: sources.id, name: sources.name })
				.from(sources)
				.where(inArray(sources.id, sourceIds))
		).map((s) => [s.id, s.name])
	);
	return {
		list: top
			.slice(0, NEW_FOLDERS_SHOWN)
			.map((r) => ({ sourceName: names.get(r.sourceId) ?? '', path: r.path })),
		more: top.length > NEW_FOLDERS_SHOWN || rows.length === LIMIT
	};
}

export interface ExportChanges {
	snapshot: { createdAt: Date; kind: 'full' | 'delta' } | null;
	diff: ExportDiff;
	newFolders: NewFolder[];
	moreNewFolders: boolean;
	/** Der letzte Scan, mit dem verglichen wird */
	scan: { finishedAt: Date | null } | null;
	/** Der Schreibschutz steht, aber kein Scan ist danach fertig geworden */
	scanBeforeLock: boolean;
	/** Die Zusatzliste lässt sich herunterladen */
	deltaReady: boolean;
}

/** Was hat sich seit dem letzten Export des Bereichs geändert? null, wenn es den Bereich nicht gibt. */
export async function exportChanges(
	areaId: string,
	plan?: AreaExport | null
): Promise<ExportChanges | null> {
	const p = plan === undefined ? await areaExport(areaId) : plan;
	if (!p) return null;
	const db = getDb();
	const [snapshot, scanId, [lock]] = await Promise.all([
		latestSnapshot(areaId),
		latestScanId(),
		db
			.select({ lockedAt: writeLocks.lockedAt })
			.from(writeLocks)
			.where(eq(writeLocks.areaId, areaId))
			.limit(1)
	]);
	const [scan] = scanId
		? await db.select({ finishedAt: scans.finishedAt }).from(scans).where(eq(scans.id, scanId))
		: [];
	const empty = { added: [], changed: [], removed: [] };
	const diff = snapshot ? diffExport(snapshot.rows, snapshotRowsOf(p)) : empty;
	const fresh =
		snapshot?.scanId && scanId && snapshot.scanId !== scanId
			? await newFoldersSince(areaId, snapshot.scanId, scanId)
			: { list: [], more: false };
	const lockedAt = lock?.lockedAt ?? null;
	return {
		snapshot: snapshot ? { createdAt: snapshot.createdAt, kind: snapshot.kind } : null,
		diff,
		newFolders: fresh.list,
		moreNewFolders: fresh.more,
		scan: scan ? { finishedAt: scan.finishedAt } : null,
		scanBeforeLock:
			!!lockedAt && (!scan?.finishedAt || scan.finishedAt.getTime() < lockedAt.getTime()),
		deltaReady: !!snapshot && p.ready && diff.added.length + diff.changed.length > 0
	};
}
