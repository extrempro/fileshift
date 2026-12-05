/**
 * Nachprüfung für einen Bereich: Hat das Umbenennen und Kürzen auf dem Laufwerk gereicht?
 *
 * Geprüft werden nur Namen und Pfadlängen in den Ordnern des Bereichs. Dafür reicht es,
 * die Verzeichnisse zu lesen; Dateien werden nicht geöffnet. Alles andere (Größen,
 * Dateitypen, Rechte, Kennzahlen der Ordner) aktualisiert weiterhin der vollständige Scan.
 */
import { opendir } from 'node:fs/promises';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { forgetFindingStats } from '../finding-cache.ts';
import { within } from '../db/paths.ts';
import { getDb } from '../db/index.ts';
import { findings, jobs, mappings, sources } from '../db/schema.ts';
import { latestScanId, mappedPrefixes } from '../mappings.ts';
import { getSetting } from '../settings.ts';
import { scanPending } from './queue.ts';
import { isSafeRelPath, topRoots } from './recheck-paths.ts';
import {
	checkName,
	checkPathLength,
	excludedFileRule,
	isExcludedDir,
	mergeRules,
	type Hit,
	type MappedPrefix,
	type RuleConfig
} from './rules.ts';

/** Regeln, die sich allein aus Namen und Pfad ergeben. */
export const RECHECK_RULES = [
	'path_length',
	'local_path_length',
	'invalid_char',
	'leading_trailing_space',
	'reserved_name',
	'nfd_name'
];

/** Ein Bereich kann höchstens so oft neu prüfen lassen. */
export const RECHECK_INTERVAL_MS = 60 * 60 * 1000;

type FindingRow = typeof findings.$inferInsert;

/** Das tiefste Mapping am Ordner oder darüber. */
function mappedAbove(path: string, prefixes: Map<string, number>): MappedPrefix | null {
	let p = path;
	for (;;) {
		const own = prefixes.get(p);
		if (own !== undefined) return { path: p, prefixLength: own };
		const slash = p.lastIndexOf('/');
		if (slash < 0) break;
		p = p.slice(0, slash);
	}
	const top = prefixes.get('');
	return top !== undefined ? { path: '', prefixLength: top } : null;
}

interface WalkCtx {
	cfg: RuleConfig;
	prefixes: Map<string, number>;
	hits: { path: string; hit: Hit }[];
	entries: number;
	touch: () => Promise<void>;
}

/** Wie der Scan, aber nur Namen und Pfadlängen. */
async function walkNames(
	ctx: WalkCtx,
	abs: string,
	rel: string,
	depth: number,
	inherited: MappedPrefix | null
) {
	const own = ctx.prefixes.get(rel);
	const mapped = own !== undefined ? { path: rel, prefixLength: own } : inherited;
	const subdirs: string[] = [];
	let count = 0;
	try {
		const dir = await opendir(abs);
		for await (const entry of dir) {
			count++;
			const path = rel ? `${rel}/${entry.name}` : entry.name;
			if (entry.isDirectory()) {
				if (!isExcludedDir(entry.name)) subdirs.push(entry.name);
				continue;
			}
			if (!entry.isFile() || excludedFileRule(entry.name, ctx.cfg)) continue;
			ctx.entries++;
			for (const hit of [
				...checkName(entry.name, { isDir: false, depth: depth + 1 }),
				...checkPathLength(path, ctx.cfg, mapped)
			]) {
				ctx.hits.push({ path, hit });
			}
		}
	} catch {
		// Nicht lesbar: Das meldet der vollständige Scan, hier bleibt der Stand unverändert
		return;
	}
	for (const name of subdirs) {
		const path = rel ? `${rel}/${name}` : name;
		for (const hit of checkName(name, { isDir: true, depth: depth + 1 })) {
			ctx.hits.push({ path, hit });
		}
		await walkNames(ctx, `${abs}/${name}`, path, depth + 1, mapped);
	}
	if (count === 0 && rel) {
		for (const hit of checkPathLength(rel, ctx.cfg, mapped)) ctx.hits.push({ path: rel, hit });
	}
	ctx.entries++;
	await ctx.touch();
}

const under = (root: string) => (root === '' ? sql`true` : within('finding', root));

export interface RecheckResult {
	/** Geprüfte Dateien und Ordner */
	entries: number;
	/** Offene Funde zu Namen und Pfadlänge vorher und nachher */
	before: number;
	after: number;
}

