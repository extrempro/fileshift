/** Umzug je Bereich: Stand, Termine, Frist und Speicherbedarf (docs/spec.md, Abschnitte 9 und 11). */
import { and, eq, sql } from 'drizzle-orm';
import { VERSION_SURCHARGE, forecastBytes, type MovePhase } from '../move.ts';
import { largest, moveLight } from '../storage.ts';
import { areasOverview } from './area-release.ts';
import { getDb } from './db/index.ts';
import { areas, folders, mappings } from './db/schema.ts';
import { latestScanId } from './mappings.ts';
import { loadStorage } from './storage.ts';

/** Geschätzter Speicherbedarf je Bereich in Bytes, mit Aufschlag für Versionen. */
export async function areaForecasts(): Promise<Map<string, bigint>> {
	const db = getDb();
	const scanId = await latestScanId();
	const [areaRows, mappingRows] = await Promise.all([
		db.select({ id: areas.id }).from(areas),
		db
			.select({
				areaId: mappings.areaId,
				sourceId: mappings.sourceId,
				sourcePath: mappings.sourcePath,
				targetKind: mappings.targetKind,
				bytes: folders.bytesTotal
			})
			.from(mappings)
			.leftJoin(
				folders,
				and(
					eq(folders.sourceId, mappings.sourceId),
					eq(folders.path, mappings.sourcePath),
					scanId ? eq(folders.scanId, scanId) : sql`false`
				)
			)
	]);
	const out = new Map<string, bigint>();
	for (const a of areaRows) {
		// Alle Zeilen einbeziehen, damit verschachtelte Ordner anderer Bereiche abgezogen werden
		const raw = forecastBytes(
			mappingRows.map((m) => ({
				sourceId: m.sourceId,
				sourcePath: m.sourcePath,
				bytes: m.bytes ?? null,
				counts: m.targetKind !== 'nas' && m.areaId === a.id
			}))
		);
		out.set(a.id, raw + (raw * BigInt(Math.round(VERSION_SURCHARGE * 100))) / 100n);
	}
	return out;
}

export interface LargeFolder {
	areaName: string;
	path: string;
	bytes: number;
	old: boolean;
}

/** Die größten zugeordneten Ordner je Bereich: Hilfe, wenn der Platz knapp wird. */
export async function areaLargestFolders(n = 5) {
	const db = getDb();
	const scanId = await latestScanId();
	const out = new Map<string, LargeFolder[]>();
	if (!scanId) return out;
	const rows = await db
		.select({
			areaId: areas.id,
			areaName: areas.name,
			path: mappings.sourcePath,
			bytes: folders.bytesTotal,
			inactiveShare3y: folders.inactiveShare3y
		})
		.from(mappings)
		.innerJoin(areas, eq(areas.id, mappings.areaId))
		.innerJoin(
			folders,
			and(
				eq(folders.scanId, scanId),
				eq(folders.sourceId, mappings.sourceId),
				eq(folders.path, mappings.sourcePath)
			)
		)
		.where(sql`${mappings.targetKind} <> 'nas'`);
	for (const r of rows) {
		const list = out.get(r.areaId) ?? [];
		list.push({
			areaName: r.areaName,
			path: r.path,
			bytes: Number(r.bytes),
			// über 90 % der Dateien seit 3 Jahren unverändert: Kandidat für Archiv oder neue Ablage
			old: (r.inactiveShare3y ?? 0) > 90
		});
		out.set(r.areaId, list);
	}
	for (const [id, list] of out) out.set(id, largest(list, n));
	return out;
}

/** Stand, Termine und Frist eines Bereichs; null, wenn es ihn nicht gibt. */
export async function moveOfArea(areaId: string) {
	const [row] = await getDb()
		.select({
			id: areas.id,
			name: areas.name,
			phase: areas.phase,
			cutoverDate: areas.cutoverDate,
			dueDate: areas.dueDate,
			dueFirst: areas.dueFirst,
			dueNote: areas.dueNote,
			released: sql<boolean>`${areas.releaseStatus} = 'released'`
		})
		.from(areas)
		.where(eq(areas.id, areaId))
		.limit(1);
	return row ? { ...row, phase: row.phase as MovePhase } : null;
}

/** Alle Bereiche mit Stand, Terminen, Frist und Speicherbedarf, für die Übersicht der IT. */
export async function listMoves() {
	const db = getDb();
	const [rows, overview, forecasts, storage, big] = await Promise.all([
		db
			.select({
				id: areas.id,
				phase: areas.phase,
				dueDate: areas.dueDate,
				dueFirst: areas.dueFirst,
				dueNote: areas.dueNote
			})
			.from(areas),
		areasOverview(),
		areaForecasts(),
		loadStorage(),
		areaLargestFolders()
	]);
	const byId = new Map(rows.map((r) => [r.id, r]));
	return overview.map((a) => {
		const r = byId.get(a.id)!;
		const need = forecasts.get(a.id) ?? 0n;
		return {
			...a,
			phase: r.phase as MovePhase,
			dueDate: r.dueDate,
			dueFirst: r.dueFirst,
			dueNote: r.dueNote,
			/** Geschätzter Speicherbedarf in SharePoint, mit Aufschlag für Versionen */
			forecastBytes: need.toString(),
			/** Reicht der Platz in SharePoint? Nur vor der ersten Kopie bewertet */
			storage: moveLight(storage.state, Number(need), r.phase),
			largest: big.get(a.id) ?? []
		};
	});
}

export async function setAreaPhase(areaId: string, phase: MovePhase) {
	const db = getDb();
	const [before] = await db
		.select({ phase: areas.phase })
		.from(areas)
		.where(eq(areas.id, areaId))
		.limit(1);
	if (!before) return null;
	await db.update(areas).set({ phase, updatedAt: new Date() }).where(eq(areas.id, areaId));
	return { before: before.phase, after: phase };
}

export async function setCutoverDate(areaId: string, cutoverDate: Date | null) {
	const db = getDb();
	const [before] = await db
		.select({ cutoverDate: areas.cutoverDate })
		.from(areas)
		.where(eq(areas.id, areaId))
		.limit(1);
	if (!before) return null;
	await db.update(areas).set({ cutoverDate, updatedAt: new Date() }).where(eq(areas.id, areaId));
	return { before: before.cutoverDate, after: cutoverDate };
}

/** Setzt, verlängert oder entfernt die Frist (Werte aus parseDueForm). */
export async function setDue(
	areaId: string,
	next: { dueDate: Date | null; dueFirst: Date | null; dueNote: string | null }
) {
	const db = getDb();
	const [before] = await db
		.select({ dueDate: areas.dueDate, dueFirst: areas.dueFirst, dueNote: areas.dueNote })
		.from(areas)
		.where(eq(areas.id, areaId))
		.limit(1);
	if (!before) return null;
	await db
		.update(areas)
		.set({ ...next, updatedAt: new Date() })
		.where(eq(areas.id, areaId));
	return { before, after: next };
}
