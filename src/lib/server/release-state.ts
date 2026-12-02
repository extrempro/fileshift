/**
 * Stand der Freigabe eines Bereichs (docs/spec.md, Abschnitte 3 und 9).
 * Nur Datenbankzugriffe, damit Mapping und Zuständigkeiten ihn nutzen können.
 */
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { getDb } from './db/index.ts';
import { areaRoles, areas, mappings } from './db/schema.ts';

/**
 * Setzt den Stand des Bereichs aus den Freigaben der Verantwortlichen: freigegeben,
 * wenn es Verantwortliche gibt und alle freigegeben haben. Die Mapping-Zeilen folgen.
 */
export async function recomputeRelease(areaId: string): Promise<'open' | 'released'> {
	const db = getDb();
	const owners = await db
		.select({ releasedAt: areaRoles.releasedAt })
		.from(areaRoles)
		.where(and(eq(areaRoles.areaId, areaId), eq(areaRoles.role, 'owner')));
	const released = owners.length > 0 && owners.every((o) => o.releasedAt !== null);
	const status = released ? 'released' : 'open';
	await db
		.update(areas)
		.set({ releaseStatus: status, updatedAt: new Date() })
		.where(eq(areas.id, areaId));
	await db
		.update(mappings)
		.set({ status: released ? 'released' : 'agreed' })
		.where(and(eq(mappings.areaId, areaId), eq(mappings.status, released ? 'agreed' : 'released')));
	return status;
}

/** Hebt alle Freigaben des Bereichs auf, z. B. wenn die IT das Ziel eines Ordners ändert. */
export async function reopenArea(areaId: string): Promise<boolean> {
	const cleared = await getDb()
		.update(areaRoles)
		.set({ releasedAt: null })
		.where(and(eq(areaRoles.areaId, areaId), isNotNull(areaRoles.releasedAt)))
		.returning({ accountId: areaRoles.accountId });
	await recomputeRelease(areaId);
	return cleared.length > 0;
}

/** Hat schon jemand freigegeben? Dann sind die Entscheidungen des Bereichs gesperrt. */
export async function isAreaLocked(areaId: string): Promise<boolean> {
	const [row] = await getDb()
		.select({ n: sql<number>`count(*)::int` })
		.from(areaRoles)
		.where(and(eq(areaRoles.areaId, areaId), isNotNull(areaRoles.releasedAt)));
	return row.n > 0;
}
