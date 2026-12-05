/**
 * Scanner (docs/spec.md, Abschnitt 6): läuft über alle aktiven Quellen,
 * speichert Ordner und Dateien, wendet die Prüfregeln an und vergleicht mit
 * dem vorherigen Scan. Liest nur, schreibt nie in die Quellen.
 */
import type { Dirent } from 'node:fs';
import { lstat, opendir } from 'node:fs/promises';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { getDb } from '../db/index.ts';
import { files, findings, folders, scans, sources } from '../db/schema.ts';
import { getSetting } from '../settings.ts';
import { checkExcelLinks, type ExcelStats } from './excel.ts';
import {
	checkFile,
	checkName,
	checkPathLength,
	excludedFileRule,
	isExcludedDir,
	mergeRules,
	type Hit,
	type MappedPrefix,
	type RuleConfig
} from './rules.ts';
import { mappedPrefixes } from '../mappings.ts';

const BATCH = 1000;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

type FileRow = typeof files.$inferInsert;
type FolderRow = typeof folders.$inferInsert;
type FindingRow = typeof findings.$inferInsert;

/** Sammelt Zeilen und schreibt sie in Blöcken. */
class Batcher<T> {
	private rows: T[] = [];
	private readonly flushFn: (rows: T[]) => Promise<unknown>;
	constructor(flushFn: (rows: T[]) => Promise<unknown>) {
		this.flushFn = flushFn;
	}
	async add(row: T) {
		this.rows.push(row);
		if (this.rows.length >= BATCH) await this.flush();
	}
	async flush() {
		if (this.rows.length === 0) return;
		const rows = this.rows;
		this.rows = [];
		await this.flushFn(rows);
	}
}

interface Totals {
	files: number;
	folders: number;
	bytes: bigint;
	lastModified: number;
	old2y: number;
	old5y: number;
	old3y: number;
	/** Länge des längsten Pfads unterhalb (relativ zur Quelle) */
	maxPathLen: number;
}

export interface ScanStats {
	files: number;
	folders: number;
	bytes: string;
	blocker: number;
	warning: number;
	excluded: number;
	changes: { added: number; changed: number; deleted: number; moved: number } | null;
	excel: ExcelStats;
}

/** Zwischenstand eines laufenden Scans (steht während des Laufs in scan.stats.progress). */
export interface ScanProgress {
	phase: 'walk' | 'excel' | 'compare' | 'acl' | 'principals';
	files?: number;
	folders?: number;
	done?: number;
	total?: number;
}

export type ProgressFn = (p: ScanProgress, force?: boolean) => Promise<void>;

export interface ScanOptions {
	/** Wird regelmäßig aufgerufen, damit der Auftrag nicht als hängend gilt. */
	touch?: () => Promise<void>;
	now?: Date;
	/**
	 * Wird nach dem Durchlauf aufgerufen (Berechtigungen lesen, Kennungen auflösen).
	 * Das Ergebnis landet in den Kennzahlen; ein Fehler bricht den Scan nicht ab.
	 */
	afterWalk?: (
		scanId: string,
		touch: () => Promise<void>,
		progress: ProgressFn
	) => Promise<Record<string, unknown>>;
}

interface Ctx {
	scanId: string;
	sourceId: string;
	cfg: RuleConfig;
	now: number;
	fileBatch: Batcher<FileRow>;
	folderBatch: Batcher<FolderRow>;
	findingBatch: Batcher<FindingRow>;
	counts: Record<string, number>;
	/** Bisher erfasste Dateien und Ordner über alle Quellen */
	seen: { files: number; folders: number };
	/** Mappings dieser Quelle: Quellordner → Länge des Ziel-Präfix */
	mappings: Map<string, number>;
	touch: () => Promise<void>;
	progress: ProgressFn;
}

async function addHits(ctx: Ctx, path: string, hits: Hit[]) {
	for (const hit of hits) {
		ctx.counts[hit.severity] = (ctx.counts[hit.severity] ?? 0) + Number(hit.details?.count ?? 1);
		await ctx.findingBatch.add({
			scanId: ctx.scanId,
			sourceId: ctx.sourceId,
			path,
			rule: hit.rule,
			severity: hit.severity,
			details: hit.details ?? {}
		});
	}
}

