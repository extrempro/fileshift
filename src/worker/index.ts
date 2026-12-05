/**
 * Worker: führt Hintergrundaufträge aus (Scan; Graph und Abgleich folgen in
 * späteren Etappen) und erledigt regelmäßige Aufgaben wie den täglichen Scan.
 * Start: node src/worker/index.ts (Node 26, Type Stripping).
 */
import { sql } from 'drizzle-orm';
import { closeDb, getDb } from '../lib/server/db/index.ts';
import { runMigrations } from '../lib/server/db/migrate.ts';
import { purgeExpiredSessions } from '../lib/server/auth/session.ts';
import { readPermissions } from '../lib/server/scan/permissions.ts';
import { recheckArea } from '../lib/server/scan/recheck.ts';
import { runScan } from '../lib/server/scan/scan.ts';
import { enqueueDueScan } from '../lib/server/scan/queue.ts';
import { deleteSourceNow } from '../lib/server/source-delete.ts';
import { snapshotIfDue } from '../lib/server/stats.ts';
import { refreshStorage } from '../lib/server/storage.ts';
import { claimNext, fail, finish, requeueStale, touch, type JobHandler } from './jobs.ts';

const handlers: Record<string, JobHandler> = {
	/** Prüfauftrag ohne Wirkung, z. B. für den Test der Warteschlange */
	noop: async () => {},
	/** Vollständiger Scan aller aktiven Quellen */
	scan: async (_payload, ctx) => {
		await runScan({ touch: ctx.touch, afterWalk: readPermissions });
	},
	/** Quelle mit allem löschen, was fileshift dazu gespeichert hat */
	delete_source: async (payload) => {
		const p = (payload ?? {}) as { sourceId?: unknown; accountId?: unknown };
		if (typeof p.sourceId !== 'string') throw new Error('Löschen ohne Quelle');
		await deleteSourceNow(p.sourceId, typeof p.accountId === 'string' ? p.accountId : null);
	},
	/** Nachprüfung der Namen und Pfadlängen in den Ordnern eines Bereichs */
	recheck: async (payload, ctx) => {
		const areaId = (payload as { areaId?: unknown } | null)?.areaId;
		if (typeof areaId !== 'string') throw new Error('Nachprüfung ohne Bereich');
		await recheckArea(areaId, { touch: ctx.touch });
	}
};

const POLL_MS = 2000;
const HOUSEKEEPING_MS = 10 * 60 * 1000;
const SCHEDULE_MS = 60 * 1000;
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
	// Belegten Speicher in SharePoint einmal am Tag nachlesen; Fehler stehen in der Anzeige
	await refreshStorage().catch((err) => console.error('Speicherbericht:', err));
	// Stand des Projekts für den Verlauf in der Statistik festhalten
	await snapshotIfDue().catch((err) => console.error('Statistik:', err));
}

async function loop() {
	let lastHousekeeping = 0;
	let lastSchedule = 0;
	while (running) {
		try {
			if (Date.now() - lastSchedule > SCHEDULE_MS) {
				await enqueueDueScan();
				lastSchedule = Date.now();
			}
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
				await handler(job.payload, { touch: () => touch(job.id) });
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
