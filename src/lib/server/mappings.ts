/** Mapping-Zeilen verwalten (docs/spec.md, Abschnitt 9). */
import { and, desc, eq, sql } from 'drizzle-orm';
import {
	longestTargetPath,
	targetPrefix,
	validateTarget,
	type ChannelType,
	type MappingTarget,
	type TargetKind
} from '../mapping.ts';
import { getDb } from './db/index.ts';
import { areas, folders, mappings, scans, sources } from './db/schema.ts';
import { reopenArea } from './release-state.ts';
import { isUuid } from './report.ts';

type MappingRow = typeof mappings.$inferSelect;

export function toTarget(
	m: Pick<MappingRow, 'targetKind' | 'teamName' | 'channelName' | 'channelType' | 'targetFolder'>
): MappingTarget {
	return {
		targetKind: m.targetKind as TargetKind,
		teamName: m.teamName ?? '',
		channelName: m.channelName ?? '',
		channelType: (m.channelType ?? 'standard') as ChannelType,
		targetFolder: m.targetFolder ?? ''
	};
}

/** Für den Scan: je Quelle die zugeordneten Ordner mit der Länge ihres Ziel-Präfix. */
export async function mappedPrefixes(): Promise<Map<string, Map<string, number>>> {
	const rows = await getDb().select().from(mappings);
	const out = new Map<string, Map<string, number>>();
	for (const m of rows) {
		if (m.targetKind === 'nas') continue;
		const bySource = out.get(m.sourceId) ?? new Map<string, number>();
		bySource.set(m.sourcePath, targetPrefix(toTarget(m)).length);
		out.set(m.sourceId, bySource);
	}
	return out;
}

export async function latestScanId(): Promise<string | null> {
	const [row] = await getDb()
		.select({ id: scans.id })
		.from(scans)
		.where(eq(scans.status, 'done'))
		.orderBy(desc(scans.startedAt))
		.limit(1);
	return row?.id ?? null;
}

/** Länge des längsten Pfads unterhalb des Ordners, relativ zu ihm. */
function maxRel(maxPathLen: number | null, sourcePath: string): number | null {
	if (maxPathLen === null) return null;
	return Math.max(0, maxPathLen - sourcePath.length - (sourcePath ? 1 : 0));
}

/** Alle Mappings mit Umfang des Quellordners (letzter Scan) und längstem Zielpfad. */
export async function listMappings() {
	const db = getDb();
	const scanId = await latestScanId();
	const rows = await db
		.select({
			m: mappings,
			sourceName: sources.name,
			areaName: areas.name,
			filesTotal: folders.filesTotal,
			bytesTotal: folders.bytesTotal,
			maxPathLen: folders.maxPathLen,
			folderId: folders.id
		})
		.from(mappings)
		.innerJoin(sources, eq(sources.id, mappings.sourceId))
		.leftJoin(areas, eq(areas.id, mappings.areaId))
		.leftJoin(
			folders,
			and(
				eq(folders.sourceId, mappings.sourceId),
				eq(folders.path, mappings.sourcePath),
				scanId ? eq(folders.scanId, scanId) : sql`false`
			)
		)
		.orderBy(sources.name, mappings.sourcePath);
	return rows.map((r) => {
		const target = toTarget(r.m);
		const rel = maxRel(r.maxPathLen, r.m.sourcePath);
		return {
			id: r.m.id,
			sourceId: r.m.sourceId,
			sourceName: r.sourceName,
			sourcePath: r.m.sourcePath,
			areaId: r.m.areaId,
			areaName: r.areaName,
			status: r.m.status,
			target,
			/** Der Ordner fehlt im letzten Scan (umbenannt, verschoben oder gelöscht) */
			missing: scanId !== null && r.folderId === null,
			filesTotal: r.filesTotal,
			bytesTotal: r.bytesTotal?.toString() ?? null,
			maxRel: rel,
			longest: longestTargetPath(target, rel)
		};
	});
}

export type MappingView = Awaited<ReturnType<typeof listMappings>>[number];

export async function getMapping(id: string): Promise<MappingView | null> {
	return (await listMappings()).find((m) => m.id === id) ?? null;
}

/**
 * Bedingung für Ordner, die eine Zuordnung brauchen: oberste Ebene oder direkt
 * unter einem Sammelordner, selbst kein Sammelordner und ohne Mapping-Zeile.
 * Die Spalten stehen mit Tabellennamen da: Ohne Join lässt Drizzle ihn weg, und
 * in den Unterabfragen träfe „path“ dann die Spalte der inneren Tabelle.
 */
export const needsMapping = sql`(
	-- Nur so tief suchen, wie es Sammelordner gibt: Das hält die Abfrage auf den oberen Ebenen
	"folder"."depth" <= 1 + coalesce((select max(array_length(string_to_array(c.path, '/'), 1))
		from split_folder c), 0)
	and ("folder"."depth" = 1 or exists (
		select 1 from split_folder c where c.source_id = "folder"."source_id"
		and c.path = regexp_replace("folder"."path", '/[^/]*$', '')))
	and not exists (select 1 from split_folder c
		where c.source_id = "folder"."source_id" and c.path = "folder"."path")
	and not exists (select 1 from mapping m
		where m.source_id = "folder"."source_id" and m.source_path = "folder"."path"))`;

