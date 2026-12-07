/**
 * Bereichsansicht Schritt 5: Freigeben (docs/spec.md, Abschnitte 3 und 9).
 * Freigeben kann nur, wer verantwortlich ist, und nur, wenn alle Schritte fertig sind.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { accessProgress, areaAccess } from './area-access.ts';
import { areaSpecial } from './area-special.ts';
import { areaFindingGroups, areaStructure, structureProgress } from './area-view.ts';
import { getDb } from './db/index.ts';
import { accounts, areaRoles, areas, mappings } from './db/schema.ts';
import { recomputeRelease } from './release-state.ts';

export interface ChecklistStep {
	nr: 1 | 2 | 3 | 4;
	label: string;
	ok: boolean;
	detail: string;
	/**
	 * Was der Bereich in diesem Schritt noch tun muss, als Zahl mit kurzem Text („8“ und
	 * „Einträge bereinigen“). null, wenn nichts offen ist oder die IT am Zug ist.
	 */
	todo: { count: number; text: string } | null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Stand der Schritte 1 bis 4. Freigeben geht nur, wenn alle fertig sind. */
export async function areaChecklist(areaId: string) {
	const [rows, findings, spaces, special] = await Promise.all([
		areaStructure(areaId),
		// Die Checkliste braucht nur Zahlen, keine Beispiele
		areaFindingGroups(areaId, { lean: true }),
		areaAccess(areaId, { lean: true }),
		areaSpecial(areaId, { lean: true })
	]);
	const structure = structureProgress(rows);
	const access = accessProgress(spaces);
	const blockers = (findings?.blockers ?? 0) + (findings?.unreadable ?? 0);
	/** Offene Zahl mit kurzem Text, bei genau einem in der Einzahl („1 Eintrag bereinigen“). */
	const todo = (count: number, many: string, one: string) =>
		count > 0 ? { count, text: count === 1 ? one : many } : null;
	const steps: ChecklistStep[] = [
		{
			nr: 1,
			label: 'Struktur prüfen',
			ok: structure.done,
			detail:
				structure.total === 0
					? 'Die IT hat noch keine Ordner eingetragen.'
					: `${structure.agreed} von ${plural(structure.total, 'Ordner', 'Ordnern')} bestätigt`,
			todo: todo(structure.total - structure.agreed, 'Ordner prüfen', 'Ordner prüfen')
		},
		{
			nr: 2,
			label: 'Dateien bereinigen',
			ok: findings !== null && blockers === 0,
			detail:
				findings === null
					? 'Die Laufwerke wurden noch nicht geprüft.'
					: blockers === 0
						? 'Nichts verhindert den Umzug.'
						: [
								findings.blockers > 0
									? `${plural(findings.blockers, 'Eintrag muss', 'Einträge müssen')} noch behoben werden`
									: '',
								findings.unreadable > 0
									? `${plural(findings.unreadable, 'Eintrag konnte', 'Einträge konnten')} nicht geprüft werden; das klärt die IT`
									: ''
							]
								.filter(Boolean)
								.join(' · '),
			// Was nicht geprüft werden konnte, klärt die IT; das zählt hier nicht mit
			todo: todo(findings?.blockers ?? 0, 'Einträge bereinigen', 'Eintrag bereinigen')
		},
		{
			nr: 3,
			label: 'Zugriff bestätigen',
			// Ohne Räume (alles bleibt auf dem Laufwerk) gibt es nichts zu bestätigen
			ok: spaces.length === 0 || access.done,
			detail:
				spaces.length === 0
					? 'Kein Ordner zieht nach Teams um.'
					: access.pending > 0
						? `${plural(access.pending, 'Person ist', 'Personen sind')} noch offen`
						: access.withoutOwner > 0
							? `An ${plural(access.withoutOwner, 'Ort', 'Orten')} fehlt ein Besitzer`
							: `${plural(access.people, 'Person', 'Personen')} entschieden`,
			todo:
				spaces.length === 0
					? null
					: access.pending > 0
						? todo(access.pending, 'Personen bestätigen', 'Person bestätigen')
						: todo(access.withoutOwner, 'Besitzer festlegen', 'Besitzer festlegen')
		},
		{
			nr: 4,
			label: 'Sonderfälle',
			ok: special.progress.done,
			detail:
				special.progress.groups === 0
					? 'Keine Sonderfälle.'
					: special.progress.pendingGroups > 0
						? `${plural(special.progress.pendingGroups, 'Gruppe ist', 'Gruppen sind')} noch offen`
						: special.progress.pendingRights > 0
							? `Zugriff außerhalb von Teams: ${plural(special.progress.pendingRights, 'Person', 'Personen')} offen`
							: `${plural(special.progress.groups, 'Gruppe', 'Gruppen')} entschieden`,
			todo:
				special.progress.pendingGroups > 0
					? todo(
							special.progress.pendingGroups,
							'Sonderfälle entscheiden',
							'Sonderfall entscheiden'
						)
					: todo(
							special.progress.pendingRights,
							'Personen für die Ablage festlegen',
							'Person für die Ablage festlegen'
						)
		}
	];
	return { steps, ready: steps.every((s) => s.ok), blockers };
}

