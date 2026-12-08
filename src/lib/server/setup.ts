/**
 * Bereiche einrichten im Ordnerbaum: Knoten aus dem letzten Scan mit Größe, Rechten
 * und Zuordnung, dazu das Anlegen eines Bereichs aus einer Auswahl und die Rolle je Ordner.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { validateTarget, type MappingTarget } from '../mapping.ts';
import { applyPattern } from '../naming.ts';
import {
	folderName,
	isBelow,
	roleOfTarget,
	suggestRole,
	targetForRole,
	teamsPreview,
	topMost,
	type AddMode,
	type FolderRole,
	type PickRole
} from '../setup.ts';
import { createArea, listAreas, validateAreaName } from './areas.ts';
import { startsWith } from './db/paths.ts';
import { rememberFindingStat } from './finding-cache.ts';
import { getDb } from './db/index.ts';
import {
	areas,
	findings,
	folders,
	mappings,
	principals,
	sources,
	splitFolders
} from './db/schema.ts';
import {
	createMapping,
	deleteMapping,
	latestScanId,
	teamOwner,
	toTarget,
	updateMapping
} from './mappings.ts';
import { lateAreas, lateRefusal } from './late-change.ts';
import { loadPattern } from './provision-plan.ts';
import type { FolderAcl } from './scan/acl.ts';
import { EVERYONE, channelNameFrom, isAdminSid, isDomainUsers, teamNameFrom } from './suggest.ts';
import { loadSuggestions } from './suggestions.ts';

export interface TreeNode {
	sourceId: string;
	path: string;
	name: string;
	files: number;
	bytes: string;
	hasChildren: boolean;
	lastModifiedAt: Date | null;
	/** Offene Hindernisse im Ordner und darunter */
	blockers: number;
	/** Reiner Sammelordner: Zugeordnet werden die Ordner darunter */
	container: boolean;
	/** Wer heute Rechte hat; null: wie der Ordner darüber */
	rights: { name: string; right: string }[] | null;
	moreRights: number;
	/** Eigene, nicht geerbte Rechte */
	ownRights: boolean;
	/** Bereich, zu dem der Ordner gehört: durch eine eigene Zeile oder über einen Ordner darüber */
	assignment: {
		areaId: string | null;
		areaName: string | null;
		role: FolderRole;
		own: boolean;
		mappingId: string | null;
		/** Ziel der eigenen Zeile, als Vorgabe beim Ändern der Rolle */
		target: MappingTarget | null;
		/** Zulässige Namen aus dem Ordnernamen, als Vorgabe für Team und Kanal */
		names: { team: string; channel: string };
		/** Das Ziel ist in Microsoft 365 schon angelegt: Die Zuordnung lässt sich nicht mehr aufheben */
		locked: boolean;
	} | null;
	/** Fertiger Vorschlag für einen Ordner ohne Bereich */
	suggestion: { teamName: string; channels: number } | null;
	/** Schon geladene Unterordner (beim ersten Aufruf die zweite Ebene) */
	children?: TreeNode[];
}

const RIGHT_LABEL: Record<string, string> = {
	full: 'Vollzugriff',
	change: 'ändern',
	read: 'lesen',
	other: 'anderes'
};
const MAX_RIGHTS = 4;

interface Context {
	scanId: string;
	rows: {
		id: string;
		sourceId: string;
		sourcePath: string;
		areaId: string | null;
		areaName: string | null;
		target: MappingTarget;
		status: string;
	}[];
	containers: Set<string>;
	suggestions: Map<string, TreeNode['suggestion']>;
}

const key = (sourceId: string, path: string) => `${sourceId}\n${path}`;

