/** Vorschläge laden und übernehmen (docs/spec.md, Abschnitt 8). */
import { and, eq, gt, inArray, isNotNull, sql } from 'drizzle-orm';
import { assignRole, createArea, listAreas } from './areas.ts';
import { getDb } from './db/index.ts';
import { accounts, folders, principals, sources, splitFolders } from './db/schema.ts';
import {
	createMapping,
	findScannedFolder,
	latestScanId,
	needsMapping,
	teamOwner
} from './mappings.ts';
import { aclDepth, type FolderAcl } from './scan/acl.ts';
import { loadPattern } from './provision-plan.ts';
import { getSetting } from './settings.ts';
import { buildSuggestions, type SuggestFolder, type Suggestion } from './suggest.ts';

const hasEntries = (acl: unknown): acl is FolderAcl =>
	!!acl && Array.isArray((acl as FolderAcl).entries);

const key = (sourceId: string, path: string) => `${sourceId}\n${path}`;

/**
 * Vorschläge für alle Ordner ohne Mapping-Zeile aus dem letzten Scan: oberste
 * Ebene und Ordner direkt unter einem Sammelordner.
 */
export async function loadSuggestions(): Promise<Suggestion[]> {
	const db = getDb();
	const scanId = await latestScanId();
	if (!scanId) return [];
	const depthRead = aclDepth(await getSetting<unknown>('scan.acl', null));
	const columns = {
		sourceId: folders.sourceId,
		sourceName: sources.name,
		path: folders.path,
		depth: folders.depth,
		filesTotal: folders.filesTotal,
		foldersTotal: folders.foldersTotal,
		bytesTotal: folders.bytesTotal,
		inactiveShare3y: folders.inactiveShare3y,
		acl: folders.acl
	};
	const [topRows, subRows, containerRows] = await Promise.all([
		db
			.select(columns)
			.from(folders)
			.innerJoin(sources, eq(sources.id, folders.sourceId))
			.where(and(eq(folders.scanId, scanId), needsMapping))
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
					sql`not exists (select 1 from mapping m where m.source_id = "folder"."source_id" and m.source_path = "folder"."path")`
				)
			),
		// Rechte der Sammelordner: gelten für Unterordner ohne eigene Rechte
		db
			.select({ sourceId: folders.sourceId, path: folders.path, acl: folders.acl })
			.from(folders)
			.innerJoin(
				splitFolders,
				and(eq(splitFolders.sourceId, folders.sourceId), eq(splitFolders.path, folders.path))
			)
			.where(eq(folders.scanId, scanId))
	]);
	const containerAcl = new Map(
		containerRows.filter((c) => hasEntries(c.acl)).map((c) => [key(c.sourceId, c.path), c])
	);
	/** Rechte des nächsten Sammelordners darüber, der eigene gespeicherte Rechte hat */
	const inherited = (sourceId: string, path: string) => {
		const parts = path.split('/');
		while (parts.length > 1) {
			parts.pop();
			const hit = containerAcl.get(key(sourceId, parts.join('/')));
			if (hit) return hit;
		}
		return null;
	};
	const toFolder = (r: (typeof topRows)[number]): SuggestFolder => {
		const notes: string[] = [];
		let acl = hasEntries(r.acl) ? r.acl : null;
		if (!acl && r.depth > 1) {
			// Ohne eigene Rechte gilt, was der Sammelordner vererbt
			const from = inherited(r.sourceId, r.path);
			acl = (from?.acl as FolderAcl | undefined) ?? null;
			if (acl && r.depth > depthRead) {
				notes.push(
					`Die Rechte dieser Ebene wurden nicht gelesen (Ordnertiefe für Berechtigungen: ${depthRead}). Gezeigt sind die Rechte von „${from!.path}“. Erhöhe die Tiefe in den Einstellungen auf mindestens ${r.depth + 1} und scanne neu.`
				);
			}
		}
		if (acl && r.depth === depthRead && r.foldersTotal > 0) {
			notes.push(
				`Die Unterordner wurden nicht auf eigene Rechte geprüft (Ordnertiefe für Berechtigungen: ${depthRead}). Für Vorschläge zu privaten Kanälen erhöhe die Tiefe in den Einstellungen und scanne neu.`
			);
		}
		return {
			sourceId: r.sourceId,
			sourceName: r.sourceName,
			path: r.path,
			filesTotal: r.filesTotal,
			bytesTotal: r.bytesTotal.toString(),
			inactiveShare3y: r.inactiveShare3y,
			acl,
			subfolders: r.foldersTotal,
			notes
		};
	};
	const tops = topRows.map(toFolder);
	const subs = subRows
		.map((r): SuggestFolder => ({
			sourceId: r.sourceId,
			sourceName: r.sourceName,
			path: r.path,
			filesTotal: r.filesTotal,
			bytesTotal: r.bytesTotal.toString(),
			inactiveShare3y: r.inactiveShare3y,
			acl: hasEntries(r.acl) ? r.acl : null
		}))
		.filter((f) => f.acl);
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
	return buildSuggestions(tops, subs, principalRows, accountRows, await loadPattern());
}

