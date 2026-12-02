/**
 * Bereichsansicht für Verantwortliche und Vertretung (docs/spec.md, Abschnitt 9).
 * Alle Funktionen arbeiten nur innerhalb des angegebenen Bereichs.
 */
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from './db/index.ts';
import { mappings, requests } from './db/schema.ts';
import { listMappings } from './mappings.ts';
import { createRequest } from './requests.ts';

/** Schritt 1: Zeilen des Bereichs mit Stand der Abstimmung. */
export async function areaStructure(areaId: string) {
	const db = getDb();
	const rows = (await listMappings()).filter((m) => m.areaId === areaId);
	const ids = rows.map((r) => r.id);
	const wishes = ids.length
		? await db
				.select()
				.from(requests)
				.where(
					and(
						eq(requests.areaId, areaId),
						eq(requests.kind, 'change'),
						inArray(requests.reference, ids),
						inArray(requests.status, ['open', 'answered'])
					)
				)
				.orderBy(desc(requests.createdAt))
		: [];
	return rows.map((m) => {
		const own = wishes.filter((w) => w.reference === m.id);
		return {
			id: m.id,
			sourceName: m.sourceName,
			sourcePath: m.sourcePath,
			target: m.target,
			filesTotal: m.filesTotal,
			bytesTotal: m.bytesTotal,
			missing: m.missing,
			/** Vom Bereich bestätigt */
			agreed: m.status !== 'draft',
			/** Nach der Abstimmung: nicht mehr änderbar */
			locked: m.status !== 'draft' && m.status !== 'agreed',
			/** Offene und beantwortete Änderungswünsche, neueste zuerst */
			wishes: own.map((w) => ({
				id: w.id,
				text: w.text,
				status: w.status,
				answer: w.answer,
				createdAt: w.createdAt
			})),
			openWish: own.some((w) => w.status === 'open')
		};
	});
}

export type StructureRow = Awaited<ReturnType<typeof areaStructure>>[number];

/** Fortschritt in Schritt 1. */
export function structureProgress(rows: StructureRow[]) {
	const agreed = rows.filter((r) => r.agreed).length;
	return { total: rows.length, agreed, done: rows.length > 0 && agreed === rows.length };
}

/** „Passt“: bestätigt eine Zeile. Liefert null, wenn sie nicht (mehr) bestätigt werden kann. */
export async function confirmMapping(areaId: string, mappingId: string) {
	const [row] = await getDb()
		.update(mappings)
		.set({ status: 'agreed', updatedAt: new Date() })
		.where(
			and(eq(mappings.id, mappingId), eq(mappings.areaId, areaId), eq(mappings.status, 'draft'))
		)
		.returning({ id: mappings.id, sourcePath: mappings.sourcePath });
	return row ?? null;
}

/** „Alles passt“: bestätigt alle Zeilen ohne offenen Änderungswunsch. */
export async function confirmAll(areaId: string) {
	return getDb()
		.update(mappings)
		.set({ status: 'agreed', updatedAt: new Date() })
		.where(
			and(
				eq(mappings.areaId, areaId),
				eq(mappings.status, 'draft'),
				sql`not exists (select 1 from request r where r.area_id = ${areaId} and r.kind = 'change'
					and r.status = 'open' and r.reference = "mapping"."id"::text)`
			)
		)
		.returning({ id: mappings.id });
}

/** Nimmt die Bestätigung zurück, solange die Zeile noch nicht weiterverarbeitet ist. */
export async function unconfirmMapping(areaId: string, mappingId: string) {
	const [row] = await getDb()
		.update(mappings)
		.set({ status: 'draft', updatedAt: new Date() })
		.where(
			and(eq(mappings.id, mappingId), eq(mappings.areaId, areaId), eq(mappings.status, 'agreed'))
		)
		.returning({ id: mappings.id, sourcePath: mappings.sourcePath });
	return row ?? null;
}

/**
 * „Änderung wünschen“: legt eine Rückfrage an die IT an. Eine schon bestätigte
 * Zeile gilt damit wieder als offen.
 */
export async function requestChange(
	areaId: string,
	mappingId: string,
	text: string,
	accountId: string
) {
	const db = getDb();
	const [row] = await db
		.select({ id: mappings.id, status: mappings.status })
		.from(mappings)
		.where(and(eq(mappings.id, mappingId), eq(mappings.areaId, areaId)))
		.limit(1);
	if (!row || (row.status !== 'draft' && row.status !== 'agreed')) return null;
	if (row.status === 'agreed') {
		await db
			.update(mappings)
			.set({ status: 'draft', updatedAt: new Date() })
			.where(eq(mappings.id, mappingId));
	}
	return createRequest({
		areaId,
		kind: 'change',
		reference: mappingId,
		text,
		createdBy: accountId
	});
}