async function context(): Promise<Context | null> {
	const scanId = await latestScanId();
	if (!scanId) return null;
	const db = getDb();
	const [rows, split, suggested] = await Promise.all([
		db
			.select({ m: mappings, areaName: areas.name })
			.from(mappings)
			.leftJoin(areas, eq(areas.id, mappings.areaId)),
		db.select().from(splitFolders),
		loadSuggestions()
	]);
	return {
		scanId,
		rows: rows.map((r) => ({
			id: r.m.id,
			sourceId: r.m.sourceId,
			sourcePath: r.m.sourcePath,
			areaId: r.m.areaId,
			areaName: r.areaName,
			target: toTarget(r.m),
			status: r.m.status
		})),
		containers: new Set(split.map((s) => key(s.sourceId, s.path))),
		suggestions: new Map(
			suggested
				.filter((s) => s.kind !== 'review')
				.map((s) => [
					key(s.sourceId, s.path),
					{ teamName: s.teamName, channels: s.channels.length }
				])
		)
	};
}

/** Unterordner eines Ordners (parent null: oberste Ebene der Quelle). */
async function children(
	ctx: Context,
	sourceId: string,
	parent: string | null
): Promise<TreeNode[]> {
	const db = getDb();
	const prefix = parent === null ? '' : `${parent}/`;
	const depth = parent === null ? 1 : parent.split('/').length + 1;
	const rows = await db
		.select()
		.from(folders)
		.where(
			and(
				eq(folders.scanId, ctx.scanId),
				eq(folders.sourceId, sourceId),
				eq(folders.depth, depth),
				startsWith('folder', prefix)
			)
		)
		.orderBy(folders.path);
	if (rows.length === 0) return [];

	// Hindernisse je Unterordner: der erste Teil des Pfads nach dem Präfix
	// Zählt alle offenen Blocker unter dem Ordner; auf der obersten Ebene sind das alle der Quelle.
	// Zuordnungen ändern daran nichts, der Baum lädt aber nach jedem Klick neu: kurz merken.
	const blockerRows = await rememberFindingStat(
		`blockers:${ctx.scanId}:${sourceId}:${prefix}`,
		() =>
			db
				.select({
					name: sql<string>`split_part(substr(${findings.path}, ${prefix.length + 1}), '/', 1)`,
					n: sql<number>`count(*)::int`
				})
				.from(findings)
				.where(
					and(
						eq(findings.scanId, ctx.scanId),
						eq(findings.sourceId, sourceId),
						eq(findings.status, 'open'),
						eq(findings.severity, 'blocker'),
						startsWith('finding', prefix)
					)
				)
				.groupBy(sql`1`)
	);
	const blockers = new Map(blockerRows.map((b) => [b.name, b.n]));

	// Namen zu den Kennungen in den Rechten
	const sids = new Set<string>();
	for (const r of rows) {
		const acl = r.acl as FolderAcl | null;
		for (const e of acl?.entries ?? []) sids.add(e.sid);
	}
	const named = sids.size
		? await db
				.select({ sid: principals.sid, name: principals.name })
				.from(principals)
				.where(inArray(principals.sid, [...sids]))
		: [];
	const nameOf = new Map(named.map((p) => [p.sid, p.name]));

	const mine = ctx.rows.filter((m) => m.sourceId === sourceId);
	return rows.map((r) => {
		const acl = r.acl as FolderAcl | null;
		const entries = (acl?.entries ?? []).filter((e) => e.type === 'allow' && !isAdminSid(e.sid));
		const rights = acl
			? entries.map((e) => ({
					name: EVERYONE.has(e.sid)
						? 'Jeder'
						: isDomainUsers(e.sid)
							? 'Alle Konten der Domäne'
							: (nameOf.get(e.sid) ?? 'unbekanntes Konto'),
					right: RIGHT_LABEL[e.right] ?? e.right
				}))
			: null;
		const own = mine.find((m) => m.sourcePath === r.path);
		let above: (typeof mine)[number] | null = null;
		for (const m of mine) {
			if (
				isBelow(r.path, m.sourcePath) &&
				(!above || m.sourcePath.length > above.sourcePath.length)
			)
				above = m;
		}
		const hit = own ?? above;
		return {
			sourceId,
			path: r.path,
			name: folderName(r.path),
			files: r.filesTotal,
			bytes: r.bytesTotal.toString(),
			hasChildren: r.foldersTotal > 0,
			lastModifiedAt: r.lastModifiedAt,
			blockers: blockers.get(folderName(r.path)) ?? 0,
			container: ctx.containers.has(key(sourceId, r.path)),
			rights: rights ? rights.slice(0, MAX_RIGHTS) : null,
			moreRights: rights ? Math.max(0, rights.length - MAX_RIGHTS) : 0,
			ownRights: !!acl?.explicit,
			assignment: hit
				? {
						areaId: hit.areaId,
						areaName: hit.areaName,
						role: own ? roleOfTarget(own.target) : 'inherit',
						own: !!own,
						mappingId: own?.id ?? null,
						target: own?.target ?? null,
						names: {
							team: teamNameFrom(folderName(r.path)),
							channel: channelNameFrom(folderName(r.path))
						},
						locked: !!own && ['provisioned', 'migrated', 'done'].includes(own.status)
					}
				: null,
			suggestion: hit ? null : (ctx.suggestions.get(key(sourceId, r.path)) ?? null)
		};
	});
}