/** Prüft die Ordner eines Bereichs neu und ersetzt dessen offene Funde zu Namen und Pfadlänge. */
export async function recheckArea(
	areaId: string,
	opts: { touch?: () => Promise<void> } = {}
): Promise<RecheckResult> {
	const db = getDb();
	const scanId = await latestScanId();
	if (!scanId) throw new Error('Es gibt noch keinen Scan');
	const cfg = mergeRules(await getSetting<unknown>('scan.rules', null));
	const prefixes = await mappedPrefixes();
	const rows = await db
		.select({
			sourceId: mappings.sourceId,
			sourcePath: mappings.sourcePath,
			containerPath: sources.containerPath
		})
		.from(mappings)
		.innerJoin(sources, eq(sources.id, mappings.sourceId))
		.where(and(eq(mappings.areaId, areaId), eq(sources.active, true)));

	const bySource = new Map<string, { containerPath: string; paths: string[] }>();
	for (const r of rows) {
		if (!isSafeRelPath(r.sourcePath)) continue;
		const s = bySource.get(r.sourceId) ?? { containerPath: r.containerPath, paths: [] };
		s.paths.push(r.sourcePath);
		bySource.set(r.sourceId, s);
	}

	let lastTouch = Date.now();
	const touch = async () => {
		if (opts.touch && Date.now() - lastTouch > 60_000) {
			lastTouch = Date.now();
			await opts.touch();
		}
	};

	const result: RecheckResult = { entries: 0, before: 0, after: 0 };
	for (const [sourceId, s] of bySource) {
		const own = prefixes.get(sourceId) ?? new Map<string, number>();
		for (const root of topRoots(s.paths)) {
			const ctx: WalkCtx = { cfg, prefixes: own, hits: [], entries: 0, touch };
			const depth = root ? root.split('/').length : 0;
			const name = root.slice(root.lastIndexOf('/') + 1);
			if (root) {
				for (const hit of checkName(name, { isDir: true, depth })) {
					ctx.hits.push({ path: root, hit });
				}
			}
			const parent = root.includes('/') ? root.slice(0, root.lastIndexOf('/')) : '';
			await walkNames(
				ctx,
				root ? `${s.containerPath}/${root}` : s.containerPath,
				root,
				depth,
				root ? mappedAbove(parent, own) : null
			);
			result.entries += ctx.entries;

			const scope = and(
				eq(findings.scanId, scanId),
				eq(findings.sourceId, sourceId),
				inArray(findings.rule, RECHECK_RULES),
				under(root)
			);
			await db.transaction(async (tx) => {
				// Anerkannte Ausnahmen bleiben stehen und werden nicht doppelt gemeldet
				const kept = await tx
					.select({ path: findings.path, rule: findings.rule })
					.from(findings)
					.where(and(scope, sql`"finding"."status" <> 'open'`));
				const keep = new Set(kept.map((k) => `${k.rule}\u0000${k.path}`));
				const removed = await tx
					.delete(findings)
					.where(and(scope, eq(findings.status, 'open')))
					.returning({ id: findings.id });
				result.before += removed.length;
				const fresh: FindingRow[] = ctx.hits
					.filter((h) => !keep.has(`${h.hit.rule}\u0000${h.path}`))
					.map((h) => ({
						scanId,
						sourceId,
						path: h.path,
						rule: h.hit.rule,
						severity: h.hit.severity,
						details: h.hit.details ?? {}
					}));
				for (let i = 0; i < fresh.length; i += 1000) {
					await tx.insert(findings).values(fresh.slice(i, i + 1000));
				}
				result.after += fresh.length;
			});
		}
	}
	// Die Zahlen über Funde haben sich geändert
	forgetFindingStats();
	return result;
}

export interface RecheckState {
	state: 'idle' | 'queued' | 'running';
	/** Ende der letzten Nachprüfung */
	lastAt: Date | null;
	/** Ist die letzte Nachprüfung fehlgeschlagen? */
	failed: boolean;
	/** Ab wann wieder eine möglich ist; null = sofort */
	nextAt: Date | null;
	/** Läuft oder wartet gerade ein vollständiger Scan? */
	scanPending: boolean;
}

/** Stand der Nachprüfung eines Bereichs. */
export async function recheckState(areaId: string, now = new Date()): Promise<RecheckState> {
	const [last] = await getDb()
		.select({ status: jobs.status, createdAt: jobs.createdAt, finishedAt: jobs.finishedAt })
		.from(jobs)
		.where(and(eq(jobs.type, 'recheck'), sql`${jobs.payload}->>'areaId' = ${areaId}`))
		.orderBy(desc(jobs.createdAt))
		.limit(1);
	const pending = await scanPending();
	if (!last)
		return { state: 'idle', lastAt: null, failed: false, nextAt: null, scanPending: pending };
	const next = new Date(last.createdAt.getTime() + RECHECK_INTERVAL_MS);
	return {
		state: last.status === 'queued' ? 'queued' : last.status === 'running' ? 'running' : 'idle',
		lastAt: last.status === 'done' ? last.finishedAt : null,
		failed: last.status === 'failed',
		nextAt: next > now ? next : null,
		scanPending: pending
	};
}

/**
 * Reiht eine Nachprüfung ein. Nicht, solange ein vollständiger Scan läuft (der prüft
 * ohnehin alles) und höchstens einmal je Stunde und Bereich.
 */
export async function requestRecheck(
	areaId: string,
	accountId: string,
	now = new Date()
): Promise<'queued' | 'already' | 'scan' | 'wait'> {
	const db = getDb();
	if (await scanPending()) return 'scan';
	const since = new Date(now.getTime() - RECHECK_INTERVAL_MS);
	const [recent] = await db
		.select({ status: jobs.status })
		.from(jobs)
		.where(
			and(
				eq(jobs.type, 'recheck'),
				sql`${jobs.payload}->>'areaId' = ${areaId}`,
				gte(jobs.createdAt, since)
			)
		)
		.orderBy(desc(jobs.createdAt))
		.limit(1);
	if (recent) return ['queued', 'running'].includes(recent.status) ? 'already' : 'wait';
	await db.insert(jobs).values({ type: 'recheck', payload: { areaId }, createdBy: accountId });
	return 'queued';
}