/** Ordner aus dem letzten Scan, die noch eine Zuordnung brauchen. */
export async function unmappedTopFolders() {
	const scanId = await latestScanId();
	if (!scanId) return [];
	const rows = await getDb()
		.select({
			sourceId: folders.sourceId,
			sourceName: sources.name,
			path: folders.path,
			filesTotal: folders.filesTotal,
			bytesTotal: folders.bytesTotal
		})
		.from(folders)
		.innerJoin(sources, eq(sources.id, folders.sourceId))
		.where(and(eq(folders.scanId, scanId), needsMapping))
		.orderBy(sources.name, folders.path);
	return rows.map((r) => ({ ...r, bytesTotal: r.bytesTotal.toString() }));
}

/** Gibt es den Ordner im letzten Scan? Liefert seine Inode für die spätere Wiedererkennung. */
export async function findScannedFolder(sourceId: string, path: string) {
	const scanId = await latestScanId();
	if (!scanId) return null;
	const [row] = await getDb()
		.select({
			inode: folders.inode,
			maxPathLen: folders.maxPathLen,
			filesTotal: folders.filesTotal,
			bytesTotal: folders.bytesTotal
		})
		.from(folders)
		.where(and(eq(folders.scanId, scanId), eq(folders.sourceId, sourceId), eq(folders.path, path)))
		.limit(1);
	if (!row) return null;
	return {
		inode: row.inode,
		filesTotal: row.filesTotal,
		bytesTotal: row.bytesTotal.toString(),
		maxRel: maxRel(row.maxPathLen, path)
	};
}

export interface MappingInput extends MappingTarget {
	areaId: string | null;
}

function targetColumns(input: MappingInput) {
	const isTeam = input.targetKind === 'team';
	const isNas = input.targetKind === 'nas';
	return {
		targetKind: input.targetKind,
		teamName: isNas ? null : input.teamName.trim(),
		channelName: isTeam ? input.channelName.trim() || null : null,
		channelType: isTeam ? input.channelType : null,
		targetFolder: isNas ? null : input.targetFolder.replace(/^\/+|\/+$/g, '') || null,
		areaId: input.areaId
	};
}

export async function createMapping(
	sourceId: string,
	sourcePath: string,
	inode: bigint | null,
	input: MappingInput
) {
	const [row] = await getDb()
		.insert(mappings)
		.values({ sourceId, sourcePath, sourceInode: inode, ...targetColumns(input) })
		.returning();
	// Ein neuer Ordner im Bereich ist noch nicht abgestimmt: Freigabe aufheben
	if (row.areaId) await reopenArea(row.areaId);
	return row;
}

/**
 * Bereiche, deren Freigabe die Änderung aufhöbe: bei einer neuen Zeile ihr Bereich, sonst der alte
 * und der neue Bereich, wenn sich Ziel oder Bereich ändern. Leer, wenn sich nichts davon ändert.
 */
export async function mappingChangeAreas(
	id: string | null,
	input: MappingInput
): Promise<string[]> {
	const next = targetColumns(input);
	if (!id) return next.areaId ? [next.areaId] : [];
	const [before] = await getDb().select().from(mappings).where(eq(mappings.id, id)).limit(1);
	if (!before) return [];
	const changed =
		next.targetKind !== before.targetKind ||
		next.teamName !== before.teamName ||
		next.channelName !== before.channelName ||
		next.channelType !== before.channelType ||
		next.targetFolder !== before.targetFolder ||
		next.areaId !== before.areaId;
	return changed ? [...new Set([before.areaId, next.areaId])].filter((a): a is string => !!a) : [];
}

export async function updateMapping(id: string, input: MappingInput) {
	const db = getDb();
	const [before] = await db.select().from(mappings).where(eq(mappings.id, id)).limit(1);
	if (!before) return null;
	const next = targetColumns(input);
	// Ändert sich das Ziel oder der Bereich, muss neu bestätigt werden
	const targetChanged =
		next.targetKind !== before.targetKind ||
		next.teamName !== before.teamName ||
		next.channelName !== before.channelName ||
		next.channelType !== before.channelType ||
		next.targetFolder !== before.targetFolder;
	const areaChanged = next.areaId !== before.areaId;
	const status =
		(targetChanged || areaChanged) && (before.status === 'agreed' || before.status === 'released')
			? 'draft'
			: before.status;
	const [after] = await db
		.update(mappings)
		.set({ ...next, status, updatedAt: new Date() })
		.where(eq(mappings.id, id))
		.returning();
	// Geändertes Ziel oder anderer Bereich: Die betroffenen Bereiche müssen neu freigeben
	if (targetChanged || areaChanged) {
		for (const areaId of new Set([before.areaId, next.areaId])) {
			if (areaId) await reopenArea(areaId);
		}
	}
	return { before, after };
}

