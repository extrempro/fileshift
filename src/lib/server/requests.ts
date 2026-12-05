/** Rückfragen und Änderungswünsche der Bereiche an die IT (docs/spec.md, Abschnitt 9). */
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from './db/index.ts';
import { accounts, areas, mappings, requests } from './db/schema.ts';
import { createRateLimit } from './rate-limit.ts';

export type RequestKind = 'change' | 'help' | 'access';
export type RequestStatus = 'open' | 'answered' | 'closed';

export const MAX_REQUEST_TEXT = 2000;

/** So viele Rückfragen, Bitten um Hilfe und Änderungswünsche nimmt fileshift je Person und Stunde an */
export const MAX_REQUESTS_PER_HOUR = 20;
export const TOO_MANY_REQUESTS =
	'Das waren sehr viele Rückfragen in kurzer Zeit. Bitte warte eine Stunde oder ruf die IT an.';
const allow = createRateLimit(MAX_REQUESTS_PER_HOUR, 60 * 60_000);

/** Darf diese Person jetzt noch eine Rückfrage stellen? Zählt die Anfrage mit. */
export function allowRequest(accountId: string, now?: number): boolean {
	return allow(accountId, now);
}

/** Prüft einen frei eingegebenen Text; gibt die Meldung oder null zurück. */
export function validateRequestText(text: string): string | null {
	const t = text.trim();
	if (t.length < 3) return 'Bitte schreib kurz, worum es geht.';
	if (t.length > MAX_REQUEST_TEXT)
		return `Der Text darf höchstens ${MAX_REQUEST_TEXT} Zeichen lang sein.`;
	return null;
}

export async function createRequest(input: {
	areaId: string;
	kind: RequestKind;
	reference: string | null;
	text: string;
	createdBy: string;
}) {
	const [row] = await getDb()
		.insert(requests)
		.values({ ...input, text: input.text.trim() })
		.returning();
	return row;
}

/** Zahl der offenen Rückfragen (für die Navigation der IT). */
export async function openRequestCount(): Promise<number> {
	const [row] = await getDb()
		.select({ n: sql<number>`count(*)::int` })
		.from(requests)
		.where(eq(requests.status, 'open'));
	return row.n;
}

/** Rückfragen für die IT, offene zuerst. */
export async function listRequests(statuses: RequestStatus[] = ['open', 'answered']) {
	const db = getDb();
	const rows = await db
		.select({
			r: requests,
			areaName: areas.name,
			createdByName: accounts.displayName
		})
		.from(requests)
		.innerJoin(areas, eq(areas.id, requests.areaId))
		.leftJoin(accounts, eq(accounts.id, requests.createdBy))
		.where(inArray(requests.status, statuses))
		.orderBy(
			sql`case ${requests.status} when 'open' then 0 when 'answered' then 1 else 2 end`,
			desc(requests.createdAt)
		)
		.limit(500);
	// Bezug auf eine Mapping-Zeile auflösen
	const refs = rows
		.filter((x) => x.r.kind === 'change' && x.r.reference)
		.map((x) => x.r.reference!);
	const mapped = refs.length
		? await db
				.select({ id: mappings.id, sourcePath: mappings.sourcePath })
				.from(mappings)
				.where(inArray(mappings.id, refs))
		: [];
	const pathById = new Map(mapped.map((m) => [m.id, m.sourcePath]));
	return rows.map((x) => ({
		id: x.r.id,
		areaId: x.r.areaId,
		areaName: x.areaName,
		kind: x.r.kind,
		status: x.r.status,
		text: x.r.text,
		answer: x.r.answer,
		createdAt: x.r.createdAt,
		createdByName: x.createdByName,
		/** Mapping-Zeile, auf die sich ein Änderungswunsch bezieht (null, wenn gelöscht) */
		mappingId: x.r.reference && pathById.has(x.r.reference) ? x.r.reference : null,
		mappingPath: x.r.reference ? (pathById.get(x.r.reference) ?? null) : null,
		/** Art der Funde, zu der um Hilfe gebeten wird */
		rule: x.r.kind === 'help' ? x.r.reference : null
	}));
}

/** Antwort der IT. Die Rückfrage gilt damit als beantwortet. */
export async function answerRequest(id: string, answer: string, accountId: string) {
	const [row] = await getDb()
		.update(requests)
		.set({
			answer: answer.trim(),
			status: 'answered',
			answeredBy: accountId,
			answeredAt: new Date()
		})
		.where(and(eq(requests.id, id), inArray(requests.status, ['open', 'answered'])))
		.returning();
	return row ?? null;
}

/** Erledigt, auch ohne Antwort (z. B. wenn das Mapping schon geändert wurde). */
export async function closeRequest(id: string) {
	const [row] = await getDb()
		.update(requests)
		.set({ status: 'closed' })
		.where(and(eq(requests.id, id), inArray(requests.status, ['open', 'answered'])))
		.returning();
	return row ?? null;
}
