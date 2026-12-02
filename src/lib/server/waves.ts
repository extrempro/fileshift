/** Wellen verwalten (docs/spec.md, Abschnitte 9 und 11). */
import { and, eq, isNull, sql } from 'drizzle-orm';
import { VERSION_SURCHARGE, forecastBytes, type WaveInput, type WavePhase } from '../waves.ts';
import { areasOverview } from './area-release.ts';
import { getDb } from './db/index.ts';
import { areas, folders, mappings, waves } from './db/schema.ts';
import { latestScanId } from './mappings.ts';
import { waveLight } from '../storage.ts';
import { loadStorage } from './storage.ts';

/** Geschätzter Speicherbedarf je Welle in Bytes, mit Aufschlag für Versionen. */
export async function waveForecasts(): Promise<Map<string, bigint>> {
	const db = getDb();
	const scanId = await latestScanId();
	const [waveRows, areaRows, mappingRows] = await Promise.all([
		db.select({ id: waves.id }).from(waves),
		db.select({ id: areas.id, waveId: areas.waveId }).from(areas),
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
	const waveOf = new Map(areaRows.map((a) => [a.id, a.waveId]));
	const out = new Map<string, bigint>();
	for (const w of waveRows) {
		// Alle Zeilen einbeziehen, damit verschachtelte Ordner anderer Wellen abgezogen werden
		const raw = forecastBytes(
			mappingRows.map((m) => ({
				sourceId: m.sourceId,
				sourcePath: m.sourcePath,
				bytes: m.bytes ?? null,
				counts: m.targetKind !== 'nas' && !!m.areaId && waveOf.get(m.areaId) === w.id
			}))
		);
		out.set(w.id, raw + (raw * BigInt(Math.round(VERSION_SURCHARGE * 100))) / 100n);
	}
	return out;
}

/** Alle Wellen mit ihren Bereichen, Stand und Speicherbedarf. */
export async function listWaves() {
	const db = getDb();
	const [waveRows, areaRows, overview, forecasts, storage] = await Promise.all([
		db
			.select()
			.from(waves)
			.orderBy(sql`${waves.cutoverDate} nulls last`, waves.name),
		db.select({ id: areas.id, waveId: areas.waveId }).from(areas),
		areasOverview(),
		waveForecasts(),
		loadStorage()
	]);
	const waveOf = new Map(areaRows.map((a) => [a.id, a.waveId]));
	const inWave = (waveId: string | null) =>
		overview.filter((a) => (waveOf.get(a.id) ?? null) === waveId);
	const forecast = (waveId: string) => forecasts.get(waveId) ?? 0n;
	return {
		waves: waveRows.map((w) => {
			const own = inWave(w.id);
			return {
				id: w.id,
				name: w.name,
				phase: w.phase as WavePhase,
				cutoverDate: w.cutoverDate,
				dueDate: w.dueDate,
				areas: own,
				released: own.filter((a) => a.released).length,
				blockers: own.reduce((n, a) => n + a.blockers, 0),
				/** Geschätzter Speicherbedarf in SharePoint, mit Aufschlag für Versionen */
				forecastBytes: forecast(w.id).toString(),
				/** Reicht der Platz in SharePoint? Nur vor der Erstkopie bewertet */
				storage: waveLight(storage.state, Number(forecast(w.id)), w.phase)
			};
		}),
		unassigned: inWave(null)
	};
}

export async function createWave(input: WaveInput) {
	const [row] = await getDb().insert(waves).values(input).returning();
	return row;
}

export async function updateWave(id: string, input: WaveInput) {
	const db = getDb();
	const [before] = await db.select().from(waves).where(eq(waves.id, id)).limit(1);
	if (!before) return null;
	const [after] = await db.update(waves).set(input).where(eq(waves.id, id)).returning();
	return { before, after };
}

export async function setWavePhase(id: string, phase: WavePhase) {
	const db = getDb();
	const [before] = await db
		.select({ phase: waves.phase })
		.from(waves)
		.where(eq(waves.id, id))
		.limit(1);
	if (!before) return null;
	await db.update(waves).set({ phase }).where(eq(waves.id, id));
	return { before: before.phase, after: phase };
}

/** Löscht die Welle. Ihre Bereiche bleiben bestehen und stehen danach ohne Welle da. */
export async function deleteWave(id: string) {
	const [row] = await getDb().delete(waves).where(eq(waves.id, id)).returning();
	return row ?? null;
}

/** Ordnet einen Bereich einer Welle zu oder nimmt ihn heraus (waveId null). */
export async function assignAreaToWave(areaId: string, waveId: string | null) {
	const db = getDb();
	if (waveId) {
		const [wave] = await db
			.select({ id: waves.id })
			.from(waves)
			.where(eq(waves.id, waveId))
			.limit(1);
		if (!wave) return null;
	}
	const [before] = await db
		.select({ waveId: areas.waveId })
		.from(areas)
		.where(eq(areas.id, areaId))
		.limit(1);
	if (!before) return null;
	await db.update(areas).set({ waveId, updatedAt: new Date() }).where(eq(areas.id, areaId));
	return { before: before.waveId, after: waveId };
}

/** Welle eines Bereichs, für die Bereichsansicht. */
export async function waveOfArea(areaId: string) {
	const [row] = await getDb()
		.select({
			name: waves.name,
			phase: waves.phase,
			cutoverDate: waves.cutoverDate,
			dueDate: waves.dueDate
		})
		.from(areas)
		.innerJoin(waves, eq(waves.id, areas.waveId))
		.where(eq(areas.id, areaId))
		.limit(1);
	return row ? { ...row, phase: row.phase as WavePhase } : null;
}

/** Bereiche ohne Welle (für Auswahllisten). */
export function areasWithoutWave() {
	return getDb()
		.select({ id: areas.id, name: areas.name })
		.from(areas)
		.where(isNull(areas.waveId))
		.orderBy(areas.name);
}
