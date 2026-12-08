/**
 * Schreibschutz der alten Ordner eines Bereichs am Tag des Umzugs: Plan, Skript und der Stand,
 * den die IT-Verwaltung nach jedem Lauf einträgt. fileshift führt nichts auf der NAS aus.
 */
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { isBelow } from '../setup.ts';
import { isScriptSafePath, nasPathOfUnc } from '../share-move.ts';
import {
	buildLockScript,
	currentLockStep,
	lockProblems,
	parseLockResult,
	type LockMode,
	type LockState
} from '../write-lock.ts';
import { getDb } from './db/index.ts';
import { alias } from 'drizzle-orm/pg-core';
import { areas, mappings, sources, writeLocks } from './db/schema.ts';
import { loadNasSettings } from './share-move.ts';

/** Plan für einen Bereich: welche Ordner geschützt werden; null, wenn es den Bereich nicht gibt. */
export async function lockPlan(areaId: string) {
	const db = getDb();
	const [area] = await db.select().from(areas).where(eq(areas.id, areaId)).limit(1);
	if (!area) return null;
	const settings = await loadNasSettings();
	const problems: string[] = [];
	const missing: string[] = [];
	if (!settings.volume) missing.push('Volume der NAS');
	if (!settings.lockPrincipal) missing.push('wem das Schreiben verweigert wird');
	if (missing.length > 0) problems.push(`In den Einstellungen fehlt: ${missing.join(', ')}.`);

	const rows = await db
		.select({ sourceId: mappings.sourceId, path: mappings.sourcePath, unc: sources.uncPath })
		.from(mappings)
		.innerJoin(sources, eq(sources.id, mappings.sourceId))
		.where(eq(mappings.areaId, areaId));
	// Ein Ordner unter einem anderen Ordner des Bereichs erbt den Eintrag und braucht keinen eigenen
	const top = rows.filter(
		(r) => !rows.some((o) => o !== r && o.sourceId === r.sourceId && isBelow(r.path, o.path))
	);
	const folders: string[] = [];
	for (const r of top) {
		const base = settings.volume ? nasPathOfUnc(settings.volume, r.unc) : null;
		if (!base) {
			if (settings.volume)
				problems.push(`Für die Quelle von „${r.path}“ lässt sich kein Pfad auf der NAS bilden.`);
			continue;
		}
		const full = `${base}/${r.path}`;
		if (!isScriptSafePath(full.slice(1))) {
			problems.push(`„${r.path}“ enthält Zeichen, die das Skript nicht sicher schreiben kann.`);
			continue;
		}
		if (!folders.includes(full)) folders.push(full);
	}
	folders.sort((a, b) => a.localeCompare(b, 'de'));
	if (rows.length === 0) problems.push('Dem Bereich ist noch kein Ordner zugeordnet.');

	// Der Eintrag wird vererbt: Ein Ordner eines anderen Bereichs unter einem gesperrten Ordner wird
	// mitgesperrt. Das ist nur in Ordnung, wenn jener Bereich selbst schon gesperrt oder umgezogen ist.
	const others = await nestedForeign(areaId, top);

	const token = createHash('sha256')
		.update(JSON.stringify({ principal: settings.lockPrincipal, folders }))
		.digest('hex')
		.slice(0, 8);
	const built = buildLockScript({
		title: area.name,
		token,
		principal: settings.lockPrincipal,
		folders
	});
	return {
		area: { id: area.id, name: area.name, phase: area.phase },
		principal: settings.lockPrincipal,
		folders,
		problems,
		warnings: others,
		script: built.script,
		entry: built.entry,
		token
	};
}

const otherLock = alias(writeLocks, 'other_lock');

/**
 * Ordner anderer Bereiche unter den obersten Ordnern dieses Bereichs, deren Bereich weder selbst
 * gesperrt noch am Tag des Umzugs oder abgeschlossen ist. Je Fund ein Satz.
 */
async function nestedForeign(
	areaId: string,
	top: { sourceId: string; path: string }[]
): Promise<string[]> {
	if (top.length === 0) return [];
	const rows = await getDb()
		.select({
			areaId: mappings.areaId,
			sourceId: mappings.sourceId,
			path: mappings.sourcePath,
			areaName: areas.name,
			phase: areas.phase,
			lockedAt: otherLock.lockedAt,
			checkedAt: otherLock.checkedAt
		})
		.from(mappings)
		.innerJoin(areas, eq(areas.id, mappings.areaId))
		.leftJoin(otherLock, eq(otherLock.areaId, mappings.areaId));
	const out: string[] = [];
	for (const r of rows) {
		if (r.areaId === areaId) continue;
		const parent = top.find((t) => t.sourceId === r.sourceId && isBelow(r.path, t.path));
		if (!parent) continue;
		const safe = (!!r.lockedAt && !!r.checkedAt) || r.phase === 'cutover' || r.phase === 'done';
		if (!safe)
			out.push(
				`Unter „${parent.path}“ liegt „${r.path}“ des Bereichs „${r.areaName}“. Er würde mitgesperrt, obwohl er noch nicht umzieht.`
			);
	}
	return out;
}

export const lockScriptHash = (script: string) => createHash('sha256').update(script).digest('hex');

export async function lockRow(areaId: string) {
	const [row] = await getDb()
		.select()
		.from(writeLocks)
		.where(eq(writeLocks.areaId, areaId))
		.limit(1);
	return row ?? null;
}