/** Wer verantwortlich ist und wer schon freigegeben hat. */
export async function releaseState(areaId: string) {
	const db = getDb();
	const [[area], owners] = await Promise.all([
		db
			.select({ releaseStatus: areas.releaseStatus })
			.from(areas)
			.where(eq(areas.id, areaId))
			.limit(1),
		db
			.select({
				accountId: areaRoles.accountId,
				displayName: accounts.displayName,
				releasedAt: areaRoles.releasedAt
			})
			.from(areaRoles)
			.innerJoin(accounts, eq(accounts.id, areaRoles.accountId))
			.where(and(eq(areaRoles.areaId, areaId), eq(areaRoles.role, 'owner')))
			.orderBy(accounts.displayName)
	]);
	return {
		released: area?.releaseStatus === 'released',
		/** Sobald jemand freigegeben hat, sind die Entscheidungen gesperrt */
		locked: owners.some((o) => o.releasedAt !== null),
		owners
	};
}

export type ReleaseResult = 'ok' | 'not-owner' | 'not-ready' | 'already';

/** Gibt den Bereich für die angemeldete verantwortliche Person frei. */
export async function releaseArea(areaId: string, accountId: string): Promise<ReleaseResult> {
	const db = getDb();
	const [role] = await db
		.select({ role: areaRoles.role, releasedAt: areaRoles.releasedAt })
		.from(areaRoles)
		.where(and(eq(areaRoles.areaId, areaId), eq(areaRoles.accountId, accountId)))
		.limit(1);
	if (role?.role !== 'owner') return 'not-owner';
	if (role.releasedAt) return 'already';
	if (!(await areaChecklist(areaId)).ready) return 'not-ready';
	await db
		.update(areaRoles)
		.set({ releasedAt: new Date() })
		.where(and(eq(areaRoles.areaId, areaId), eq(areaRoles.accountId, accountId)));
	await recomputeRelease(areaId);
	return 'ok';
}

export type WithdrawResult = 'ok' | 'not-owner' | 'none' | 'too-late';

/** Nimmt die eigene Freigabe zurück, solange die IT noch nichts angelegt hat und die Erstkopie nicht läuft. */
export async function withdrawRelease(areaId: string, accountId: string): Promise<WithdrawResult> {
	const db = getDb();
	const [role] = await db
		.select({ role: areaRoles.role, releasedAt: areaRoles.releasedAt })
		.from(areaRoles)
		.where(and(eq(areaRoles.areaId, areaId), eq(areaRoles.accountId, accountId)))
		.limit(1);
	if (role?.role !== 'owner') return 'not-owner';
	if (!role.releasedAt) return 'none';
	const started = await db
		.select({ id: mappings.id })
		.from(mappings)
		.where(
			and(
				eq(mappings.areaId, areaId),
				inArray(mappings.status, ['provisioned', 'migrated', 'done'])
			)
		)
		.limit(1);
	if (started.length > 0) return 'too-late';
	// Läuft die erste Kopie schon, bleibt die Freigabe bestehen
	const [area] = await db
		.select({ phase: areas.phase })
		.from(areas)
		.where(eq(areas.id, areaId))
		.limit(1);
	if (area && ['quiet', 'cutover', 'done'].includes(area.phase)) return 'too-late';
	await db
		.update(areaRoles)
		.set({ releasedAt: null })
		.where(and(eq(areaRoles.areaId, areaId), eq(areaRoles.accountId, accountId)));
	await recomputeRelease(areaId);
	return 'ok';
}

/** Stand aller Bereiche für die Übersicht der IT. */
const OVERVIEW_PARALLEL = 4;

export async function areasOverview(onlyId?: string) {
	const db = getDb();
	const list = await db
		.select({
			id: areas.id,
			name: areas.name,
			shared: areas.shared,
			cutoverDate: areas.cutoverDate
		})
		.from(areas)
		.where(onlyId ? eq(areas.id, onlyId) : undefined)
		.orderBy(areas.name);
	// Mehrere Bereiche gleichzeitig, aber nicht alle auf einmal: Die Datenbank hat nur wenige Verbindungen
	const one = async (a: (typeof list)[number]) => {
		const [checklist, state] = await Promise.all([areaChecklist(a.id), releaseState(a.id)]);
		return {
			id: a.id,
			name: a.name,
			shared: a.shared,
			steps: checklist.steps.map((s) => ({ nr: s.nr, label: s.label, ok: s.ok, detail: s.detail })),
			blockers: checklist.blockers,
			released: state.released,
			cutoverDate: a.cutoverDate,
			ownerNames: state.owners.map((o) => o.displayName),
			owners: state.owners.length,
			ownersReleased: state.owners.filter((o) => o.releasedAt !== null).length
		};
	};
	const out: Awaited<ReturnType<typeof one>>[] = [];
	for (let i = 0; i < list.length; i += OVERVIEW_PARALLEL)
		out.push(...(await Promise.all(list.slice(i, i + OVERVIEW_PARALLEL).map(one))));
	return out;
}