export interface ApplyChoice {
	/** Pfade der privaten Kanäle, die mit angelegt werden sollen */
	channelPaths: string[];
	/** Verantwortliche Person aus den Vorschlägen, oder null */
	ownerId: string | null;
}

export type ApplyResult =
	| { ok: true; areaId: string; areaName: string; mappings: number; ownerId: string | null }
	| { ok: false; reason: 'gone' | 'review' | 'team' };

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

	// Ein Team oder Archiv gehört immer genau einem Bereich
	const kind = s.kind === 'archive' ? 'archive' : 'team';
	if (await teamOwner({ targetKind: kind, teamName: s.teamName, areaId: 'neu' })) {
		return { ok: false, reason: 'team' };
	}

	// Name des Bereichs: wie der Ordner; bei Gleichheit mit Zähler
	const taken = new Set((await listAreas()).map((a) => a.name.toLowerCase()));
	const baseName =
		(path.split('/').pop() ?? path).replace(/\s+/g, ' ').trim().slice(0, 74) || 'Bereich';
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

/** Sammelordner mit Stand aus dem letzten Scan. */
export async function listSplitFolders() {
	const db = getDb();
	const scanId = await latestScanId();
	const rows = await db
		.select({
			sourceId: splitFolders.sourceId,
			sourceName: sources.name,
			path: splitFolders.path,
			folderId: folders.id,
			filesDirect: folders.filesDirect
		})
		.from(splitFolders)
		.innerJoin(sources, eq(sources.id, splitFolders.sourceId))
		.leftJoin(
			folders,
			and(
				eq(folders.sourceId, splitFolders.sourceId),
				eq(folders.path, splitFolders.path),
				scanId ? eq(folders.scanId, scanId) : sql`false`
			)
		)
		.orderBy(sources.name, splitFolders.path);
	return rows.map((r) => ({
		sourceId: r.sourceId,
		sourceName: r.sourceName,
		path: r.path,
		/** Der Ordner fehlt im letzten Scan */
		missing: scanId !== null && r.folderId === null,
		/** Dateien direkt im Sammelordner: Sie haben kein Ziel */
		filesDirect: r.filesDirect ?? 0
	}));
}

export type SplitResult = 'ok' | 'gone' | 'mapped' | 'empty';

/**
 * Macht einen Ordner zum Sammelordner: Er braucht selbst keine Zuordnung mehr,
 * dafür jeder seiner Unterordner.
 */
export async function splitFolder(sourceId: string, path: string): Promise<SplitResult> {
	const db = getDb();
	const scanId = await latestScanId();
	if (!scanId) return 'gone';
	const [row] = await db
		.select({ foldersTotal: folders.foldersTotal, open: needsMapping })
		.from(folders)
		.where(and(eq(folders.scanId, scanId), eq(folders.sourceId, sourceId), eq(folders.path, path)))
		.limit(1);
	if (!row) return 'gone';
	if (!row.open) return 'mapped';
	if (row.foldersTotal === 0) return 'empty';
	await db.insert(splitFolders).values({ sourceId, path }).onConflictDoNothing();
	return 'ok';
}

/** Hebt die Aufteilung auf. Zeilen für Unterordner bleiben bestehen. */
export async function unsplitFolder(sourceId: string, path: string): Promise<boolean> {
	const rows = await getDb()
		.delete(splitFolders)
		.where(and(eq(splitFolders.sourceId, sourceId), eq(splitFolders.path, path)))
		.returning();
	return rows.length > 0;
}