/** Für das Nachladen im Baum; null ohne Scan. */
export async function treeChildren(sourceId: string, parent: string): Promise<TreeNode[] | null> {
	const ctx = await context();
	return ctx ? children(ctx, sourceId, parent) : null;
}

/**
 * Der Baum zum Start: je Quelle die oberste Ebene, und unter Sammelordnern gleich die
 * zweite Ebene, weil dort die Ordner liegen, die zugeordnet werden.
 */
export async function treeRoots() {
	const ctx = await context();
	const db = getDb();
	const sourceRows = await db
		.select({ id: sources.id, name: sources.name })
		.from(sources)
		.where(eq(sources.active, true))
		.orderBy(sources.name);
	if (!ctx)
		return {
			scanned: false,
			sources: [],
			coverage: {
				folders: 0,
				assigned: 0,
				suggested: 0,
				blocked: 0,
				bytes: '0',
				assignedBytes: '0'
			}
		};
	const out = [];
	let total = 0;
	let assigned = 0;
	let suggested = 0;
	let blocked = 0;
	let bytes = 0n;
	let assignedBytes = 0n;
	for (const s of sourceRows) {
		const top = await children(ctx, s.id, null);
		for (const node of top) {
			if (node.container && node.hasChildren) node.children = await children(ctx, s.id, node.path);
			// Zählen, was zugeordnet werden soll: Ordner unter Sammelordnern, sonst die oberste Ebene
			for (const n of node.container ? (node.children ?? []) : [node]) {
				total++;
				bytes += BigInt(n.bytes);
				if (n.suggestion) suggested++;
				if (n.blockers > 0) blocked++;
				if (n.assignment) {
					assigned++;
					assignedBytes += BigInt(n.bytes);
				}
			}
		}
		out.push({ id: s.id, name: s.name, nodes: top });
	}
	return {
		scanned: true,
		sources: out,
		coverage: {
			folders: total,
			assigned,
			suggested,
			blocked,
			bytes: bytes.toString(),
			assignedBytes: assignedBytes.toString()
		}
	};
}

export interface FolderHit {
	sourceId: string;
	sourceName: string;
	path: string;
	name: string;
	bytes: string;
	/** Bereich, zu dem der Ordner gehört (eigene Zeile oder über einen Ordner darüber) */
	areaName: string | null;
	assigned: boolean;
}

/** So tief sucht die Namenssuche: Bereiche entstehen aus den oberen Ebenen. */
export const SEARCH_DEPTH = 4;
const MAX_HITS = 30;

/**
 * Ordner nach Namen suchen, für das Suchfeld über dem Baum. Verglichen wird nur der Name
 * des Ordners selbst, ohne Rücksicht auf Groß- und Kleinschreibung, bis zur Ebene
 * `SEARCH_DEPTH`. Höher liegende Ordner stehen vorn.
 */