const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);

async function walk(
	ctx: Ctx,
	absPath: string,
	relPath: string,
	depth: number,
	inherited: MappedPrefix | null = null
): Promise<Totals> {
	const totals: Totals = {
		files: 0,
		folders: 0,
		bytes: 0n,
		lastModified: 0,
		old2y: 0,
		old5y: 0,
		old3y: 0,
		maxPathLen: relPath.length
	};
	// Das tiefste Mapping gilt: ein eigenes für diesen Ordner, sonst das geerbte
	const own = ctx.mappings.get(relPath);
	const mapped: MappedPrefix | null =
		own !== undefined ? { path: relPath, prefixLength: own } : inherited;
	let filesDirect = 0;
	let entriesCount = 0;
	let readable = true;
	let inode: bigint | null = null;
	const excludedHere: Record<string, number> = {};
	const subdirs: Dirent[] = [];

	try {
		inode = (await lstat(absPath, { bigint: true })).ino;
		const dir = await opendir(absPath);
		for await (const entry of dir) {
			entriesCount++;
			const rel = join(relPath, entry.name);
			if (entry.isDirectory()) {
				if (isExcludedDir(entry.name)) {
					await addHits(ctx, rel, [{ rule: 'excluded_system_dir', severity: 'excluded' }]);
				} else {
					subdirs.push(entry);
				}
				continue;
			}
			if (!entry.isFile()) continue; // Symlinks, Sockets usw. werden nicht verfolgt
			const excluded = excludedFileRule(entry.name, ctx.cfg);
			if (excluded) {
				excludedHere[excluded] = (excludedHere[excluded] ?? 0) + 1;
				continue;
			}
			let stat;
			try {
				stat = await lstat(`${absPath}/${entry.name}`, { bigint: true });
			} catch {
				await addHits(ctx, rel, [{ rule: 'unreadable', severity: 'blocker' }]);
				continue;
			}
			const mtime = Number(stat.mtimeMs);
			filesDirect++;
			ctx.seen.files++;
			totals.files++;
			totals.bytes += stat.size;
			if (mtime > totals.lastModified) totals.lastModified = mtime;
			if (ctx.now - mtime > 2 * YEAR_MS) totals.old2y++;
			if (ctx.now - mtime > 3 * YEAR_MS) totals.old3y++;
			if (ctx.now - mtime > 5 * YEAR_MS) totals.old5y++;
			await ctx.fileBatch.add({
				scanId: ctx.scanId,
				sourceId: ctx.sourceId,
				path: rel,
				inode: stat.ino,
				bytes: stat.size,
				modifiedAt: new Date(mtime)
			});
			if (rel.length > totals.maxPathLen) totals.maxPathLen = rel.length;
			await addHits(
				ctx,
				rel,
				checkFile(entry.name, rel, Number(stat.size), depth + 1, ctx.cfg, mapped)
			);
		}
	} catch {
		readable = false;
		await addHits(ctx, relPath, [{ rule: 'unreadable', severity: 'blocker' }]);
	}

	// Ausgeschlossene Dateien je Ordner und Regel zusammenfassen
	for (const [rule, count] of Object.entries(excludedHere)) {
		await addHits(ctx, relPath, [{ rule, severity: 'excluded', details: { count } }]);
	}

	for (const entry of subdirs) {
		const rel = join(relPath, entry.name);
		await addHits(ctx, rel, checkName(entry.name, { isDir: true, depth: depth + 1 }));
		const sub = await walk(ctx, `${absPath}/${entry.name}`, rel, depth + 1, mapped);
		if (sub.maxPathLen > totals.maxPathLen) totals.maxPathLen = sub.maxPathLen;
		totals.files += sub.files;
		totals.folders += sub.folders + 1;
		totals.bytes += sub.bytes;
		totals.old2y += sub.old2y;
		totals.old5y += sub.old5y;
		totals.old3y += sub.old3y;
		if (sub.lastModified > totals.lastModified) totals.lastModified = sub.lastModified;
	}

	// Leere Ordner haben keine Datei, an der die Pfadlänge auffallen würde
	if (readable && entriesCount === 0 && relPath) {
		await addHits(ctx, relPath, checkPathLength(relPath, ctx.cfg, mapped));
	}

	await ctx.folderBatch.add({
		scanId: ctx.scanId,
		sourceId: ctx.sourceId,
		path: relPath,
		inode,
		depth,
		filesDirect,
		filesTotal: totals.files,
		foldersTotal: totals.folders,
		bytesTotal: totals.bytes,
		lastModifiedAt: totals.lastModified ? new Date(totals.lastModified) : null,
		inactiveShare2y: totals.files ? Math.round((totals.old2y / totals.files) * 100) : null,
		inactiveShare3y: totals.files ? Math.round((totals.old3y / totals.files) * 100) : null,
		inactiveShare5y: totals.files ? Math.round((totals.old5y / totals.files) * 100) : null,
		maxPathLen: totals.maxPathLen,
		readable
	});
	ctx.seen.folders++;
	await ctx.touch();
	await ctx.progress({ phase: 'walk', files: ctx.seen.files, folders: ctx.seen.folders });
	return totals;
}

