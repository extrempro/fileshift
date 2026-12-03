/**
 * Quelle löschen: entfernt die Quelle mit allem, was fileshift dazu gespeichert hat
 * (gescannte Ordner und Dateien, Funde, Zuordnungen samt Berichten). Auf dem Laufwerk
 * selbst wird nichts angefasst. Das Löschen läuft im Worker, weil es bei großen Quellen dauert.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { audit } from './audit.ts';
import { getDb } from './db/index.ts';
import { files, findings, folders, jobs, mappings, sources } from './db/schema.ts';

/** Ab diesen Ständen gibt es am Ziel schon ein Team oder einen Kanal zu dieser Quelle. */
const PROVISIONED = ['provisioned', 'migrated', 'done'];
const count = sql<number>`count(*)::int`;

const pendingFor = (id: string) =>
	and(
		eq(jobs.type, 'delete_source'),
		inArray(jobs.status, ['queued', 'running']),
		sql`${jobs.payload}->>'sourceId' = ${id}`
	);

/** Was an einer Quelle hängt und ob sie gelöscht werden darf. */
export async function sourceUsage(id: string) {
	const db = getDb();
	const [source] = await db.select().from(sources).where(eq(sources.id, id)).limit(1);
	if (!source) return null;
	const [[f], [fi], [fo], [m], [p], [pending]] = await Promise.all([
		db.select({ n: count }).from(files).where(eq(files.sourceId, id)),
		db.select({ n: count }).from(findings).where(eq(findings.sourceId, id)),
		db.select({ n: count }).from(folders).where(eq(folders.sourceId, id)),
		db.select({ n: count }).from(mappings).where(eq(mappings.sourceId, id)),
		db
			.select({ n: count })
			.from(mappings)
			.where(and(eq(mappings.sourceId, id), inArray(mappings.status, PROVISIONED))),
		db.select({ n: count }).from(jobs).where(pendingFor(id))
	]);
	return {
		source,
		files: f.n,
		findings: fi.n,
		folders: fo.n,
		mappings: m.n,
		/** Zeilen, für die schon ein Team oder Kanal angelegt ist: Dann bleibt nur Pausieren */
		provisioned: p.n,
		/** Das Löschen ist schon angestoßen */
		pending: pending.n > 0
	};
}

/** Quellen, deren Löschen angestoßen ist. */
export async function pendingSourceDeletions(): Promise<Set<string>> {
	const rows = await getDb()
		.select({ id: sql<string>`${jobs.payload}->>'sourceId'` })
		.from(jobs)
		.where(and(eq(jobs.type, 'delete_source'), inArray(jobs.status, ['queued', 'running'])));
	return new Set(rows.map((r) => r.id));
}

/**
 * Stößt das Löschen an: Die Quelle wird sofort pausiert, damit kein Scan sie mehr erfasst,
 * und der Worker löscht sie. Der Name muss zur Bestätigung stimmen.
 */
export async function requestSourceDeletion(
	id: string,
	confirmName: string,
	accountId: string
): Promise<'queued' | 'not-found' | 'wrong-name' | 'provisioned' | 'already'> {
	const usage = await sourceUsage(id);
	if (!usage) return 'not-found';
	if (usage.pending) return 'already';
	if (usage.provisioned > 0) return 'provisioned';
	if (confirmName.trim() !== usage.source.name) return 'wrong-name';
	const db = getDb();
	await db.update(sources).set({ active: false }).where(eq(sources.id, id));
	await db
		.insert(jobs)
		.values({ type: 'delete_source', payload: { sourceId: id, accountId }, createdBy: accountId });
	await audit({
		accountId,
		action: 'quelle.loeschen_angestossen',
		objectType: 'source',
		objectId: id,
		before: {
			name: usage.source.name,
			files: usage.files,
			findings: usage.findings,
			folders: usage.folders,
			mappings: usage.mappings
		}
	});
	return 'queued';
}

/** Löscht die Quelle. Vom Worker aufgerufen; prüft die Sperre noch einmal. */
export async function deleteSourceNow(id: string, accountId: string | null): Promise<boolean> {
	const usage = await sourceUsage(id);
	if (!usage) return false;
	if (usage.provisioned > 0) {
		throw new Error('Zu dieser Quelle ist inzwischen ein Team oder Kanal angelegt.');
	}
	const db = getDb();
	// Die großen Tabellen zuerst und einzeln: so bleibt jede Anweisung überschaubar
	await db.delete(files).where(eq(files.sourceId, id));
	await db.delete(findings).where(eq(findings.sourceId, id));
	await db.delete(folders).where(eq(folders.sourceId, id));
	await db.delete(sources).where(eq(sources.id, id));
	await audit({
		accountId,
		action: 'quelle.geloescht',
		objectType: 'source',
		objectId: id,
		before: { name: usage.source.name }
	});
	return true;
}
