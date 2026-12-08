/**
 * Dateiliste von der ersten Kopie (docs/spec.md, „Ruhephasen-Verstöße und Bereinigung“).
 * Beim ersten Herunterladen der Liste für Migration Manager hält fileshift fest, welche Ordner
 * und Dateien der Bereich laut Scan hat. Was danach in der Quelle fehlt, wurde gelöscht,
 * umbenannt oder verschoben; Migration Manager lässt es am Ziel liegen. Die Nacharbeit am Ziel
 * entfernt es dort (cleanup.ts).
 */
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { isUnder } from '../migration-csv.ts';
import { getDb } from './db/index.ts';
import {
	baselineEntries,
	copyBaselines,
	exportSnapshots,
	folders,
	mappings,
	scans
} from './db/schema.ts';
import { within } from './db/paths.ts';

/** So alt darf der Scan beim ersten Export höchstens sein. */
export const BASELINE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Mehr Einträge zeigt die Nacharbeit nicht auf einmal; der Rest kommt nach dem Entfernen. */
export const BASELINE_LIMIT = 20_000;

export interface Baseline {
	areaId: string;
	scanId: string | null;
	scannedAt: Date | null;
	lastScanId: string | null;
	lastScannedAt: Date | null;
	entries: number;
	createdAt: Date;
}

export async function baselineOf(areaId: string): Promise<Baseline | null> {
	const [row] = await getDb()
		.select()
		.from(copyBaselines)
		.where(eq(copyBaselines.areaId, areaId))
		.limit(1);
	return row ?? null;
}

/** Der letzte fertige Scan, mit Ende. */
export async function lastDoneScan(): Promise<{ id: string; finishedAt: Date | null } | null> {
	const [row] = await getDb()
		.select({ id: scans.id, finishedAt: scans.finishedAt })
		.from(scans)
		.where(eq(scans.status, 'done'))
		.orderBy(desc(scans.startedAt))
		.limit(1);
	return row ?? null;
}

/**
 * Warum der erste Export noch nicht geht: Ohne Dateiliste braucht er einen Scan, der höchstens
 * einen Tag alt ist, sonst fehlen später, was dazwischen entstanden und wieder verschwunden ist.
 * null, wenn es geht.
 */
export function freshScanProblem(
	baseline: Baseline | null,
	scan: { finishedAt: Date | null } | null,
	now = new Date()
): string | null {
	if (baseline) return null;
	if (!scan?.finishedAt) return 'Es gibt noch keinen fertigen Scan.';
	if (now.getTime() - new Date(scan.finishedAt).getTime() <= BASELINE_MAX_AGE_MS) return null;
	return `Der letzte Scan ist vom ${new Date(scan.finishedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}. Für den ersten Export darf er höchstens einen Tag alt sein, damit fileshift die Dateiliste von der ersten Kopie festhalten kann. Starte vorher einen Scan im Prüfbericht.`;
}