/** Vergleich mit dem vorherigen Scan: neu, geändert, gelöscht, umbenannt/verschoben. */
async function compare(scanId: string, prevId: string) {
	const db = getDb();
	const one = async (q: ReturnType<typeof sql>) => Number((await db.execute(q))[0]?.n ?? 0);
	const added = await one(sql`
		select count(*) as n from file c where c.scan_id = ${scanId}
		and not exists (select 1 from file p where p.scan_id = ${prevId} and p.source_id = c.source_id and p.path = c.path)
		and not exists (select 1 from file p where p.scan_id = ${prevId} and p.source_id = c.source_id and p.inode = c.inode)`);
	const moved = await one(sql`
		select count(*) as n from file c where c.scan_id = ${scanId}
		and not exists (select 1 from file p where p.scan_id = ${prevId} and p.source_id = c.source_id and p.path = c.path)
		and exists (select 1 from file p where p.scan_id = ${prevId} and p.source_id = c.source_id and p.inode = c.inode)`);
	const deleted = await one(sql`
		select count(*) as n from file p where p.scan_id = ${prevId}
		and not exists (select 1 from file c where c.scan_id = ${scanId} and c.source_id = p.source_id and c.path = p.path)
		and not exists (select 1 from file c where c.scan_id = ${scanId} and c.source_id = p.source_id and c.inode = p.inode)`);
	const changed = await one(sql`
		select count(*) as n from file c join file p
		on p.scan_id = ${prevId} and p.source_id = c.source_id and p.path = c.path
		where c.scan_id = ${scanId} and (p.bytes <> c.bytes or p.modified_at is distinct from c.modified_at)`);
	return { added, changed, deleted, moved };
}

/** Ausnahmen des vorherigen Scans auf gleiche Funde (Quelle, Pfad, Regel) übertragen. */
async function carryOverExceptions(scanId: string, prevId: string) {
	await getDb().execute(sql`
		update finding c set status = 'exception', exception_reason = p.exception_reason, exception_by = p.exception_by
		from finding p
		where c.scan_id = ${scanId} and p.scan_id = ${prevId} and p.status = 'exception'
		and p.source_id = c.source_id and p.path = c.path and p.rule = c.rule`);
}

