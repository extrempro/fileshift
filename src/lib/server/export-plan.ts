/**
 * Export eines Bereichs für Migration Manager (docs/spec.md, Abschnitt 11).
 *
 * Je zugeordnetem Ordner entsteht eine Zeile: Quellordner → Dateiordner des Kanals.
 * Migration Manager kopiert jeden Ordner vollständig. Was darin nicht an dieses Ziel
 * gehört (Unterordner mit eigenem Ziel, Dateien, die laut Schritt 4 nicht umziehen),
 * steht deshalb in einer zweiten Liste: der Nacharbeit am Ziel.
 */
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import {
	formatBytes,
	SPECIAL_DECISIONS,
	SPECIAL_RULES,
	type SpecialDecision
} from '../findings.ts';
import { moveLight } from '../storage.ts';
import { describeTargetPlain } from '../mapping.ts';
import {
	DEFAULT_LIBRARY,
	isUnder,
	joinFolders,
	nearest,
	splitFolderUrl,
	toMigrationCsv,
	uncJoin,
	validateLibraryName
} from '../migration-csv.ts';
import { baselineChanges } from './baseline.ts';
import { areaFindingGroups } from './area-view.ts';
import { within } from './db/paths.ts';
import { getDb } from './db/index.ts';
import {
	areas,
	exportSnapshots,
	findings,
	mappings,
	provisionedChannels,
	sources,
	specialDecisions
} from './db/schema.ts';
import { parseSnapshotRows, staleTargets } from '../export-diff.ts';
import { latestScanId, toTarget } from './mappings.ts';
import { csvCell } from './report.ts';
import { getSetting, setSetting } from './settings.ts';
import { loadStorage } from './storage.ts';
import { areaForecasts } from './move.ts';

/** Entscheidungen aus Schritt 4, bei denen die Dateien nicht ans Ziel gehören. */
const STAYS: string[] = ['keep_nas'];
const PROVISIONED = ['provisioned', 'migrated', 'done'];

export async function loadLibraryName(): Promise<string> {
	const stored = await getSetting<unknown>('export.library', null);
	return typeof stored === 'string' && !validateLibraryName(stored)
		? stored.trim()
		: DEFAULT_LIBRARY;
}

export async function saveLibraryName(name: string, accountId: string) {
	const before = await loadLibraryName();
	await setSetting('export.library', name.trim(), accountId);
	return { before, after: name.trim() };
}

export interface ExportRow {
	mappingId: string;
	areaId: string;
	areaName: string;
	sourceName: string;
	sourcePath: string;
	/** Quellordner aus Sicht des Migrations-Agenten */
	source: string;
	/** Ziel in Worten */
	target: string;
	site: string;
	folder: string;
	/** Warum die Zeile noch nicht exportiert werden kann; leer = bereit */
	problems: string[];
}

export interface SkippedRow {
	areaName: string;
	sourceName: string;
	sourcePath: string;
	reason: string;
}

export interface Leftover {
	areaName: string;
	sourceName: string;
	/** Ordner oder Datei auf dem Laufwerk */
	path: string;
	kind: 'folder' | 'file';
	reason: string;
	/** Wo der Eintrag nach dem Kopieren am Ziel liegt */
	site: string;
	targetPath: string;
	/**
	 * An derselben Stelle (oder darin, oder darüber) liegt auch das Ziel einer anderen Zeile:
	 * Dann darf dort nichts automatisch entfernt werden.
	 */
	conflict: boolean;
}

export interface AreaExport {
	area: { id: string; name: string; phase: string };
	library: string;
	rows: ExportRow[];
	skipped: SkippedRow[];
	leftovers: Leftover[];
	/** Die Dateiliste von der ersten Kopie hat mehr Abweichungen, als auf einmal gezeigt werden */
	baselineTruncated: boolean;
	/** Reicht der Platz in SharePoint nicht, steht hier warum; sonst null */
	storageProblem: string | null;
	ready: boolean;
}

const reasonOf = (decision: string) =>
	SPECIAL_DECISIONS[decision as SpecialDecision]?.label ?? decision;

