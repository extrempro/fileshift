/**
 * Statistik über das ganze Projekt: Datenmenge nach Stand, Bereiche je Station, was entsteht,
 * Hindernisse, die größten Brocken, je Laufwerk und der Verlauf über die Tage.
 * Ausgewertet werden Ordner, Bereiche und Funde; es gibt keine Auswertung je Person.
 */
import { and, asc, eq, gte, sql } from 'drizzle-orm';
import { ruleInfo } from '../findings.ts';
import { dueText } from '../move.ts';
import { STATUS_WORDS } from '../stations.ts';
import { ownSizes, volumeStateOf, type TrendSample, type VolumeState } from '../stats.ts';
import { getDb } from './db/index.ts';
import { findings, folders, mappings, requests, sources, statSnapshots } from './db/schema.ts';
import { rememberFindingStat } from './finding-cache.ts';
import { latestScanId } from './mappings.ts';
import { listMoves } from './move.ts';
import { treeRoots } from './setup.ts';

const TOP = 5;
const zero = () => ({ bytes: 0n, files: 0 });
type Sum = ReturnType<typeof zero>;
const add = (sum: Sum, x: { bytes: bigint; files: number }) => {
	sum.bytes += x.bytes;
	sum.files += x.files;
};
const text = (s: Sum) => ({ bytes: s.bytes.toString(), files: s.files });

/** Funde des Scans nach Stufe, Regel und Stand; ändert sich selten, deshalb kurz gemerkt. */
async function findingCounts(scanId: string) {
	return rememberFindingStat(`stats:${scanId}`, () =>
		getDb()
			.select({
				severity: findings.severity,
				rule: findings.rule,
				status: findings.status,
				n: sql<number>`coalesce(sum(coalesce((${findings.details}->>'count')::int, 1)), 0)::int`
			})
			.from(findings)
			.where(eq(findings.scanId, scanId))
			.groupBy(findings.severity, findings.rule, findings.status)
	);
}

/** Alle Zahlen der Statistikseite; null ohne abgeschlossenen Scan. */
export async function projectStats(today = new Date()) {
	const scanId = await latestScanId();
	if (!scanId) return null;
	const db = getDb();
	const [roots, mapped, moves, found, openRequests, tree] = await Promise.all([
		// Die Quelle selbst steht mit Tiefe 0 im Scan: ihre Summen sind die des Laufwerks
		db
			.select({
				id: sources.id,
				name: sources.name,
				bytes: folders.bytesTotal,
				files: folders.filesTotal
			})
			.from(folders)
			.innerJoin(sources, eq(sources.id, folders.sourceId))
			.where(and(eq(folders.scanId, scanId), eq(folders.depth, 0), eq(sources.active, true)))
			.orderBy(sources.name),
		db
			.select({
				id: mappings.id,
				sourceId: mappings.sourceId,
				path: mappings.sourcePath,
				areaId: mappings.areaId,
				targetKind: mappings.targetKind,
				teamName: mappings.teamName,
				channelName: mappings.channelName,
				channelType: mappings.channelType,
				bytes: folders.bytesTotal,
				files: folders.filesTotal
			})
			.from(mappings)
			.innerJoin(sources, and(eq(sources.id, mappings.sourceId), eq(sources.active, true)))
			.leftJoin(
				folders,
				and(
					eq(folders.scanId, scanId),
					eq(folders.sourceId, mappings.sourceId),
					eq(folders.path, mappings.sourcePath)
				)
			),
		listMoves(),
		findingCounts(scanId),
		db
			.select({ n: sql<number>`count(*)::int` })
			.from(requests)
			.where(eq(requests.status, 'open')),
		treeRoots()
	]);

	const areaById = new Map(moves.map((a) => [a.id, a]));
	const own = ownSizes(mapped);
	const total = zero();
	for (const r of roots) add(total, r);

	// Datenmenge nach Stand, je Laufwerk, je Bereich und je Art des Ziels
	const volume: Record<VolumeState, Sum> = {
		done: zero(),
		moving: zero(),
		preparing: zero(),
		open: zero()
	};
	const perSource = new Map(roots.map((r) => [r.id, zero()]));
	const perArea = new Map<string, Sum>();
	const kinds = { team: zero(), archive: zero(), share: zero() };
	const teams = new Set<string>();
	const archives = new Set<string>();
	let channels = 0;
	let privateChannels = 0;
	let shareFolders = 0;
	for (const m of mapped) {
		const size = own.get(m.id)!;
		add(volume[volumeStateOf(m.areaId ? (areaById.get(m.areaId)?.phase ?? null) : null)], size);
		const source = perSource.get(m.sourceId);
		if (source) add(source, size);
		if (m.areaId) {
			if (!perArea.has(m.areaId)) perArea.set(m.areaId, zero());
			add(perArea.get(m.areaId)!, size);
		}
		if (m.targetKind === 'nas') {
			add(kinds.share, size);
			shareFolders++;
		} else if (m.targetKind === 'archive') {
			add(kinds.archive, size);
			if (m.teamName) archives.add(m.teamName.toLowerCase());
		} else {
			add(kinds.team, size);
			if (m.teamName) teams.add(m.teamName.toLowerCase());
			if (m.channelName) {
				if (m.channelType === 'private') privateChannels++;
				else channels++;
			}
		}
	}
	const assigned = zero();
	for (const k of ['done', 'moving', 'preparing'] as const) add(assigned, volume[k]);
	volume.open = {
		bytes: total.bytes > assigned.bytes ? total.bytes - assigned.bytes : 0n,
		files: Math.max(0, total.files - assigned.files)
	};

	// Bereiche je Station: das Statuswort der Übersicht
	const stationCount = new Map<string, number>();
	let overdue = 0;
	for (const a of moves) {
		const key = a.status.current ?? 'finished';
		stationCount.set(key, (stationCount.get(key) ?? 0) + 1);
		if (dueText(a, today).kind === 'overdue') overdue++;
	}

	// Hindernisse und Hinweise
	const blockers = { open: 0, fixed: 0, exception: 0 };
	let warnings = 0;
	let excluded = 0;
	const openByRule = new Map<string, number>();
	for (const f of found) {
		if (f.severity === 'blocker') {
			if (f.status === 'fixed') blockers.fixed += f.n;
			else if (f.status === 'exception') blockers.exception += f.n;
			else {
				blockers.open += f.n;
				openByRule.set(f.rule, (openByRule.get(f.rule) ?? 0) + f.n);
			}
		} else if (f.severity === 'warning') warnings += f.n;
		else excluded += f.n;
	}

	// Die größten Ordner, die im Baum noch ohne Bereich stehen
	const openFolders = tree.sources
		.flatMap((s) =>
			s.nodes
				.flatMap((n) => (n.container ? (n.children ?? []) : [n]))
				.filter((n) => !n.assignment)
				.map((n) => ({ source: s.name, path: n.path, bytes: n.bytes, files: n.files }))
		)
		.sort((a, b) => (BigInt(b.bytes) > BigInt(a.bytes) ? 1 : -1));

	const done = moves.filter((a) => a.phase === 'done').length;
	return {
		total: text(total),
		assigned: text(assigned),
		volume: {
			done: text(volume.done),
			moving: text(volume.moving),
			preparing: text(volume.preparing),
			open: text(volume.open)
		},
		areas: { total: moves.length, done, released: moves.filter((a) => a.released).length, overdue },
		openRequests: openRequests[0]?.n ?? 0,
		stations: STATUS_WORDS.map((w) => ({
			key: w.key,
			label: w.label,
			meaning: w.meaning,
			count: stationCount.get(w.key) ?? 0
		})),
		targets: {
			teams: teams.size,
			channels,
			privateChannels,
			archives: archives.size,
			shareFolders,
			team: text(kinds.team),
			archive: text(kinds.archive),
			share: text(kinds.share)
		},
		blockers,
		warnings,
		excluded,
		topRules: [...openByRule]
			.sort((a, b) => b[1] - a[1])
			.slice(0, TOP)
			.map(([rule, n]) => ({ rule, label: ruleInfo(rule).label, n })),
		topBlockerAreas: moves
			.filter((a) => a.blockers > 0)
			.sort((a, b) => b.blockers - a.blockers)
			.slice(0, TOP)
			.map((a) => ({ id: a.id, name: a.name, n: a.blockers })),
		largestAreas: [...perArea]
			.sort((a, b) => (b[1].bytes > a[1].bytes ? 1 : -1))
			.slice(0, TOP)
			.map(([id, s]) => ({ id, name: areaById.get(id)?.name ?? '–', ...text(s) })),
		largestOpen: openFolders.slice(0, TOP),
		openFolders: openFolders.length,
		sources: roots.map((r) => ({
			id: r.id,
			name: r.name,
			bytes: r.bytes.toString(),
			files: r.files,
			assignedBytes: (perSource.get(r.id)?.bytes ?? 0n).toString()
		}))
	};
}

