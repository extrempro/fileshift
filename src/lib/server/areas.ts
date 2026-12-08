/** Bereiche und Zuständigkeiten (docs/spec.md, Abschnitte 2, 3 und 9). */
import { and, eq, ilike, or, sql } from 'drizzle-orm';
import { getDb } from './db/index.ts';
import { accounts, areaRoles, areas, mappings, writeLocks } from './db/schema.ts';
import { recomputeRelease } from './release-state.ts';

export type AreaRole = 'owner' | 'deputy';

export const AREA_ROLE_LABEL: Record<AreaRole, string> = {
	owner: 'verantwortlich',
	deputy: 'Vertretung'
};

export interface AreaPerson {
	accountId: string;
	displayName: string;
	userPrincipalName: string;
	role: AreaRole;
	enabled: boolean;
}

export interface AreaView {
	id: string;
	name: string;
	shared: boolean;
	releaseStatus: string;
	mappings: number;
	people: AreaPerson[];
	/** ohne verantwortliche Person */
	missingOwner: boolean;
}

/** Alle Bereiche mit Personen und Zahl der Mapping-Zeilen. */
export async function listAreas(): Promise<AreaView[]> {
	const db = getDb();
	const [areaRows, roleRows, counts] = await Promise.all([
		db.select().from(areas).orderBy(areas.name),
		db
			.select({
				areaId: areaRoles.areaId,
				accountId: accounts.id,
				displayName: accounts.displayName,
				userPrincipalName: accounts.userPrincipalName,
				enabled: accounts.enabled,
				role: areaRoles.role
			})
			.from(areaRoles)
			.innerJoin(accounts, eq(accounts.id, areaRoles.accountId))
			.orderBy(areaRoles.role, accounts.displayName),
		db
			.select({ areaId: mappings.areaId, n: sql<number>`count(*)::int` })
			.from(mappings)
			.groupBy(mappings.areaId)
	]);
	const countBy = new Map(counts.map((c) => [c.areaId, c.n]));
	return areaRows.map((a) => {
		const people = roleRows
			.filter((r) => r.areaId === a.id)
			.map((r) => ({
				accountId: r.accountId,
				displayName: r.displayName,
				userPrincipalName: r.userPrincipalName,
				enabled: r.enabled,
				role: r.role as AreaRole
			}))
			// verantwortlich vor Vertretung
			.sort((x, y) => (x.role === y.role ? 0 : x.role === 'owner' ? -1 : 1));
		return {
			id: a.id,
			name: a.name,
			shared: a.shared,
			releaseStatus: a.releaseStatus,
			mappings: countBy.get(a.id) ?? 0,
			people,
			missingOwner: !people.some((p) => p.role === 'owner')
		};
	});
}

export async function getArea(id: string): Promise<AreaView | null> {
	return (await listAreas()).find((a) => a.id === id) ?? null;
}

export function validateAreaName(name: string): string | null {
	const n = name.trim();
	if (n.length < 2 || n.length > 80) return 'Bitte gib einen Namen mit 2 bis 80 Zeichen an.';
	return null;
}

export async function createArea(name: string, shared: boolean) {
	const [row] = await getDb().insert(areas).values({ name: name.trim(), shared }).returning();
	return row;
}

export async function updateArea(id: string, name: string, shared: boolean) {
	const db = getDb();
	const [before] = await db.select().from(areas).where(eq(areas.id, id)).limit(1);
	if (!before) return null;
	const [after] = await db
		.update(areas)
		.set({ name: name.trim(), shared, updatedAt: new Date() })
		.where(eq(areas.id, id))
		.returning();
	return { before, after };
}

/** Stände einer Zeile, ab denen ihr Ziel in Microsoft 365 angelegt ist */
export const PROVISIONED_STATUSES = ['provisioned', 'migrated', 'done'];

/**
 * Warum sich der Bereich nicht mehr löschen lässt; null, wenn es geht. Mit dem Bereich gingen
 * Exporte, Dateiliste, Berichte und der Stand des Schreibschutzes verloren, während Teams, Kopien
 * am Ziel und der Schutz auf der NAS stehen blieben.
 */
