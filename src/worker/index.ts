/**
 * Worker: führt Hintergrundaufträge aus (Scan, Graph, Abgleich – folgen in
 * späteren Etappen) und erledigt regelmäßige Aufgaben.
 * Start: node src/worker/index.ts (Node 26, Type Stripping).
 */
import { sql } from 'drizzle-orm';
import { closeDb, getDb } from '../lib/server/db/index.ts';
import { runMigrations } from '../lib/server/db/migrate.ts';
import { purgeExpiredSessions } from '../lib/server/auth/session.ts';
import { claimNext, fail, finish, requeueStale, type JobHandler } from './jobs.ts';

const handlers: Record<string, JobHandler> = {
	/** Prüfauftrag ohne Wirkung, z. B. für den Test der Warteschlange */
	noop: async () => {}
};

const POLL_MS = 2000;
const HOUSEKEEPING_MS = 10 * 60 * 1000;
let running = true;

async function heartbeat() {
	await getDb().execute(sql`
		insert into setting (key, value) values ('worker.heartbeat', to_jsonb(now()))
		on conflict (key) do update set value = excluded.value, updated_at = now()`);
}

async function housekeeping() {
	await purgeExpiredSessions();
	await requeueStale();
	await heartbeat();
}

async function loop() {
	let lastHousekeeping = 0;
	while (running) {
		try {
			if (Date.now() - lastHousekeeping > HOUSEKEEPING_MS) {
				await housekeeping();
				lastHousekeeping = Date.now();
			}
			const job = await claimNext();
			if (!job) {
				await new Promise((r) => setTimeout(r, POLL_MS));
				continue;
			}
			const handler = handlers[job.type];
			try {
				if (!handler) throw new Error(`Unbekannter Auftrag: ${job.type}`);
				await handler(job.payload);
				await finish(job.id);
			} catch (err) {
				console.error(`Auftrag ${job.type} (${job.id}) fehlgeschlagen:`, err);
				await fail(job, err);
			}
		} catch (err) {
			console.error('Fehler im Worker:', err);
			await new Promise((r) => setTimeout(r, POLL_MS * 5));
		}
	}
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
	process.on(signal, () => {
		running = false;
	});
}

await runMigrations(process.env.MIGRATIONS_DIR ?? './drizzle');
console.log('Worker gestartet');
await loop();
await closeDb();
console.log('Worker beendet');
