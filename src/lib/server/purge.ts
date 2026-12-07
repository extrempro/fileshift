/**
 * Löschen der alten Ordner eines Bereichs sechs Monate nach „abgeschlossen“: Plan, Skript und der
 * Stand, den die IT-Verwaltung nach jedem Lauf einträgt. fileshift führt nichts auf der NAS aus.
 */
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { formatDay } from '../move.ts';
import {
	buildPurgeScript,
	currentPurgeStep,
	isPurgeablePath,
	lockScriptParts,
	parsePurgeResult,
	purgeDueAt,
	purgeProblems,
	type PurgeMode,
	type PurgeState
} from '../purge.ts';
import { isBelow } from '../setup.ts';
import { dropBaseline } from './baseline.ts';
import { getDb } from './db/index.ts';
import { areas, mappings, writeLocks } from './db/schema.ts';

const hash = (v: string) => createHash('sha256').update(v).digest('hex');

/** Plan für einen Bereich: welche Ordner gelöscht werden und was dem im Weg steht. */
export async function purgePlan(areaId: string, now = new Date()) {
	const db = getDb();
	const [area] = await db.select().from(areas).where(eq(areas.id, areaId)).limit(1);
	if (!area) return null;
	const [lock] = await db.select().from(writeLocks).where(eq(writeLocks.areaId, areaId)).limit(1);
	const dueAt = purgeDueAt(area.doneAt);
	const problems: string[] = [];
	if (area.phase !== 'done')
		problems.push('Der Stand des Bereichs ist noch nicht „abgeschlossen“.');
	else if (dueAt && dueAt > now)
		problems.push(`Die alten Ordner bleiben bis ${formatDay(dueAt)} schreibgeschützt stehen.`);

	// Gelöscht wird nur, was der Schreibschutz gesperrt hat: dieselben Ordner, derselbe Eintrag
	const parts =
		lock?.script && lock.lockedAt && lock.checkedAt ? lockScriptParts(lock.script) : null;
	if (!parts || !parts.entry || parts.folders.length === 0) {
		problems.push(
			'Der Schreibschutz von fileshift steht für diesen Bereich nicht. Das Skript löscht nur Ordner, an denen er steht.'
		);
	}
	const folders = parts?.folders ?? [];
	for (const f of folders) {
		if (!isPurgeablePath(f)) problems.push(`„${f}“ ist kein Ordner, den das Skript löschen darf.`);
	}

	// Liegt unter einem Ordner des Bereichs ein Ordner eines anderen Bereichs, verschwindet er mit.
	// Das geht erst, wenn auch dessen Frist abgelaufen ist.
	const rows = await db
		.select({
			areaId: mappings.areaId,
			sourceId: mappings.sourceId,
			path: mappings.sourcePath,
			areaName: areas.name,
			phase: areas.phase,
			doneAt: areas.doneAt
		})
		.from(mappings)
		.leftJoin(areas, eq(areas.id, mappings.areaId));
	const own = rows.filter((r) => r.areaId === areaId);
	for (const other of rows) {
		if (other.areaId === areaId || !other.areaId) continue;
		const parent = own.find((o) => o.sourceId === other.sourceId && isBelow(other.path, o.path));
		if (!parent) continue;
		const otherDue = purgeDueAt(other.doneAt);
		if (other.phase !== 'done' || !otherDue || otherDue > now) {
			problems.push(
				`Unter „${parent.path}“ liegt „${other.path}“ des Bereichs „${other.areaName}“. ` +
					(other.phase !== 'done'
						? 'Dieser Bereich ist noch nicht abgeschlossen.'
						: `Seine alten Ordner bleiben bis ${formatDay(otherDue!)} stehen.`)
			);
		}
	}

	const token = hash(JSON.stringify({ purge: true, entry: parts?.entry ?? '', folders })).slice(
		0,
		8
	);
	const built = buildPurgeScript({
		title: area.name,
		token,
		entry: parts?.entry ?? '',
		folders
	});
	return {
		area: { id: area.id, name: area.name, phase: area.phase },
		doneAt: area.doneAt,
		dueAt,
		folders,
		problems,
		script: built.script,
		token
	};
}

export const purgeScriptHash = hash;