export async function areaDeleteProblem(id: string): Promise<string | null> {
	const db = getDb();
	const [[area], rows, [lock]] = await Promise.all([
		db.select({ phase: areas.phase }).from(areas).where(eq(areas.id, id)).limit(1),
		db.select({ status: mappings.status }).from(mappings).where(eq(mappings.areaId, id)),
		db
			.select({ lockedAt: writeLocks.lockedAt })
			.from(writeLocks)
			.where(eq(writeLocks.areaId, id))
			.limit(1)
	]);
	if (!area) return null;
	if (rows.some((m) => PROVISIONED_STATUSES.includes(m.status)))
		return 'Für diesen Bereich ist in Microsoft 365 schon etwas angelegt. Er lässt sich nicht mehr löschen.';
	if (area.phase !== 'preparation')
		return 'Der Umzug dieses Bereichs hat schon begonnen. Setz den Stand erst auf „Vorbereitung“ zurück.';
	if (lock?.lockedAt)
		return 'Die alten Ordner dieses Bereichs sind schreibgeschützt. Heb den Schreibschutz erst auf.';
	return null;
}

/** Löscht den Bereich. Mapping-Zeilen bleiben erhalten und verlieren nur die Zuordnung. */
export async function deleteArea(id: string) {
	const [row] = await getDb().delete(areas).where(eq(areas.id, id)).returning();
	return row ?? null;
}

const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Sucht aktive Konten nach Name oder Anmeldename (höchstens 8 Treffer). */
export async function searchAccounts(query: string) {
	const q = query.trim().slice(0, 100);
	if (q.length < 2) return [];
	const pattern = `%${escapeLike(q)}%`;
	return getDb()
		.select({
			id: accounts.id,
			displayName: accounts.displayName,
			userPrincipalName: accounts.userPrincipalName,
			department: accounts.department
		})
		.from(accounts)
		.where(
			and(
				eq(accounts.enabled, true),
				or(ilike(accounts.displayName, pattern), ilike(accounts.userPrincipalName, pattern))
			)
		)
		.orderBy(accounts.displayName)
		.limit(8);
}

export interface AssignResult {
	/** Wer vorher verantwortlich war und ersetzt wurde (nur bei nicht gemeinsamen Bereichen) */
	replaced: string[];
}

/**
 * Weist einer Person eine Rolle im Bereich zu. In einem nicht gemeinsamen Bereich
 * gibt es genau eine verantwortliche Person: Eine neue ersetzt die bisherige.
 * Entscheidungen im Bereich hängen am Bereich und bleiben dabei erhalten.
 */
export async function assignRole(
	areaId: string,
	accountId: string,
	role: AreaRole
): Promise<AssignResult | null> {
	const db = getDb();
	const result = await db.transaction(async (tx) => {
		const [area] = await tx.select().from(areas).where(eq(areas.id, areaId)).limit(1);
		const [account] = await tx
			.select({ id: accounts.id, enabled: accounts.enabled })
			.from(accounts)
			.where(eq(accounts.id, accountId))
			.limit(1);
		if (!area || !account || !account.enabled) return null;
		const replaced: string[] = [];
		if (role === 'owner' && !area.shared) {
			const old = await tx
				.delete(areaRoles)
				.where(
					and(
						eq(areaRoles.areaId, areaId),
						eq(areaRoles.role, 'owner'),
						sql`${areaRoles.accountId} <> ${accountId}`
					)
				)
				.returning({ accountId: areaRoles.accountId });
			replaced.push(...old.map((o) => o.accountId));
		}
		await tx
			.insert(areaRoles)
			.values({ areaId, accountId, role })
			// Wer die Rolle wechselt, hat in der neuen Rolle noch nichts freigegeben
			.onConflictDoUpdate({
				target: [areaRoles.areaId, areaRoles.accountId],
				set: { role, releasedAt: null }
			});
		return { replaced };
	});
	// Andere Verantwortliche: Der Stand der Freigabe kann sich ändern
	if (result) await recomputeRelease(areaId);
	return result;
}

/** Die Rolle einer Person im Bereich; null, wenn sie keine hat. */
export async function roleOf(areaId: string, accountId: string): Promise<AreaRole | null> {
	const [row] = await getDb()
		.select({ role: areaRoles.role })
		.from(areaRoles)
		.where(and(eq(areaRoles.areaId, areaId), eq(areaRoles.accountId, accountId)))
		.limit(1);
	return (row?.role as AreaRole | undefined) ?? null;
}

export async function removeRole(areaId: string, accountId: string) {
	const [row] = await getDb()
		.delete(areaRoles)
		.where(and(eq(areaRoles.areaId, areaId), eq(areaRoles.accountId, accountId)))
		.returning();
	if (row) await recomputeRelease(areaId);
	return row ?? null;
}

/** Bereiche zur Auswahl in Formularen. */
export function areaOptions() {
	return getDb().select({ id: areas.id, name: areas.name }).from(areas).orderBy(areas.name);
}