/** Zeilen des Bereichs, die nach Teams oder ins Archiv kopiert werden. */
async function copiedRows(areaId: string) {
	return getDb()
		.select({ sourceId: mappings.sourceId, sourcePath: mappings.sourcePath })
		.from(mappings)
		.where(and(eq(mappings.areaId, areaId), ne(mappings.targetKind, 'nas')));
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

/**
 * Übernimmt alle Ordner und Dateien unter den Zeilen aus einem Scan in die Liste (was schon drin
 * ist, bleibt) und zählt neu. In der Datenbank kopiert, nicht über die Anwendung, weil es
 * Millionen Zeilen sein können.
 */
async function mergeScan(
	tx: Tx,
	areaId: string,
	scan: { id: string; finishedAt: Date | null },
	own: { sourceId: string; sourcePath: string }[]
) {
	const scope = (table: 'folder' | 'file') =>
		sql.join(
			own.map(
				(m) =>
					sql`(${sql.raw(`"${table}"."source_id"`)} = ${m.sourceId} and ${within(table, m.sourcePath)})`
			),
			sql` or `
		);
	await tx.execute(sql`
		insert into baseline_entry (area_id, source_id, path, is_folder, inode)
		select ${areaId}, "folder"."source_id", "folder"."path", true, "folder"."inode"
		from "folder" where "folder"."scan_id" = ${scan.id} and (${scope('folder')})
		on conflict do nothing`);
	await tx.execute(sql`
		insert into baseline_entry (area_id, source_id, path, is_folder, inode)
		select ${areaId}, "file"."source_id", "file"."path", false, "file"."inode"
		from "file" where "file"."scan_id" = ${scan.id} and (${scope('file')})
		on conflict do nothing`);
	const [n] = await tx
		.select({ n: sql<number>`count(*)::int` })
		.from(baselineEntries)
		.where(eq(baselineEntries.areaId, areaId));
	const [row] = await tx
		.update(copyBaselines)
		.set({ entries: n?.n ?? 0, lastScanId: scan.id, lastScannedAt: scan.finishedAt })
		.where(eq(copyBaselines.areaId, areaId))
		.returning();
	return row ?? null;
}

/**
 * Hält die Dateiliste fest, wenn es noch keine gibt: alle Ordner und Dateien unter den Zeilen
 * des Bereichs, die umziehen, aus dem letzten Scan. Gibt es schon eine, wird sie ergänzt.
 */
export async function takeBaseline(areaId: string): Promise<Baseline | null> {
	const existing = await baselineOf(areaId);
	if (existing) return (await extendBaseline(areaId)) ?? existing;
	const scan = await lastDoneScan();
	if (!scan) return null;
	const own = await copiedRows(areaId);
	if (own.length === 0) return null;
	return getDb().transaction(async (tx) => {
		// Zwei gleichzeitige Exporte: Nur der erste hält fest
		const [made] = await tx
			.insert(copyBaselines)
			.values({ areaId, scanId: scan.id, scannedAt: scan.finishedAt })
			.onConflictDoNothing()
			.returning();
		if (!made) return null;
		return mergeScan(tx, areaId, scan, own);
	});
}

/**
 * Ergänzt die Dateiliste um alles, was der letzte Scan unter den Zeilen des Bereichs kennt: neue
 * Zeilen (Zusatzliste) und Dateien, die seitdem entstanden sind und von weiteren Läufen kopiert
 * werden. Was einmal in der Liste stand, bleibt drin; fehlt es später in der Quelle, prüft die
 * Nacharbeit, ob es am Ziel liegt. null, wenn es keine Liste gibt oder nichts Neueres zu holen ist.
 */
export async function extendBaseline(areaId: string): Promise<Baseline | null> {
	const [existing, scan] = await Promise.all([baselineOf(areaId), lastDoneScan()]);
	if (!existing || !scan || scan.id === (existing.lastScanId ?? existing.scanId)) return null;
	const own = await copiedRows(areaId);
	if (own.length === 0) return null;
	return getDb().transaction((tx) => mergeScan(tx, areaId, scan, own));
}

/**
 * Hinweis, wenn zwischen dem Scan der Dateiliste und dem ersten Bericht aus Migration Manager
 * mehr als zwei Tage liegen: Was dazwischen entstand und vor dem nächsten Ergänzen wieder
 * verschwand, kennt die Liste nicht. null, wenn alles passt.
 */
export const BASELINE_GAP_MS = 2 * 24 * 60 * 60 * 1000;
export function baselineGap(baseline: Baseline | null, firstReportAt: Date | null): string | null {
	if (!baseline || !firstReportAt) return null;
	const last = baseline.lastScannedAt ?? baseline.scannedAt;
	if (!last) return null;
	const gap = new Date(firstReportAt).getTime() - new Date(last).getTime();
	if (gap <= BASELINE_GAP_MS) return null;
	const days = Math.floor(gap / (24 * 60 * 60 * 1000));
	return `Zwischen dem Scan der Dateiliste und dem ersten Bericht aus Migration Manager liegen ${days} Tage. Was in dieser Zeit entstand und danach gelöscht oder umbenannt wurde, kennt die Liste nicht und bleibt am Ziel liegen. Ergänze die Liste mit einem neuen Scan, damit wenigstens Späteres erfasst ist.`;
}

export interface BaselineChange {
	sourceId: string;
	path: string;
	isFolder: boolean;
	/** Wo dieselbe Datei (gleiche Inode) jetzt liegt; null = gelöscht */
	nowAt: string | null;
}

/**
 * Was seit der ersten Kopie in der Quelle fehlt. Nur oberste fehlende Ordner, keine Dateien
 * darin; nichts unter Ordnern, die der Scan nicht lesen konnte (dort wäre „fehlt“ nur geraten).
 */
export async function baselineChanges(
	areaId: string,
	scanId: string
): Promise<{ changes: BaselineChange[]; truncated: boolean }> {
	const db = getDb();
	const baseline = await baselineOf(areaId);
	if (!baseline || baseline.scanId === scanId) return { changes: [], truncated: false };
	const missing = (isFolder: boolean) => {
		const table = isFolder ? 'folder' : 'file';
		const t = sql.raw(`"${table}"`);
		return db.execute<{ source_id: string; path: string; now_at: string | null }>(sql`
			select b.source_id, b.path,
				(select n.path from ${t} n where n.scan_id = ${scanId} and n.source_id = b.source_id
					and b.inode is not null and n.inode = b.inode limit 1) as now_at
			from baseline_entry b
			where b.area_id = ${areaId} and b.is_folder = ${isFolder}
				and not exists (select 1 from ${t} c where c.scan_id = ${scanId}
					and c.source_id = b.source_id and c.path = b.path)
			order by b.source_id, b.path
			limit ${BASELINE_LIMIT + 1}`);
	};
	const [gone, goneFiles] = await Promise.all([missing(true), missing(false)]);
	const folderRows = [...gone];
	const fileRows = [...goneFiles];
	const truncated = folderRows.length > BASELINE_LIMIT || fileRows.length > BASELINE_LIMIT;
	const sourceIds = [...new Set([...folderRows, ...fileRows].map((r) => r.source_id))];
	const unreadable =
		sourceIds.length === 0
			? []
			: await db
					.select({ sourceId: folders.sourceId, path: folders.path })
					.from(folders)
					.where(
						and(
							eq(folders.scanId, scanId),
							inArray(folders.sourceId, sourceIds),
							eq(folders.readable, false)
						)
					);
	const blocked = (sourceId: string, path: string) =>
		unreadable.some((u) => u.sourceId === sourceId && isUnder(path, u.path));
	// Nur der oberste fehlende Ordner zählt; was darin lag, verschwindet mit ihm
	const topFolders: BaselineChange[] = [];
	for (const r of folderRows.slice(0, BASELINE_LIMIT)) {
		if (blocked(r.source_id, r.path)) continue;
		if (topFolders.some((f) => f.sourceId === r.source_id && isUnder(r.path, f.path))) continue;
		topFolders.push({ sourceId: r.source_id, path: r.path, isFolder: true, nowAt: r.now_at });
	}
	const files: BaselineChange[] = fileRows
		.slice(0, BASELINE_LIMIT)
		.filter(
			(r) =>
				!blocked(r.source_id, r.path) &&
				!topFolders.some((f) => f.sourceId === r.source_id && isUnder(r.path, f.path))
		)
		.map((r) => ({ sourceId: r.source_id, path: r.path, isFolder: false, nowAt: r.now_at }));
	return { changes: [...topFolders, ...files], truncated };
}

/**
 * Kann die IT am Ziel aufräumen, was seit der ersten Kopie gelöscht oder umbenannt wird? Ja,
 * wenn die Dateiliste da ist oder beim ersten Export noch entsteht.
 */
export async function cleanupPossible(areaId: string): Promise<boolean> {
	const [b, [e]] = await Promise.all([
		baselineOf(areaId),
		getDb()
			.select({ n: sql<number>`count(*)::int` })
			.from(exportSnapshots)
			.where(eq(exportSnapshots.areaId, areaId))
	]);
	return !!b || (e?.n ?? 0) === 0;
}

/** Nach dem Löschen der alten Ordner braucht es die Liste nicht mehr. */
export async function dropBaseline(areaId: string) {
	const db = getDb();
	await db.delete(baselineEntries).where(eq(baselineEntries.areaId, areaId));
	await db.delete(copyBaselines).where(eq(copyBaselines.areaId, areaId));
}