export async function searchFolders(query: string): Promise<FolderHit[]> {
	const q = query.trim().toLowerCase();
	const scanId = await latestScanId();
	if (!scanId || q.length < 2) return [];
	const db = getDb();
	// Tiefe 0 ist die Quelle selbst; split_part verträgt keine 0
	const name = sql`lower(split_part(${folders.path}, '/', greatest(${folders.depth}, 1)))`;
	const [rows, mapped] = await Promise.all([
		db
			.select({
				sourceId: folders.sourceId,
				sourceName: sources.name,
				path: folders.path,
				bytes: folders.bytesTotal
			})
			.from(folders)
			.innerJoin(sources, eq(sources.id, folders.sourceId))
			.where(
				and(
					eq(folders.scanId, scanId),
					sql`${folders.depth} between 1 and ${SEARCH_DEPTH}`,
					eq(sources.active, true),
					sql`position(${q} in ${name}) > 0`
				)
			)
			.orderBy(folders.depth, sources.name, folders.path)
			.limit(MAX_HITS),
		db
			.select({
				sourceId: mappings.sourceId,
				sourcePath: mappings.sourcePath,
				areaName: areas.name
			})
			.from(mappings)
			.leftJoin(areas, eq(areas.id, mappings.areaId))
	]);
	return rows.map((r) => {
		let hit: (typeof mapped)[number] | null = null;
		for (const m of mapped) {
			if (
				m.sourceId === r.sourceId &&
				(m.sourcePath === r.path || isBelow(r.path, m.sourcePath)) &&
				(!hit || m.sourcePath.length > hit.sourcePath.length)
			)
				hit = m;
		}
		return {
			sourceId: r.sourceId,
			sourceName: r.sourceName,
			path: r.path,
			name: folderName(r.path),
			bytes: r.bytes.toString(),
			areaName: hit?.areaName ?? null,
			assigned: !!hit
		};
	});
}

export interface Pick {
	sourceId: string;
	path: string;
	/** Beim Anhaken gewählte Rolle; ohne Angabe gilt der Vorschlag */
	role?: PickRole | null;
}

export type SetupResult =
	{ ok: true; areaId: string; added: number } | { ok: false; error: string };

const fail = (error: string): SetupResult => ({ ok: false, error });

/** Die gewählten Ordner mit dem, was der Scan über sie weiß; null, wenn einer nicht passt. */
async function resolvePicks(picks: Pick[]) {
	const scanId = await latestScanId();
	if (!scanId || picks.length === 0) return null;
	const db = getDb();
	const out = [];
	// Ein Ordner unter einem gewählten entfällt, außer er hat ausdrücklich eine eigene Rolle
	const top = topMost(picks);
	const wanted = picks
		.filter((p) => top.includes(p) || p.role)
		.sort((a, b) => a.path.localeCompare(b.path));
	for (const p of wanted) {
		const [row] = await db
			.select()
			.from(folders)
			.where(
				and(eq(folders.scanId, scanId), eq(folders.sourceId, p.sourceId), eq(folders.path, p.path))
			)
			.limit(1);
		if (!row) return null;
		out.push({ ...row, pickRole: p.role ?? null });
	}
	return out;
}

const uniqueName = (name: string, taken: Set<string>, max: number) => {
	let candidate = name;
	for (let i = 2; taken.has(candidate.toLowerCase()); i++) {
		const suffix = ` ${i}`;
		candidate = name.slice(0, max - suffix.length) + suffix;
	}
	taken.add(candidate.toLowerCase());
	return candidate;
};

/**
 * Nimmt Ordner in einen Bereich auf. Modus „channels“: Das Team heißt wie der Bereich; der
 * erste Ordner wird das Team, weitere werden Kanäle (privat bei eigenen Rechten). Modus „teams“: Jeder Ordner wird ein eigenes Team mit dem Namen des Ordners.
 */