/** Alles, was der Export eines Bereichs braucht; null, wenn es den Bereich nicht gibt. */
export async function areaExport(areaId: string): Promise<AreaExport | null> {
	const db = getDb();
	const areaRows = await db.select().from(areas).where(eq(areas.id, areaId)).limit(1);
	if (areaRows.length === 0) return null;
	const area = { id: areaRows[0].id, name: areaRows[0].name, phase: areaRows[0].phase };
	const library = await loadLibraryName();
	const empty: AreaExport = {
		area,
		library,
		rows: [],
		skipped: [],
		leftovers: [],
		baselineTruncated: false,
		storageProblem: null,
		ready: false
	};
	const areaIds = areaRows.map((a) => a.id);
	const areaById = new Map(areaRows.map((a) => [a.id, a]));

	const own = await db
		.select()
		.from(mappings)
		.where(inArray(mappings.areaId, areaIds))
		.orderBy(mappings.sourcePath);
	if (own.length === 0) return empty;
	const sourceIds = [...new Set(own.map((m) => m.sourceId))];
	const [sourceRows, allRows, decisions] = await Promise.all([
		db.select().from(sources).where(inArray(sources.id, sourceIds)),
		// Auch Zeilen anderer Bereiche: Sie können in einem exportierten Ordner liegen
		db
			.select()
			.from(mappings)
			.where(inArray(mappings.sourceId, sourceIds))
			.orderBy(mappings.sourcePath),
		db.select().from(specialDecisions).where(inArray(specialDecisions.areaId, areaIds))
	]);
	const sourceById = new Map(sourceRows.map((s) => [s.id, s]));
	const decisionOf = (areaId: string, key: string) =>
		decisions.find((d) => d.areaId === areaId && d.groupKey === key)?.decision ?? '';

	// Offene Blocker je Bereich: auch nach der Freigabe können neue dazukommen
	const blockers = new Map<string, number>();
	for (const id of areaIds) {
		const f = await areaFindingGroups(id);
		blockers.set(id, (f?.blockers ?? 0) + (f?.unreadable ?? 0));
	}

	const rows: ExportRow[] = [];
	const skipped: SkippedRow[] = [];
	const exported = new Map<string, ExportRow>();
	for (const m of own) {
		const area = areaById.get(m.areaId!)!;
		const source = sourceById.get(m.sourceId)!;
		const base = { areaName: area.name, sourceName: source.name, sourcePath: m.sourcePath };
		if (m.targetKind === 'nas') {
			skipped.push({ ...base, reason: 'Kommt in die neue Ablage (Zuordnung)' });
			continue;
		}
		const problems: string[] = [];
		if (area.releaseStatus !== 'released') problems.push('Bereich ist nicht freigegeben');
		const open = blockers.get(area.id) ?? 0;
		if (open > 0) problems.push(`${open} offene Blocker im Bereich`);
		const address = m.targetSiteUrl ? splitFolderUrl(m.targetSiteUrl) : null;
		if (!PROVISIONED.includes(m.status)) {
			problems.push(
				m.targetKind === 'archive'
					? 'Archiv ist noch nicht angelegt'
					: 'Team oder Kanal ist noch nicht angelegt'
			);
		} else if (!m.targetSiteUrl) {
			problems.push('Adresse des Dateiordners fehlt (Seite „Teams“)');
		} else if (!address) {
			problems.push('Adresse des Dateiordners ist keine SharePoint-Adresse');
		}
		const row: ExportRow = {
			mappingId: m.id,
			areaId: area.id,
			...base,
			source: uncJoin(source.uncPath, m.sourcePath),
			target: describeTargetPlain(toTarget(m)).place,
			site: address?.site ?? '',
			folder: address ? joinFolders(address.folder, m.targetFolder ?? '') : '',
			problems
		};
		rows.push(row);
		exported.set(m.id, row);
	}

	// Heutige Ziele der Zeilen anderer Bereiche (alle Laufwerke): Was sie berührt, entfernt
	// fileshift nie selbst, auch wenn es aus Sicht dieses Bereichs nicht ans Ziel gehört
	const ownIds = new Set(own.map((m) => m.id));
	const otherTargets = (
		await db
			.select({
				id: mappings.id,
				targetSiteUrl: mappings.targetSiteUrl,
				targetFolder: mappings.targetFolder
			})
			.from(mappings)
			.where(isNotNull(mappings.targetSiteUrl))
	).flatMap((m) => {
		const a = !ownIds.has(m.id) && m.targetSiteUrl ? splitFolderUrl(m.targetSiteUrl) : null;
		return a ? [{ site: a.site, folder: joinFolders(a.folder, m.targetFolder ?? '') }] : [];
	});
	const touchesOther = (site: string, targetPath: string) =>
		otherTargets.some(
			(o) =>
				o.site.toLowerCase() === site.toLowerCase() &&
				(isUnder(o.folder.toLowerCase(), targetPath.toLowerCase()) ||
					isUnder(targetPath.toLowerCase(), o.folder.toLowerCase()))
		);

	// Nacharbeit 1: Ordner mit eigener Zeile, die in einem exportierten Ordner liegen
	const leftovers: Leftover[] = [];
	const add = (
		parent: (typeof allRows)[number],
		path: string,
		kind: Leftover['kind'],
		reason: string
	) => {
		const row = exported.get(parent.id);
		if (!row) return;
		const targetPath = joinFolders(row.folder, path.slice(parent.sourcePath.length));
		const conflict =
			rows.some(
				(r) =>
					r !== row &&
					r.site === row.site &&
					(isUnder(r.folder, targetPath) || isUnder(targetPath, r.folder))
			) || touchesOther(row.site, targetPath);
		leftovers.push({
			areaName: row.areaName,
			sourceName: row.sourceName,
			path,
			kind,
			reason,
			site: row.site,
			targetPath,
			conflict
		});
	};
	const bySource = (sourceId: string) => allRows.filter((r) => r.sourceId === sourceId);
	for (const n of allRows) {
		const parent = nearest(n.sourcePath, bySource(n.sourceId), true);
		if (!parent) continue;
		const stays = n.targetKind === 'nas' || !exported.has(n.id);
		add(
			parent,
			n.sourcePath,
			'folder',
			n.targetKind === 'nas'
				? 'Kommt in die neue Ablage'
				: stays && areaById.has(n.areaId ?? '')
					? 'Zieht nicht mit um (Schritt 4)'
					: `Eigenes Ziel: ${describeTargetPlain(toTarget(n)).place}`
		);
	}

	// Nacharbeit 2: Dateien, die laut Schritt 4 nicht ans Ziel gehören
	const scanId = await latestScanId();
	const staying = decisions.filter((d) => SPECIAL_RULES[d.groupKey] && STAYS.includes(d.decision));
	if (scanId && staying.length > 0) {
		const found = await db
			.select({ sourceId: findings.sourceId, path: findings.path, rule: findings.rule })
			.from(findings)
			.where(
				and(
					eq(findings.scanId, scanId),
					eq(findings.status, 'open'),
					inArray(findings.sourceId, sourceIds),
					inArray(findings.rule, [...new Set(staying.map((d) => d.groupKey))]),
					// Ordner der exportierten Bereiche als feste Werte: So greift der Index über den Pfad
					sql`(${sql.join(
						own.map(
							(m) =>
								sql`("finding"."source_id" = ${m.sourceId} and ${within('finding', m.sourcePath)})`
						),
						sql` or `
					)})`
				)
			)
			.orderBy(findings.path);
		for (const f of found) {
			const parent = nearest(f.path, bySource(f.sourceId));
			if (!parent?.areaId) continue;
			const decision = decisionOf(parent.areaId, f.rule);
			if (!STAYS.includes(decision)) continue;
			add(parent, f.path, 'file', `${SPECIAL_RULES[f.rule].title}: ${reasonOf(decision)}`);
		}
	}
	// Nacharbeit 3: seit der ersten Kopie in der Quelle gelöscht, umbenannt oder verschoben
	let baselineTruncated = false;
	if (scanId) {
		const { changes, truncated } = await baselineChanges(area.id, scanId);
		baselineTruncated = truncated;
		for (const c of changes) {
			const candidates = bySource(c.sourceId);
			// Fehlt ein zugeordneter Ordner selbst, ist die Zuordnung kaputt, nicht das Ziel zu leeren
			if (candidates.some((r) => r.sourcePath === c.path)) continue;
			const parent = nearest(c.path, candidates);
			if (!parent || parent.areaId !== area.id) continue;
			add(
				parent,
				c.path,
				c.isFolder ? 'folder' : 'file',
				c.nowAt
					? `Seit der ersten Kopie umbenannt oder verschoben (jetzt: ${c.nowAt})`
					: 'Seit der ersten Kopie gelöscht'
			);
		}
	}
	// Nacharbeit 4: Ziele aus früheren Exporten, die heute keine Zeile mehr haben. Die Kopie dort
	// bliebe sonst liegen, auch wenn der Ordner jetzt woanders hingehört (etwa in einen privaten Kanal)
	const [snapshots, channelRows] = await Promise.all([
		db
			.select({ rows: exportSnapshots.rows })
			.from(exportSnapshots)
			.where(eq(exportSnapshots.areaId, area.id)),
		db.select({ folderUrl: provisionedChannels.folderUrl }).from(provisionedChannels)
	]);
	if (snapshots.length > 0) {
		const roots = channelRows.flatMap((c) => {
			const a = c.folderUrl ? splitFolderUrl(c.folderUrl) : null;
			return a ? [{ site: a.site, folder: a.folder }] : [];
		});
		for (const t of staleTargets(
			snapshots.map((x) => parseSnapshotRows(x.rows)),
			rows,
			roots,
			otherTargets
		)) {
			leftovers.push({
				areaName: area.name,
				sourceName: t.sourceName,
				path: t.sourcePath,
				kind: 'folder',
				reason: t.now
					? `Ziel seit einem früheren Export geändert (jetzt: ${t.now})`
					: 'Zieht nicht mehr um, stand aber schon in einem Export',
				site: t.site,
				targetPath: t.folder,
				conflict: t.conflict
			});
		}
	}

	// Was in einem Ordner liegt, der schon auf der Liste steht, nicht noch einmal nennen
	const folders = leftovers.filter((l) => l.kind === 'folder');
	const unique = leftovers.filter(
		(l) =>
			!folders.some(
				(f) =>
					f !== l &&
					f.site === l.site &&
					f.targetPath !== l.targetPath &&
					isUnder(l.targetPath, f.targetPath)
			)
	);

	// Speicher: Liegt freier Platz minus Bedarf des Bereichs unter der Reserve, wird nicht exportiert
	const [forecasts, storage] = await Promise.all([areaForecasts(), loadStorage()]);
	const need = Number(forecasts.get(area.id) ?? 0n);
	const light = moveLight(storage.state, need, area.phase);
	const storageProblem =
		light.light === 'short' || light.light === 'tight'
			? `Der Platz in SharePoint reicht nicht: Der Bereich braucht etwa ${formatBytes(need)}, frei sind ${formatBytes(storage.state.freeBytes ?? 0)}. Bis zur Sicherheitsreserve fehlen ${formatBytes(light.missingBytes)}.`
			: null;

	return {
		area,
		library,
		rows,
		skipped,
		leftovers: unique,
		baselineTruncated,
		storageProblem,
		ready: rows.length > 0 && rows.every((r) => r.problems.length === 0) && storageProblem === null
	};
}

