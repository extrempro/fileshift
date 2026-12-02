/** Vorschläge laden und übernehmen (docs/spec.md, Abschnitt 8). */
import { and, eq, gt, inArray, isNotNull, sql } from 'drizzle-orm';
import { assignRole, createArea, listAreas } from './areas.ts';
import { getDb } from './db/index.ts';
import { accounts, folders, principals, sources } from './db/schema.ts';
import { createMapping, findScannedFolder, latestScanId } from './mappings.ts';
import type { FolderAcl } from './scan/acl.ts';
import { buildSuggestions, type SuggestFolder, type Suggestion } from './suggest.ts';

const notMapped = sql`not exists (select 1 from mapping m where m.source_id = ${folders.sourceId} and m.source_path = ${folders.path})`;

const hasEntries = (acl: unknown): acl is FolderAcl =>
	!!acl && Array.isArray((acl as FolderAcl).entries);

/** Vorschläge für alle Ordner der obersten Ebene ohne Mapping-Zeile (letzter Scan). */
export async function loadSuggestions(): Promise<Suggestion[]> {
	const db = getDb();
	const scanId = await latestScanId();
	if (!scanId) return [];
	const columns = {
		sourceId: folders.sourceId,
		sourceName: sources.name,
		path: folders.path,
		filesTotal: folders.filesTotal,
		bytesTotal: folders.bytesTotal,
		inactiveShare3y: folders.inactiveShare3y,
		acl: folders.acl
	};
	const [topRows, subRows] = await Promise.all([
		db
			.select(columns)
			.from(folders)
			.innerJoin(sources, eq(sources.id, folders.sourceId))
			.where(and(eq(folders.scanId, scanId), eq(folders.depth, 1), notMapped))
			.orderBy(sources.name, folders.path),
		db
			.select(columns)
			.from(folders)
			.innerJoin(sources, eq(sources.id, folders.sourceId))
			.where(
				and(
					eq(folders.scanId, scanId),
					gt(folders.depth, 1),
					isNotNull(folders.acl),
					sql`(${folders.acl}->>'explicit')::boolean`,
					notMapped
				)
			)
	]);
	const toFolder = (r: (typeof topRows)[number]): SuggestFolder => ({
		...r,
		bytesTotal: r.bytesTotal.toString(),
		acl: hasEntries(r.acl) ? r.acl : null
	});
	const tops = topRows.map(toFolder);
	const subs = subRows.map(toFolder).filter((f) => f.acl);
	const sids = [
		...new Set([...tops, ...subs].flatMap((f) => f.acl?.entries.map((e) => e.sid) ?? []))
	];
	const [principalRows, accountRows] = await Promise.all([
		sids.length
			? db
					.select({
						sid: principals.sid,
						kind: principals.kind,
						name: principals.name,
						accountId: principals.accountId,
						members: principals.members
					})
					.from(principals)
					.where(inArray(principals.sid, sids))
			: [],
		db
			.select({
				id: accounts.id,
				displayName: accounts.displayName,
				department: accounts.department,
				enabled: accounts.enabled
			})
			.from(accounts)
	]);
	return buildSuggestions(tops, subs, principalRows, accountRows);
}

export interface ApplyChoice {
	/** Pfade der privaten Kanäle, die mit angelegt werden sollen */
	channelPaths: string[];
	/** Verantwortliche Person aus den Vorschlägen, oder null */
	ownerId: string | null;
}

export type ApplyResult =
	| { ok: true; areaId: string; areaName: string; mappings: number; ownerId: string | null }
	| { ok: false; reason: 'gone' | 'review' };

/**
 * Übernimmt den Vorschlag für einen Ordner: legt den Bereich und die Mapping-Zeilen
 * an und weist auf Wunsch die verantwortliche Person zu. Der Vorschlag wird dafür
 * neu berechnet; aus dem Formular kommen nur die Auswahl der Kanäle und der Person.
 */
export async function applySuggestion(
	sourceId: string,
	path: string,
	choice: ApplyChoice
): Promise<ApplyResult> {
	const s = (await loadSuggestions()).find((x) => x.sourceId === sourceId && x.path === path);
	if (!s) return { ok: false, reason: 'gone' };
	if (s.kind === 'review') return { ok: false, reason: 'review' };
	const top = await findScannedFolder(sourceId, path);
	if (!top) return { ok: false, reason: 'gone' };

	// Name des Bereichs: wie der Ordner; bei Gleichheit mit Zähler
	const taken = new Set((await listAreas()).map((a) => a.name.toLowerCase()));
	const baseName = path.replace(/\s+/g, ' ').trim().slice(0, 74) || 'Bereich';
	let areaName = baseName.length < 2 ? `Bereich ${baseName}` : baseName;
	for (let i = 2; taken.has(areaName.toLowerCase()); i++) areaName = `${baseName} (${i})`;
	const area = await createArea(areaName, s.shared);

	await createMapping(sourceId, path, top.inode, {
		targetKind: s.kind === 'archive' ? 'archive' : 'team',
		teamName: s.teamName,
		channelName: '',
		channelType: 'standard',
		targetFolder: '',
		areaId: area.id
	});
	let count = 1;
	for (const c of s.channels) {
		if (!choice.channelPaths.includes(c.path)) continue;
		const sub = await findScannedFolder(sourceId, c.path);
		if (!sub) continue;
		await createMapping(sourceId, c.path, sub.inode, {
			targetKind: 'team',
			teamName: s.teamName,
			channelName: c.name,
			channelType: 'private',
			targetFolder: '',
			areaId: area.id
		});
		count++;
	}
	let ownerId: string | null = null;
	if (choice.ownerId && s.owners.some((o) => o.accountId === choice.ownerId)) {
		if (await assignRole(area.id, choice.ownerId, 'owner')) ownerId = choice.ownerId;
	}
	return { ok: true, areaId: area.id, areaName, mappings: count, ownerId };
}