async function addFolders(
	areaId: string,
	areaName: string,
	picks: Pick[],
	mode: AddMode
): Promise<SetupResult> {
	const rows = await resolvePicks(picks);
	if (!rows) return fail('Mindestens ein gewählter Ordner steht nicht mehr im letzten Scan.');
	const db = getDb();
	const all = await db.select().from(mappings);
	for (const r of rows) {
		if (all.some((m) => m.sourceId === r.sourceId && m.sourcePath === r.path))
			return fail(`Der Ordner „${r.path}“ ist schon zugeordnet. Ändere seine Rolle beim Bereich.`);
	}
	const own = all.filter((m) => m.areaId === areaId);
	const pattern = await loadPattern();
	let team = own.find((m) => m.targetKind === 'team')?.teamName ?? null;
	const channels = new Set(
		own
			.filter((m) => m.targetKind === 'team' && m.channelName)
			.map((m) => m.channelName!.toLowerCase())
	);
	const teams = new Set(
		all.filter((m) => m.targetKind !== 'nas' && m.teamName).map((m) => m.teamName!.toLowerCase())
	);
	// Das Team des Bereichs: Der Ordner, der es wird, liegt im Kanal „Allgemein“
	let rootTaken = own.some((m) => m.targetKind === 'team' && !m.channelName);
	// Mehrere Ordner auf einmal: jeder Ordner wird ein Kanal
	const several = rows.length > 1;
	let added = 0;
	for (const r of rows) {
		const name = folderName(r.path);
		const under = own.some((m) => m.sourceId === r.sourceId && isBelow(r.path, m.sourcePath));
		const hint = suggestRole({
			hasTeam: team !== null || several,
			under,
			ownRights: !!(r.acl as FolderAcl | null)?.explicit
		});
		// „Ordner im Kanal“ braucht keine eigene Zeile; ausdrücklich gewählt wird er trotzdem ein Kanal
		const role: FolderRole =
			r.pickRole ?? (mode === 'teams' ? 'team' : hint.role === 'inherit' ? 'channel' : hint.role);
		let target: MappingTarget | null;
		if (role === 'share') {
			target = targetForRole('share', { team: '', channel: '' });
		} else if (role === 'archive') {
			target = targetForRole('archive', {
				team: applyPattern(pattern, teamNameFrom(`${name} Archiv`)),
				channel: ''
			});
		} else if (role === 'team' && ((mode === 'teams' && !r.pickRole) || rootTaken)) {
			// Ein eigenes Team neben dem Team des Bereichs: heißt wie der Ordner
			target = targetForRole('team', {
				team: uniqueName(applyPattern(pattern, teamNameFrom(name)), teams, 120),
				channel: ''
			});
		} else {
			team ??= applyPattern(pattern, teamNameFrom(areaName));
			if (role === 'team') rootTaken = true;
			target = targetForRole(role, {
				team,
				channel: role === 'team' ? '' : uniqueName(channelNameFrom(name), channels, 50)
			});
		}
		if (!target) continue;
		const owner = target.targetKind === 'nas' ? null : await teamOwner({ ...target, areaId });
		if (owner)
			return fail(
				`„${target.teamName}“ gehört schon zum Bereich „${owner}“. Gib dem Bereich einen anderen Namen oder ordne den Ordner von Hand zu.`
			);
		await createMapping(r.sourceId, r.path, r.inode, { ...target, areaId });
		added++;
	}
	return { ok: true, areaId, added };
}

/** Legt einen Bereich an und nimmt die gewählten Ordner auf. */
export async function createAreaFromFolders(
	name: string,
	picks: Pick[],
	mode: AddMode = 'channels'
): Promise<SetupResult> {
	const clean = name.replace(/\s+/g, ' ').trim();
	const problem = validateAreaName(clean);
	if (problem) return fail(problem);
	if ((await listAreas()).some((a) => a.name.toLowerCase() === clean.toLowerCase()))
		return fail('Einen Bereich mit diesem Namen gibt es schon. Nimm „Zu Bereich hinzufügen“.');
	if (!(await resolvePicks(picks)))
		return fail('Bitte wähle mindestens einen Ordner aus dem Baum.');
	const area = await createArea(clean, false);
	const result = await addFolders(area.id, clean, picks, mode);
	if (!result.ok) {
		// Nichts Halbes zurücklassen: Der leere Bereich wird wieder entfernt
		await getDb().delete(areas).where(eq(areas.id, area.id));
	}
	return result;
}