/** Führt einen vollständigen Scan aus und gibt dessen ID zurück. */
export async function runScan(opts: ScanOptions = {}): Promise<string> {
	const db = getDb();
	const active = await db.select().from(sources).where(eq(sources.active, true));
	if (active.length === 0) throw new Error('Keine aktive Quelle eingerichtet');
	const cfg = mergeRules(await getSetting<unknown>('scan.rules', null));
	const [prev] = await db
		.select({ id: scans.id })
		.from(scans)
		.where(eq(scans.status, 'done'))
		.orderBy(desc(scans.startedAt))
		.limit(1);
	// Ein früherer Lauf, der nicht zu Ende kam (z. B. Neustart des Workers), gilt als abgebrochen
	await db
		.update(scans)
		.set({ status: 'failed', finishedAt: new Date(), error: 'Abgebrochen (Neustart)' })
		.where(eq(scans.status, 'running'));
	const [scan] = await db.insert(scans).values({}).returning({ id: scans.id });

	let lastTouch = Date.now();
	const touch = async () => {
		if (opts.touch && Date.now() - lastTouch > 60_000) {
			lastTouch = Date.now();
			await opts.touch();
		}
	};

	let lastProgress = 0;
	const progress: ProgressFn = async (p, force = false) => {
		if (!force && Date.now() - lastProgress < 3000) return;
		lastProgress = Date.now();
		await db
			.update(scans)
			.set({ stats: { progress: p } })
			.where(eq(scans.id, scan.id));
	};

	try {
		const counts: Record<string, number> = {};
		const seen = { files: 0, folders: 0 };
		const prefixes = await mappedPrefixes();
		const sum = { files: 0, folders: 0, bytes: 0n };
		for (const source of active) {
			const ctx: Ctx = {
				scanId: scan.id,
				sourceId: source.id,
				cfg,
				now: (opts.now ?? new Date()).getTime(),
				fileBatch: new Batcher<FileRow>((rows) => db.insert(files).values(rows)),
				folderBatch: new Batcher<FolderRow>((rows) => db.insert(folders).values(rows)),
				findingBatch: new Batcher<FindingRow>((rows) => db.insert(findings).values(rows)),
				counts,
				seen,
				mappings: prefixes.get(source.id) ?? new Map(),
				touch,
				progress
			};
			const totals = await walk(ctx, source.containerPath, '', 0);
			await ctx.fileBatch.flush();
			await ctx.folderBatch.flush();
			await ctx.findingBatch.flush();
			sum.files += totals.files;
			sum.folders += totals.folders;
			sum.bytes += totals.bytes;
		}

		// Excel-Verknüpfungen auf Laufwerkspfade (nur neue oder geänderte Arbeitsmappen)
		const excel = await checkExcelLinks(
			scan.id,
			prev?.id ?? null,
			new Map(active.map((a) => [a.id, a.containerPath])),
			touch,
			(done, total) => progress({ phase: 'excel', done, total }, done === 0)
		);
		counts.warning = (counts.warning ?? 0) + excel.withLinks + excel.carriedOver;

		await progress({ phase: 'compare' }, true);
		const stats: ScanStats = {
			files: sum.files,
			folders: sum.folders,
			bytes: sum.bytes.toString(),
			blocker: counts.blocker ?? 0,
			warning: counts.warning ?? 0,
			excluded: counts.excluded ?? 0,
			changes: prev ? await compare(scan.id, prev.id) : null,
			excel
		};
		if (prev) await carryOverExceptions(scan.id, prev.id);
		let extra: Record<string, unknown> = {};
		if (opts.afterWalk) {
			try {
				extra = await opts.afterWalk(scan.id, touch, progress);
			} catch (err) {
				extra = {
					permissionsError: (err instanceof Error ? err.message : String(err)).slice(0, 500)
				};
			}
		}
		await db
			.update(scans)
			.set({ status: 'done', finishedAt: new Date(), stats: { ...stats, ...extra } })
			.where(eq(scans.id, scan.id));

		// Vollständig gehalten wird nur der aktuelle Stand; ältere Scans behalten ihre Kennzahlen.
		const old = ne(files.scanId, scan.id);
		await db.delete(files).where(old);
		await db.delete(folders).where(ne(folders.scanId, scan.id));
		await db.delete(findings).where(ne(findings.scanId, scan.id));
		// Ein Scan ersetzt Millionen Zeilen. Ohne das hier arbeitet die Datenbank mit veralteter
		// Statistik und liest die gelöschten Zeilen weiter mit; die Seiten werden dann langsam.
		try {
			await db.execute(sql`vacuum (analyze) "file"`);
			await db.execute(sql`vacuum (analyze) "folder"`);
			await db.execute(sql`vacuum (analyze) "finding"`);
		} catch {
			// nur Pflege: Ein Fehler hier macht den Scan nicht ungültig
		}
		return scan.id;
	} catch (err) {
		const message = (err instanceof Error ? err.message : String(err)).slice(0, 2000);
		await db.delete(files).where(eq(files.scanId, scan.id));
		await db.delete(folders).where(eq(folders.scanId, scan.id));
		await db.delete(findings).where(eq(findings.scanId, scan.id));
		await db
			.update(scans)
			.set({ status: 'failed', finishedAt: new Date(), error: message })
			.where(and(eq(scans.id, scan.id)));
		throw err;
	}
}
