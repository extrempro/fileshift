/** Scan-Aufträge einreihen: auf Knopfdruck und nach Zeitplan (täglich). */
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { getDb } from '../db/index.ts';
import { jobs, scans, sources } from '../db/schema.ts';
import { getSetting } from '../settings.ts';

/** Läuft oder wartet schon ein Scan? */
export async function scanPending(): Promise<boolean> {
	const [row] = await getDb()
		.select({ id: jobs.id })
		.from(jobs)
		.where(and(eq(jobs.type, 'scan'), inArray(jobs.status, ['queued', 'running'])))
		.limit(1);
	return !!row;
}

export interface ScanStatus {
	state: 'idle' | 'queued' | 'running';
	startedAt: string | null;
	progress: {
		phase?: string;
		files?: number;
		folders?: number;
		done?: number;
		total?: number;
	} | null;
}

/** Stand für die Fortschrittsanzeige: wartet ein Scan, läuft einer, und in welchem Schritt? */
export async function scanStatus(): Promise<ScanStatus> {
	if (!(await scanPending())) return { state: 'idle', startedAt: null, progress: null };
	const [running] = await getDb()
		.select({ startedAt: scans.startedAt, stats: scans.stats })
		.from(scans)
		.where(eq(scans.status, 'running'))
		.orderBy(desc(scans.startedAt))
		.limit(1);
	if (!running) return { state: 'queued', startedAt: null, progress: null };
	const progress = (running.stats as { progress?: ScanStatus['progress'] }).progress ?? null;
	return { state: 'running', startedAt: running.startedAt.toISOString(), progress };
}

/** Reiht einen Scan ein, wenn keiner läuft oder wartet. */
export async function requestScan(accountId: string | null): Promise<'queued' | 'already'> {
	if (await scanPending()) return 'already';
	await getDb().insert(jobs).values({ type: 'scan', payload: {}, createdBy: accountId });
	return 'queued';
}

/** Stunde des täglichen Scans (0–23, Zeitzone des Containers), null = aus. */
export function scheduleHour(setting: unknown): number | null {
	if (setting === null || setting === undefined) return 2;
	if (typeof setting !== 'object') return 2;
	const s = setting as { enabled?: unknown; hour?: unknown };
	if (s.enabled === false) return null;
	const h = Number(s.hour);
	return Number.isInteger(h) && h >= 0 && h <= 23 ? h : 2;
}

/** Ist der tägliche Scan fällig? (ab der eingestellten Stunde, einmal je Tag) */
export function isDue(hour: number | null, now: Date, lastStart: Date | null): boolean {
	if (hour === null || now.getHours() < hour) return false;
	const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	return !lastStart || lastStart < dayStart;
}

/** Vom Worker jede Minute aufgerufen. */
export async function enqueueDueScan(now = new Date()): Promise<boolean> {
	const db = getDb();
	const hour = scheduleHour(await getSetting<unknown>('scan.schedule', null));
	const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	const [today] = await db
		.select({ startedAt: scans.startedAt })
		.from(scans)
		.where(gte(scans.startedAt, dayStart))
		.limit(1);
	if (!isDue(hour, now, today?.startedAt ?? null)) return false;
	const [{ n }] = await db
		.select({ n: sql<number>`count(*)::int` })
		.from(sources)
		.where(eq(sources.active, true));
	if (n === 0) return false;
	// Auch ein heute schon eingereihter (auch fehlgeschlagener) Auftrag zählt, sonst Endlosschleife
	const [queuedToday] = await db
		.select({ id: jobs.id })
		.from(jobs)
		.where(and(eq(jobs.type, 'scan'), gte(jobs.createdAt, dayStart)))
		.limit(1);
	if (queuedToday) return false;
	return (await requestScan(null)) === 'queued';
}