export type ProjectStats = NonNullable<Awaited<ReturnType<typeof projectStats>>>;

const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** Hält den Stand von heute für den Verlauf fest; je Tag bleibt der letzte Stand stehen. */
export async function saveSnapshot(stats: ProjectStats, today = new Date()) {
	const row = {
		day: dayOf(today),
		bytesTotal: BigInt(stats.total.bytes),
		bytesAssigned: BigInt(stats.assigned.bytes),
		bytesDone: BigInt(stats.volume.done.bytes),
		areas: stats.areas.total,
		areasDone: stats.areas.done,
		blockersOpen: stats.blockers.open
	};
	await getDb()
		.insert(statSnapshots)
		.values(row)
		.onConflictDoUpdate({ target: statSnapshots.day, set: { ...row, updatedAt: new Date() } });
}

const SNAPSHOT_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * Für den Worker: hält den Stand fest, wenn es für heute noch keinen gibt oder der letzte
 * älter als sechs Stunden ist. Ohne Scan passiert nichts.
 */
export async function snapshotIfDue(today = new Date()): Promise<boolean> {
	const [row] = await getDb()
		.select({ updatedAt: statSnapshots.updatedAt })
		.from(statSnapshots)
		.where(eq(statSnapshots.day, dayOf(today)))
		.limit(1);
	if (row && today.getTime() - row.updatedAt.getTime() < SNAPSHOT_EVERY_MS) return false;
	const stats = await projectStats(today);
	if (!stats) return false;
	await saveSnapshot(stats, today);
	return true;
}

const TREND_DAYS = 366;

/** Der Verlauf der letzten zwölf Monate, ältester Tag zuerst. */
export async function loadTrend(today = new Date()): Promise<TrendSample[]> {
	const from = dayOf(new Date(today.getTime() - TREND_DAYS * 86_400_000));
	const rows = await getDb()
		.select()
		.from(statSnapshots)
		.where(gte(statSnapshots.day, from))
		.orderBy(asc(statSnapshots.day));
	return rows.map((r) => ({
		day: r.day,
		bytesTotal: Number(r.bytesTotal),
		bytesAssigned: Number(r.bytesAssigned),
		bytesDone: Number(r.bytesDone),
		areas: r.areas,
		areasDone: r.areasDone,
		blockersOpen: r.blockersOpen
	}));
}
