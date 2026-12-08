/**
 * Umzugs-Checkliste je Bereich: sammelt den Stand aus Datenbank und Plänen und hält die
 * Bestätigungen der IT fest (src/lib/move-checklist.ts).
 */
import { and, desc, eq, inArray } from 'drizzle-orm';
import {
	buildChecklist,
	type ChecklistFacts,
	type ConfirmKey,
	isConfirmKey
} from '../move-checklist.ts';
import { accounts, moveConfirmations, provisionedTeams, scans, writeLocks } from './db/schema.ts';
import { getDb } from './db/index.ts';
import { exportChanges, latestSnapshot } from './export-diff.ts';
import { areaExport } from './export-plan.ts';
import { areaReconciliation, latestReportCheck } from './migration-reports.ts';
import { areaWork, moveOfArea } from './move.ts';
import { computePlan, memberKey, memberTargets } from './provision-plan.ts';
import { movePlan, moveState } from './share-move.ts';

/** Mitglieder der Teams und Archive des Bereichs, die noch nicht freigeschaltet sind. */
async function membersPending(areaId: string): Promise<number | null> {
	const plan = await computePlan({ areaId, check: false });
	if (plan.teams.length === 0) return 0;
	const db = getDb();
	const rows = await db
		.select({
			nameKey: provisionedTeams.nameKey,
			kind: provisionedTeams.kind,
			added: provisionedTeams.membersAdded
		})
		.from(provisionedTeams)
		.where(
			inArray(
				provisionedTeams.nameKey,
				plan.teams.map((t) => t.name.trim().toLowerCase())
			)
		);
	const targets = plan.teams.flatMap((t) => {
		const row = rows.find((r) => r.kind === t.kind && r.nameKey === t.name.trim().toLowerCase());
		return memberTargets(t).map((m) => ({ key: memberKey(m), accountId: m.accountId, row }));
	});
	if (targets.length === 0) return 0;
	// Gesperrte Konten trägt fileshift nicht ein; sie zählen nicht als offen
	const ids = [...new Set(targets.map((t) => t.accountId))];
	const enabled = new Set(
		(
			await db
				.select({ id: accounts.id })
				.from(accounts)
				.where(and(inArray(accounts.id, ids), eq(accounts.enabled, true)))
		).map((a) => a.id)
	);
	return targets.filter((t) => enabled.has(t.accountId) && !t.row?.added.includes(t.key)).length;
}