/** Plan, Stand und aktueller Schritt zusammen. */
export async function purgeView(areaId: string, now = new Date()) {
	const plan = await purgePlan(areaId, now);
	if (!plan) return null;
	const [row] = await getDb()
		.select()
		.from(writeLocks)
		.where(eq(writeLocks.areaId, areaId))
		.limit(1);
	const state: PurgeState = {
		token: row?.purgeToken ?? null,
		probeAt: row?.purgeProbeAt ?? null,
		purgedAt: row?.purgedAt ?? null,
		checkedAt: row?.purgeCheckedAt ?? null
	};
	const keptCount = row?.purgeScript ? lockScriptParts(row.purgeScript).folders.length : 0;
	return {
		plan,
		state,
		step: currentPurgeStep(state, { problems: plan.problems.length, token: plan.token }),
		kept:
			row?.purgeScript && row.purgeToken
				? {
						token: row.purgeToken,
						count: keptCount,
						hash: hash(row.purgeScript),
						script: row.purgeScript,
						stale: !row.purgedAt && row.purgeToken !== plan.token
					}
				: null
	};
}

export type PurgeActionResult = { ok: true } | { ok: false; error: string; problems?: string[] };
const no = (error: string, problems: string[] = []): PurgeActionResult => ({
	ok: false,
	error,
	problems
});

const save = async (
	areaId: string,
	values: Partial<typeof writeLocks.$inferInsert>,
	actor: string
) =>
	getDb()
		.update(writeLocks)
		.set({ ...values, updatedBy: actor, updatedAt: new Date() })
		.where(eq(writeLocks.areaId, areaId));

/** Schritt 2: hält das Skript fest. Bis gelöscht ist, darf es neu erzeugt werden. */
export async function keepPurgeScript(areaId: string, actor: string): Promise<PurgeActionResult> {
	const view = await purgeView(areaId);
	if (!view) return no('Diesen Bereich gibt es nicht.');
	if (view.state.purgedAt)
		return no('Die Ordner sind schon gelöscht; das Skript bleibt, wie es ist.');
	if (view.plan.problems.length > 0) return no('Vorher muss Schritt 1 erledigt sein.');
	await save(
		areaId,
		{
			purgeScript: view.plan.script,
			purgeToken: view.plan.token,
			purgeProbeAt: null,
			purgeCheckedAt: null
		},
		actor
	);
	return { ok: true };
}

/**
 * Die IT trägt die Zeile „ERGEBNIS …“ ein. Nur ein Ergebnis, das zum festgehaltenen Skript und
 * zur Erwartung passt, zählt.
 */
export async function submitPurgeResult(
	areaId: string,
	mode: PurgeMode,
	text: string,
	actor: string
): Promise<PurgeActionResult> {
	const view = await purgeView(areaId);
	if (!view) return no('Diesen Bereich gibt es nicht.');
	if (!view.kept || view.kept.stale) return no('Es gibt kein gültiges festgehaltenes Skript.');
	const due =
		(mode === 'probe' && view.step === 3) ||
		(mode === 'delete' && view.step === 4) ||
		(mode === 'check' && view.step >= 5);
	if (!due) return no('Dieser Schritt ist gerade nicht dran.');
	// Vor dem Löschen gilt der Plan von heute: Läuft eine Frist wieder, ist der Schritt gesperrt
	if (mode !== 'check' && view.plan.problems.length > 0)
		return no('Vorher muss Schritt 1 erledigt sein.', view.plan.problems);
	const result = parsePurgeResult(text);
	if (!result)
		return no('Darin steht keine Zeile „ERGEBNIS …“. Bitte die letzte Zeile der Ausgabe einfügen.');
	const problems = purgeProblems(result, {
		mode,
		token: view.kept.token,
		count: view.kept.count
	});
	if (problems.length > 0) return no('Das Ergebnis passt nicht zur Erwartung.', problems);
	const now = new Date();
	if (mode === 'probe') await save(areaId, { purgeProbeAt: now }, actor);
	else if (mode === 'delete') await save(areaId, { purgedAt: now, purgeCheckedAt: null }, actor);
	else {
		await save(areaId, { purgeCheckedAt: now }, actor);
		// Die alten Ordner sind weg: Die Dateiliste von der ersten Kopie braucht niemand mehr
		await dropBaseline(areaId);
	}
	return { ok: true };
}

/** Sind die alten Ordner des Bereichs gelöscht (und geprüft)? */
export async function isPurged(areaId: string): Promise<boolean> {
	const [row] = await getDb()
		.select({ purgedAt: writeLocks.purgedAt })
		.from(writeLocks)
		.where(eq(writeLocks.areaId, areaId))
		.limit(1);
	return !!row?.purgedAt;
}