/** Plan, Stand und aktueller Schritt zusammen. */
export async function lockView(areaId: string) {
	const plan = await lockPlan(areaId);
	if (!plan) return null;
	const row = await lockRow(areaId);
	const state: LockState = {
		token: row?.token ?? null,
		probeAt: row?.probeAt ?? null,
		lockedAt: row?.lockedAt ?? null,
		checkedAt: row?.checkedAt ?? null
	};
	return {
		plan,
		state,
		unlockedAt: row?.unlockedAt ?? null,
		step: currentLockStep(state, { problems: plan.problems.length, token: plan.token }),
		kept:
			row?.script && row.token
				? {
						token: row.token,
						count: row.folderCount ?? 0,
						hash: lockScriptHash(row.script),
						// Vor dem Setzen: Haben sich die Ordner geändert, braucht es ein neues Skript
						stale: !row.lockedAt && row.token !== plan.token
					}
				: null
	};
}

/** Steht der Schreibschutz und ist er geprüft? Voraussetzung für den Stand „Tag des Umzugs“. */
export async function isWriteLocked(areaId: string): Promise<boolean> {
	const row = await lockRow(areaId);
	return !!row?.lockedAt && !!row.checkedAt;
}

const upsert = async (
	areaId: string,
	values: Partial<typeof writeLocks.$inferInsert>,
	actor: string
) => {
	const set = { ...values, updatedBy: actor, updatedAt: new Date() };
	await getDb()
		.insert(writeLocks)
		.values({ areaId, ...set })
		.onConflictDoUpdate({ target: writeLocks.areaId, set });
};

export type LockActionResult =
	| {
			ok: true;
			/** Der Schutz wurde am Tag des Umzugs aufgehoben: Der Stand steht wieder auf „Ruhephase“ */
			phaseBack?: boolean;
	  }
	| { ok: false; error: string; problems?: string[] };
const no = (error: string, problems: string[] = []): LockActionResult => ({
	ok: false,
	error,
	problems
});

/**
 * Schritt 2: hält das Skript fest. Solange der Schutz nicht gesetzt ist, darf es neu erzeugt werden.
 * Würden Ordner anderer Bereiche mitgesperrt, geht es nur mit einem Grund (`override`).
 */
export async function keepLockScript(
	areaId: string,
	actor: string,
	override: { reason: string } | null = null
): Promise<LockActionResult> {
	const view = await lockView(areaId);
	if (!view) return no('Diesen Bereich gibt es nicht.');
	if (view.state.lockedAt)
		return no('Der Schreibschutz ist schon gesetzt; das Skript bleibt, wie es ist.');
	if (view.plan.problems.length > 0) return no('Vorher muss Schritt 1 erledigt sein.');
	if (view.plan.warnings.length > 0 && !override)
		return no('Ordner anderer Bereiche würden mitgesperrt.', view.plan.warnings);
	await upsert(
		areaId,
		{
			script: view.plan.script,
			token: view.plan.token,
			folderCount: view.plan.folders.length,
			probeAt: null,
			checkedAt: null
		},
		actor
	);
	return { ok: true };
}

/**
 * Die IT trägt die Zeile „ERGEBNIS …“ ein. Nur ein Ergebnis, das zum festgehaltenen Skript und
 * zur Erwartung passt, zählt. „unlock“ geht, sobald der Schutz gesetzt ist, und setzt alles zurück.
 */
export async function submitLockResult(
	areaId: string,
	mode: LockMode,
	text: string,
	actor: string
): Promise<LockActionResult> {
	const view = await lockView(areaId);
	if (!view) return no('Diesen Bereich gibt es nicht.');
	if (!view.kept) return no('Es gibt noch kein festgehaltenes Skript.');
	if (mode === 'unlock' && view.plan.area.phase === 'done')
		return no(
			'Der Umzug ist abgeschlossen. Der Schreibschutz bleibt, bis die alten Ordner gelöscht sind.'
		);
	const due =
		mode === 'unlock'
			? !!view.state.lockedAt
			: (mode === 'probe' && view.step === 3) ||
				(mode === 'lock' && view.step === 4) ||
				(mode === 'check' && view.step >= 5);
	if (!due) return no('Dieser Schritt ist gerade nicht dran.');
	const result = parseLockResult(text);
	if (!result)
		return no('Darin steht keine Zeile „ERGEBNIS …“. Bitte die letzte Zeile der Ausgabe einfügen.');
	const problems = lockProblems(result, {
		mode,
		token: view.kept.token,
		count: view.kept.count
	});
	if (problems.length > 0) return no('Das Ergebnis passt nicht zur Erwartung.', problems);
	const now = new Date();
	if (mode === 'probe') await upsert(areaId, { probeAt: now }, actor);
	else if (mode === 'lock') await upsert(areaId, { lockedAt: now, checkedAt: null }, actor);
	else if (mode === 'check') await upsert(areaId, { checkedAt: now }, actor);
	else
		await upsert(
			areaId,
			{
				script: null,
				token: null,
				folderCount: null,
				probeAt: null,
				lockedAt: null,
				checkedAt: null,
				unlockedAt: now
			},
			actor
		);
	// „Tag des Umzugs“ sagt aus, dass niemand mehr in die alten Ordner schreibt. Ohne Schutz stimmt
	// das nicht mehr: Der Stand geht zurück auf „Ruhephase“
	if (mode === 'unlock' && view.plan.area.phase === 'cutover') {
		await getDb().update(areas).set({ phase: 'quiet', updatedAt: now }).where(eq(areas.id, areaId));
		return { ok: true, phaseBack: true };
	}
	return { ok: true };
}