/** Die Checkliste eines Bereichs; null, wenn es ihn nicht gibt. */
export async function moveChecklist(areaId: string, now = new Date()) {
	const move = await moveOfArea(areaId);
	if (!move) return null;
	const db = getDb();
	const [work, snapshot, confirmations, [lock], [scan], plan, check] = await Promise.all([
		areaWork(),
		latestSnapshot(areaId),
		db
			.select({
				task: moveConfirmations.task,
				at: moveConfirmations.confirmedAt,
				by: accounts.displayName
			})
			.from(moveConfirmations)
			.leftJoin(accounts, eq(accounts.id, moveConfirmations.confirmedBy))
			.where(eq(moveConfirmations.areaId, areaId)),
		db
			.select({ lockedAt: writeLocks.lockedAt })
			.from(writeLocks)
			.where(eq(writeLocks.areaId, areaId))
			.limit(1),
		db
			.select({ finishedAt: scans.finishedAt })
			.from(scans)
			.where(eq(scans.status, 'done'))
			.orderBy(desc(scans.startedAt))
			.limit(1),
		areaExport(areaId),
		latestReportCheck(areaId)
	]);
	const w = work.get(areaId);
	const rank = { preparation: 0, quiet: 1, cutover: 2, done: 3 }[move.phase];
	// Was erst am Umzugstag zählt, wird erst ab der Ruhephase ermittelt: Es kostet Abfragen
	const late = rank >= 1 && rank < 3;
	const [changes, ablage, ablageState, members, reconcile] = await Promise.all([
		late ? exportChanges(areaId, plan) : null,
		late ? movePlan(areaId) : null,
		late ? moveState(areaId) : null,
		late ? membersPending(areaId).catch(() => null) : null,
		rank >= 2 ? areaReconciliation(areaId) : null
	]);
	const confirmed: ChecklistFacts['confirmed'] = {};
	for (const c of confirmations) {
		if (isConfirmKey(c.task)) confirmed[c.task] = { at: c.at, by: c.by ?? null };
	}
	const lockedAt = lock?.lockedAt ?? null;
	const facts: ChecklistFacts = {
		phase: move.phase,
		released: move.released,
		cutoverDate: move.cutoverDate,
		targets: w?.targets ?? 0,
		targetsReady: w?.targetsReady ?? 0,
		exported: !!snapshot,
		confirmed,
		writeLocked: w?.writeLocked ?? false,
		scanAfterLock:
			!!lockedAt && !!scan?.finishedAt && scan.finishedAt.getTime() > lockedAt.getTime(),
		compareClean: changes
			? !!changes.snapshot &&
				changes.diff.added.length + changes.diff.changed.length + changes.diff.removed.length ===
					0 &&
				changes.newFolders.length === 0
			: null,
		ablageItems: ablage?.areas.find((a) => a.id === areaId)?.items ?? 0,
		ablageDone: !!ablageState?.doneAt,
		membersPending: members,
		reportsComplete: reconcile?.complete ?? false,
		reportCheck: check ? { at: check.at, clean: check.clean } : null,
		lockedAt,
		leftovers: plan?.leftovers.length ?? 0,
		doneAt: w?.doneAt ?? null,
		purged: w?.purged ?? false
	};
	return {
		area: {
			id: move.id,
			name: move.name,
			phase: move.phase,
			cutoverDate: move.cutoverDate,
			released: move.released
		},
		phases: buildChecklist(facts, now)
	};
}

/**
 * Warum die Aufgabe `key` am Umzugstag noch warten muss; null, wenn sie dran ist, erledigt ist
 * oder der Bereich schon abgeschlossen ist. Für Aktionen außerhalb der Checkliste (Nacharbeit
 * entfernen, Mitglieder freischalten), damit dort dieselbe Reihenfolge gilt.
 */
export async function cutoverWait(
	areaId: string,
	key: 'cleanup' | 'members',
	now = new Date()
): Promise<string | null> {
	const list = await moveChecklist(areaId, now);
	if (!list) return 'Den Bereich gibt es nicht mehr.';
	if (list.area.phase === 'done') return null;
	if (list.area.phase !== 'cutover') {
		return key === 'cleanup'
			? 'Entfernt wird erst am Tag des Umzugs, nach dem letzten Lauf und der neuen Ablage.'
			: 'Mitglieder werden erst am Tag des Umzugs freigeschaltet.';
	}
	const task = list.phases.flatMap((p) => p.tasks).find((t) => t.key === key);
	return task && !task.done && task.blocked ? task.blocked : null;
}

/** Was vom Umzugstag und vom Abschließen noch offen ist, bevor der Bereich „abgeschlossen“ wird. */
export async function openBeforeDone(areaId: string): Promise<string[]> {
	const list = await moveChecklist(areaId);
	if (!list) return [];
	return list.phases
		.filter((p) => p.key === 'cutover' || p.key === 'close')
		.flatMap((p) => p.tasks)
		.filter((t) => !t.done && t.kind !== 'phase')
		.map((t) => t.title);
}

/** Die IT bestätigt eine Aufgabe außerhalb von fileshift (wiederholbar). */
export async function confirmTask(areaId: string, task: ConfirmKey, actor: string) {
	await getDb()
		.insert(moveConfirmations)
		.values({ areaId, task, confirmedBy: actor, confirmedAt: new Date() })
		.onConflictDoNothing();
}

/** Nimmt eine Bestätigung zurück; false, wenn es keine gab. */
export async function withdrawTask(areaId: string, task: ConfirmKey): Promise<boolean> {
	const gone = await getDb()
		.delete(moveConfirmations)
		.where(and(eq(moveConfirmations.areaId, areaId), eq(moveConfirmations.task, task)))
		.returning({ task: moveConfirmations.task });
	return gone.length > 0;
}