export async function addFoldersToArea(
	areaId: string,
	picks: Pick[],
	mode: AddMode = 'channels'
): Promise<SetupResult> {
	const [area] = await getDb().select().from(areas).where(eq(areas.id, areaId)).limit(1);
	if (!area) return fail('Diesen Bereich gibt es nicht (mehr).');
	if (picks.length === 0) return fail('Bitte wähle mindestens einen Ordner aus dem Baum.');
	const late = await lateAreas([area.id]);
	if (late.length > 0) return fail(lateRefusal(late));
	return addFolders(area.id, area.name, picks, mode);
}

/** Die Ordner eines Bereichs mit Rolle, dazu die Vorschau „So sieht es in Teams aus“. */
export async function areaSetup(areaId: string) {
	const db = getDb();
	const [area] = await db.select().from(areas).where(eq(areas.id, areaId)).limit(1);
	if (!area) return null;
	const rows = await db
		.select({ m: mappings, sourceName: sources.name })
		.from(mappings)
		.innerJoin(sources, eq(sources.id, mappings.sourceId))
		.where(eq(mappings.areaId, areaId))
		.orderBy(mappings.sourcePath);
	const list = rows.map((r) => {
		const target = toTarget(r.m);
		return {
			id: r.m.id,
			sourceId: r.m.sourceId,
			sourceName: r.sourceName,
			sourcePath: r.m.sourcePath,
			status: r.m.status,
			role: roleOfTarget(target),
			target
		};
	});
	return {
		area: { id: area.id, name: area.name, released: area.releaseStatus === 'released' },
		folders: list,
		preview: teamsPreview(list.map((f) => ({ sourcePath: f.sourcePath, target: f.target })))
	};
}

/**
 * Ändert die Rolle eines Ordners im Bereich. „inherit“ nimmt die eigene Zeile weg: Der Ordner
 * kommt dann mit dem Ordner darüber, oder er steht wieder ohne Bereich da.
 */
export async function setFolderRole(
	areaId: string,
	mappingId: string,
	role: FolderRole,
	names: { team: string; channel: string }
): Promise<
	{ ok: true; before: MappingTarget; after: MappingTarget | null } | { ok: false; error: string }
> {
	const db = getDb();
	const [row] = await db
		.select()
		.from(mappings)
		.where(and(eq(mappings.id, mappingId), eq(mappings.areaId, areaId)))
		.limit(1);
	if (!row) return { ok: false, error: 'Diese Zuordnung gibt es nicht (mehr).' };
	const before = toTarget(row);
	const late = await lateAreas([areaId]);
	if (late.length > 0) return { ok: false, error: lateRefusal(late) };
	if (['provisioned', 'migrated', 'done'].includes(row.status))
		return {
			ok: false,
			error:
				'Für diesen Ordner ist das Ziel schon angelegt. Die Rolle lässt sich nicht mehr ändern.'
		};
	const target = targetForRole(role, names);
	if (!target) {
		await deleteMapping(row.id);
		return { ok: true, before, after: null };
	}
	if ((role === 'channel' || role === 'private') && !target.channelName)
		return { ok: false, error: 'Bitte gib dem Kanal einen Namen.' };
	const errors = validateTarget(target);
	const first = Object.values(errors)[0];
	if (first) return { ok: false, error: first };
	const owner = await teamOwner({ ...target, areaId }, row.id);
	if (owner)
		return {
			ok: false,
			error: `„${target.teamName}“ gehört schon zum Bereich „${owner}“. Ein Team oder Archiv gehört immer genau einem Bereich.`
		};
	await updateMapping(row.id, { ...target, areaId });
	return { ok: true, before, after: target };
}

const LOCKED = ['provisioned', 'migrated', 'done'];

/** Nimmt die Zuordnung eines Ordners zurück: Er steht danach wieder ohne Bereich da. */
export async function removeFolder(
	mappingId: string
): Promise<
	| { ok: true; areaId: string | null; path: string; before: MappingTarget }
	| { ok: false; error: string }