/**
 * Warum sich die Zeile nicht mehr löschen lässt; null, wenn es geht. Ist das Ziel in Microsoft 365
 * angelegt, bliebe es ohne Zeile zurück, und fileshift wüsste nicht mehr, was dort liegt. Soll der
 * Ordner nicht mehr umziehen, bekommt die Zeile ein anderes Ziel (etwa die neue Ablage).
 */
export async function mappingDeleteProblem(id: string): Promise<string | null> {
	const [row] = await getDb()
		.select({ status: mappings.status })
		.from(mappings)
		.where(eq(mappings.id, id))
		.limit(1);
	return row && ['provisioned', 'migrated', 'done'].includes(row.status)
		? 'Für diesen Ordner ist das Ziel in Microsoft 365 schon angelegt. Die Zeile lässt sich nicht mehr löschen; gib ihr stattdessen ein anderes Ziel.'
		: null;
}

export async function deleteMapping(id: string) {
	const [row] = await getDb().delete(mappings).where(eq(mappings.id, id)).returning();
	return row ?? null;
}

export async function mappingExists(sourceId: string, sourcePath: string): Promise<boolean> {
	const [row] = await getDb()
		.select({ id: mappings.id })
		.from(mappings)
		.where(and(eq(mappings.sourceId, sourceId), eq(mappings.sourcePath, sourcePath)))
		.limit(1);
	return !!row;
}

const KINDS: TargetKind[] = ['team', 'archive', 'nas'];
const CHANNEL_TYPES: ChannelType[] = ['standard', 'private', 'shared'];

/** Liest die Zielangaben aus einem Formular und prüft sie. */
/**
 * Ein Team oder Archiv gehört immer genau einem Bereich. Gibt den Namen des Bereichs zurück,
 * dem das Ziel schon gehört; null, wenn es frei ist. `exceptId` ist die Zeile, die gerade geändert wird.
 */
export async function teamOwner(
	target: { targetKind: TargetKind; teamName: string; areaId: string | null },
	exceptId: string | null = null
): Promise<string | null> {
	if (target.targetKind === 'nas' || !target.areaId || !target.teamName.trim()) return null;
	const rows = await getDb()
		.select({ id: mappings.id, areaId: mappings.areaId, areaName: areas.name })
		.from(mappings)
		.innerJoin(areas, eq(areas.id, mappings.areaId))
		.where(
			and(
				eq(mappings.targetKind, target.targetKind),
				sql`lower(trim(${mappings.teamName})) = ${target.teamName.trim().toLowerCase()}`
			)
		);
	const other = rows.find((r) => r.areaId !== target.areaId && r.id !== exceptId);
	return other?.areaName ?? null;
}

/** Ziele, die sich heute mehrere Bereiche teilen (aus der Zeit vor dieser Regel). */
export async function sharedTeams() {
	const rows = await getDb()
		.select({
			kind: mappings.targetKind,
			name: sql<string>`min(trim(${mappings.teamName}))`,
			areas: sql<string[]>`array_agg(distinct ${areas.name} order by ${areas.name})`
		})
		.from(mappings)
		.innerJoin(areas, eq(areas.id, mappings.areaId))
		.where(sql`${mappings.targetKind} <> 'nas' and ${mappings.teamName} is not null`)
		.groupBy(mappings.targetKind, sql`lower(trim(${mappings.teamName}))`)
		.having(sql`count(distinct ${mappings.areaId}) > 1`);
	return rows.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

export async function parseMappingForm(form: FormData, exceptId: string | null = null) {
	const text = (key: string) => String(form.get(key) ?? '').trim();
	const kind = text('targetKind') as TargetKind;
	const type = text('channelType') as ChannelType;
	const area = text('areaId');
	const input: MappingInput = {
		targetKind: KINDS.includes(kind) ? kind : 'team',
		teamName: text('teamName'),
		channelName: text('channelName'),
		channelType: CHANNEL_TYPES.includes(type) ? type : 'standard',
		targetFolder: text('targetFolder'),
		areaId: area || null
	};
	const errors = validateTarget(input);
	if (input.areaId) {
		const known = isUuid(input.areaId)
			? await getDb().select({ id: areas.id }).from(areas).where(eq(areas.id, input.areaId))
			: [];
		if (known.length === 0) errors.areaId = 'Diesen Bereich gibt es nicht (mehr).';
	}
	if (!errors.teamName && !errors.areaId) {
		const owner = await teamOwner(input, exceptId);
		if (owner)
			errors.teamName = `„${input.teamName.trim()}“ gehört schon zum Bereich „${owner}“. Ein Team oder Archiv gehört immer genau einem Bereich: Wähle einen anderen Namen oder denselben Bereich.`;
	}
	return { input, errors };
}

/** Ziele der Zeilen einer Quelle: für Vorschläge beim Zuordnen von Hand. */
export function mappingsOfSource(sourceId: string) {
	return getDb()
		.select({
			sourcePath: mappings.sourcePath,
			targetKind: mappings.targetKind,
			teamName: mappings.teamName
		})
		.from(mappings)
		.where(eq(mappings.sourceId, sourceId));
}
