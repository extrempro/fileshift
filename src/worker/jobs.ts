/**
 * Warteschlange für Hintergrundaufträge (Tabelle job).
 * Mehrere Worker sind möglich: Aufträge werden mit FOR UPDATE SKIP LOCKED geholt.
 */
import { sql } from 'drizzle-orm';
import { getDb } from '../lib/server/db/index.ts';
import { jobs } from '../lib/server/db/schema.ts';

export interface ClaimedJob {
	id: string;
	type: string;
	payload: unknown;
	attempts: number;
}

export interface JobContext {
	/** Zeigt an, dass der Auftrag noch läuft (lange Aufträge regelmäßig aufrufen). */
	touch: () => Promise<void>;
}

export type JobHandler = (payload: unknown, ctx: JobContext) => Promise<void>;

export const MAX_ATTEMPTS = 3;

export async function enqueue(type: string, payload: unknown = {}, runAfter = new Date()) {
	await getDb().insert(jobs).values({ type, payload, runAfter });
}

export async function claimNext(): Promise<ClaimedJob | null> {
	const rows = await getDb().execute(sql`
		update job set status = 'running', locked_at = now(), attempts = attempts + 1
		where id = (
			select id from job
			where status = 'queued' and run_after <= now()
			order by run_after
			for update skip locked
			limit 1
		)
		returning id, type, payload, attempts`);
	const row = rows[0] as unknown as ClaimedJob | undefined;
	return row ?? null;
}

export async function finish(id: string) {
	await getDb().execute(
		sql`update job set status = 'done', finished_at = now(), error = null where id = ${id}`
	);
}

/** Fehlgeschlagen: bis MAX_ATTEMPTS mit wachsendem Abstand erneut versuchen. */
export async function fail(job: ClaimedJob, err: unknown) {
	const message = (err instanceof Error ? err.message : String(err)).slice(0, 2000);
	if (job.attempts < MAX_ATTEMPTS) {
		const delaySeconds = 60 * 2 ** (job.attempts - 1);
		await getDb().execute(sql`
			update job set status = 'queued', error = ${message},
			run_after = now() + make_interval(secs => ${delaySeconds})
			where id = ${job.id}`);
	} else {
		await getDb().execute(
			sql`update job set status = 'failed', finished_at = now(), error = ${message} where id = ${job.id}`
		);
	}
}

/** Laufenden Auftrag als lebendig melden, damit requeueStale ihn nicht neu einreiht. */
export async function touch(id: string) {
	await getDb().execute(
		sql`update job set locked_at = now() where id = ${id} and status = 'running'`
	);
}

/** Aufträge, die beim Absturz eines Workers hängen geblieben sind, wieder einreihen. */
export async function requeueStale(minutes = 30) {
	await getDb().execute(sql`
		update job set status = 'queued', locked_at = null
		where status = 'running' and locked_at < now() - make_interval(mins => ${minutes})`);
}