> {
	const [row] = await getDb().select().from(mappings).where(eq(mappings.id, mappingId)).limit(1);
	if (!row) return { ok: false, error: 'Diese Zuordnung gibt es nicht (mehr).' };
	const late = await lateAreas([row.areaId]);
	if (late.length > 0) return { ok: false, error: lateRefusal(late) };
	if (LOCKED.includes(row.status))
		return {
			ok: false,
			error:
				'Für diesen Ordner ist das Ziel in Microsoft 365 schon angelegt. Die Zuordnung lässt sich hier nicht mehr aufheben.'
		};
	await deleteMapping(row.id);
	return { ok: true, areaId: row.areaId, path: row.sourcePath, before: toTarget(row) };
}

/**
 * Löst einen Bereich auf: alle Zuordnungen weg, der Bereich weg. Die Ordner stehen danach wieder
 * ohne Bereich da. Geht nicht mehr, sobald ein Ziel in Microsoft 365 angelegt ist.
 */
export async function dissolveArea(
	areaId: string
): Promise<{ ok: true; name: string; folders: string[] } | { ok: false; error: string }> {
	const db = getDb();
	const [area] = await db.select().from(areas).where(eq(areas.id, areaId)).limit(1);
	if (!area) return { ok: false, error: 'Diesen Bereich gibt es nicht (mehr).' };
	const rows = await db.select().from(mappings).where(eq(mappings.areaId, areaId));
	if (rows.some((m) => LOCKED.includes(m.status)))
		return {
			ok: false,
			error:
				'Für diesen Bereich ist in Microsoft 365 schon etwas angelegt. Er lässt sich hier nicht mehr auflösen.'
		};
	await db.delete(mappings).where(eq(mappings.areaId, areaId));
	await db.delete(areas).where(eq(areas.id, areaId));
	return { ok: true, name: area.name, folders: rows.map((m) => m.sourcePath) };
}

export interface SubFolder {
	path: string;
	name: string;
	files: number;
	bytes: string;
	hasChildren: boolean;
	lastModifiedAt: Date | null;
	/** Der Unterordner hat ein eigenes Ziel und steht als eigene Zeile in der Liste */
	ownTarget: boolean;
}

/**
 * Unterordner für die Bereichsansicht (Schritt 1), nur zum Ansehen. Gibt null zurück,
 * wenn der Ordner nicht zu einem Ordner dieses Bereichs gehört.
 */
export async function areaSubfolders(
	areaId: string,
	sourceId: string,
	path: string
): Promise<SubFolder[] | null> {
	const db = getDb();
	const all = await db.select().from(mappings).where(eq(mappings.sourceId, sourceId));
	// Der tiefste zugeordnete Ordner entscheidet, zu welchem Bereich ein Ordner gehört
	let owner: (typeof all)[number] | null = null;
	for (const m of all) {
		if (
			(m.sourcePath === path || isBelow(path, m.sourcePath)) &&
			(!owner || m.sourcePath.length > owner.sourcePath.length)
		)
			owner = m;
	}
	if (!owner || owner.areaId !== areaId) return null;
	const scanId = await latestScanId();
	if (!scanId) return [];
	const rows = await db
		.select()
		.from(folders)
		.where(
			and(
				eq(folders.scanId, scanId),
				eq(folders.sourceId, sourceId),
				eq(folders.depth, path.split('/').length + 1),
				startsWith('folder', `${path}/`)
			)
		)
		.orderBy(folders.path);
	return rows
		.filter((r) => {
			// Unterordner anderer Bereiche gehen diesen Bereich nichts an
			const own = all.find((m) => m.sourcePath === r.path);
			return !own || own.areaId === areaId;
		})
		.map((r) => ({
			path: r.path,
			name: folderName(r.path),
			files: r.filesTotal,
			bytes: r.bytesTotal.toString(),
			hasChildren: r.foldersTotal > 0,
			lastModifiedAt: r.lastModifiedAt,
			ownTarget: all.some((m) => m.sourcePath === r.path)
		}));
}
