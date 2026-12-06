/** Umzug je Bereich: Stand, Termine, Frist und Speicherbedarf (docs/spec.md, Abschnitte 9 und 11). */
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { VERSION_SURCHARGE, forecastBytes, type MovePhase, type PhaseFacts } from '../move.ts';
import { areaStatus } from '../stations.ts';
import { largest, moveLight } from '../storage.ts';
import { areasOverview } from './area-release.ts';
import { getDb } from './db/index.ts';
import { areas, folders, mappings, requests, writeLocks } from './db/schema.ts';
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
			bytes: folders.bytesTotal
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
			bytes: Number(r.bytes)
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

/** Je Bereich: Ordner, Ziele in Teams (und wie viele schon angelegt sind), offene Rückfragen. */
export async function areaWork() {
	const db = getDb();
	const [m, r, locks, done] = await Promise.all([
		db
			.select({
				areaId: mappings.areaId,
				mappings: sql<number>`count(*)::int`,
				targets: sql<number>`count(*) filter (where ${mappings.targetKind} <> 'nas')::int`,
				targetsReady: sql<number>`count(*) filter (where ${mappings.targetKind} <> 'nas' and ${mappings.status} in ('provisioned', 'migrated', 'done'))::int`
			})
			.from(mappings)
			.where(isNotNull(mappings.areaId))
			.groupBy(mappings.areaId),
		db
			.select({ areaId: requests.areaId, n: sql<number>`count(*)::int` })
			.from(requests)
			.where(eq(requests.status, 'open'))
			.groupBy(requests.areaId),
		db
			.select({
				areaId: writeLocks.areaId,
				locked: sql<boolean>`${writeLocks.lockedAt} is not null and ${writeLocks.checkedAt} is not null`,
				purged: sql<boolean>`${writeLocks.purgedAt} is not null`
			})
			.from(writeLocks),
		db.select({ id: areas.id, doneAt: areas.doneAt }).from(areas).where(isNotNull(areas.doneAt))
	]);
	const locked = new Set(locks.filter((l) => l.locked).map((l) => l.areaId));
	const purged = new Set(locks.filter((l) => l.purged).map((l) => l.areaId));
	const doneAt = new Map(done.map((d) => [d.id, d.doneAt]));
	const open = new Map(r.map((x) => [x.areaId, x.n]));
	const out = new Map<
		string,
		{
			mappings: number;
			targets: number;
			targetsReady: number;
			openRequests: number;
			writeLocked: boolean;
			doneAt: Date | null;
			purged: boolean;
		}
	>();
	for (const x of m) {
		out.set(x.areaId!, {
			mappings: x.mappings,
			targets: x.targets,
			targetsReady: x.targetsReady,
			openRequests: open.get(x.areaId!) ?? 0,
			writeLocked: locked.has(x.areaId!),
			doneAt: doneAt.get(x.areaId!) ?? null,
			purged: purged.has(x.areaId!)
		});
	}
	for (const [areaId, n] of open) {
		if (!out.has(areaId))
			out.set(areaId, {
				mappings: 0,
				targets: 0,
				targetsReady: 0,
				openRequests: n,
				writeLocked: locked.has(areaId),
				doneAt: doneAt.get(areaId) ?? null,
				purged: purged.has(areaId)
			});
	}
	return out;
}

const NO_WORK = {
	mappings: 0,
	targets: 0,
	targetsReady: 0,
	openRequests: 0,
	writeLocked: false,
	doneAt: null,
	purged: false
};

/** Stand des Bereichs und was für einen Wechsel des Stands zählt; null, wenn es ihn nicht gibt. */
export async function phaseFacts(
	areaId: string
): Promise<{ phase: MovePhase; facts: PhaseFacts } | null> {
	const [move, work] = await Promise.all([moveOfArea(areaId), areaWork()]);
	if (!move) return null;
	const w = work.get(areaId) ?? NO_WORK;
	return {
		phase: move.phase,
		facts: {
			released: move.released,
			targets: w.targets,
			targetsReady: w.targetsReady,
			writeLocked: w.writeLocked,
			purged: w.purged
		}
	};
}

/** Stationen, Statuswort und nächster Schritt eines Bereichs (für die Seite je Bereich). */
export async function statusOfArea(areaId: string) {
	const [[overview], [row], work] = await Promise.all([
		areasOverview(areaId),
		getDb().select({ phase: areas.phase }).from(areas).where(eq(areas.id, areaId)).limit(1),
		areaWork()
	]);
	if (!overview || !row) return null;
	return areaStatus({
		...overview,
		...(work.get(areaId) ?? NO_WORK),
		phase: row.phase as MovePhase
	});
}

/** Alle Bereiche mit Stand, Terminen, Frist und Speicherbedarf, für die Übersicht der IT. */
export async function listMoves() {
	const db = getDb();
	const [rows, overview, forecasts, storage, big, work] = await Promise.all([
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
		areaLargestFolders(),
		areaWork()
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
			largest: big.get(a.id) ?? [],
			/** Stationen, Status in einem Wort und was als Nächstes zu tun ist */
			status: areaStatus({
				...a,
				...(work.get(a.id) ?? NO_WORK),
				phase: r.phase as MovePhase
			})
		};
	});
}

export async function setAreaPhase(areaId: string, phase: MovePhase) {
	const db = getDb();
	const [before] = await db
		.select({ phase: areas.phase, doneAt: areas.doneAt })
		.from(areas)
		.where(eq(areas.id, areaId))
		.limit(1);
	if (!before) return null;
	const now = new Date();
	// Ab „abgeschlossen“ laufen die sechs Monate bis zum Löschen der alten Ordner; wer den Stand
	// zurücksetzt, hält die Frist an, und sie beginnt beim nächsten „abgeschlossen“ neu
	const doneAt = phase === 'done' ? (before.phase === 'done' ? before.doneAt : now) : null;
	await db.update(areas).set({ phase, doneAt, updatedAt: now }).where(eq(areas.id, areaId));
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