/** Die Datei für den Massen-Upload. Nur aufrufen, wenn der Export bereit ist. */
export function migrationCsv(plan: AreaExport): string {
	return migrationCsvOf([plan]);
}

/** Eine Datei für mehrere Bereiche auf einmal. Nur mit Plänen aufrufen, die bereit sind. */
export function migrationCsvOf(plans: AreaExport[]): string {
	return toMigrationCsv(
		plans.flatMap((plan) =>
			plan.rows.map((r) => ({
				source: r.source,
				site: r.site,
				library: plan.library,
				folder: r.folder
			}))
		)
	);
}

/** Nacharbeit am Ziel als Liste für Excel (Semikolon, BOM). */
export function leftoversCsv(plan: AreaExport): string {
	const head = [
		'Bereich',
		'Laufwerk',
		'Pfad auf dem Laufwerk',
		'Art',
		'Grund',
		'Site',
		'Pfad am Ziel'
	];
	const lines = [head.map(csvCell).join(';')];
	for (const l of plan.leftovers) {
		lines.push(
			[
				l.areaName,
				l.sourceName,
				l.path,
				l.kind === 'folder' ? 'Ordner' : 'Datei',
				l.reason,
				l.site,
				l.targetPath
			]
				.map(csvCell)
				.join(';')
		);
	}
	return '﻿' + lines.join('\r\n') + '\r\n';
}
