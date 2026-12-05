/**
 * Personensuche in Entra, live über Microsoft Graph (User.Read.All). Ist Graph nicht
 * eingerichtet oder nicht erreichbar, sucht fileshift in den schon bekannten Konten.
 * Gespeichert wird beim Suchen nichts; ein Konto entsteht erst, wenn jemand ausgewählt wird.
 */
import { and, eq, ilike, or, sql } from 'drizzle-orm';
import {
	cleanQuery,
	graphUserSearch,
	MAX_HITS,
	MIN_QUERY,
	type PersonHit,
	type PersonSearchResult
} from '../person-search.ts';
import { getDb } from './db/index.ts';
import { accounts } from './db/schema.ts';
import { graphGet, type GraphGet } from './graph.ts';
import { createRateLimit } from './rate-limit.ts';

/**
 * Höchstens so viele Suchen je Person und Minute; Tippen mit Pause braucht deutlich weniger.
 * Gilt für jede Stelle, die sucht: die Echtzeitsuche und die Formulare, die einen eingetippten
 * Namen ohne Auswahl annehmen. Sonst ließe sich die Grenze über das Formular umgehen.
 */
export const PERSON_SEARCHES_PER_MINUTE = 90;
export const TOO_MANY_SEARCHES = 'Zu viele Suchen. Bitte kurz warten.';
const allowSearch = createRateLimit(PERSON_SEARCHES_PER_MINUTE, 60_000);

/** Darf diese Person jetzt noch suchen? Zählt die Suche mit. */
export function allowPersonSearch(accountId: string, now?: number): boolean {
	return allowSearch(accountId, now);
}

interface GraphUser {
	id?: string;
	displayName?: string | null;
	mail?: string | null;
	userPrincipalName?: string | null;
	department?: string | null;
}

const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toHit(u: GraphUser): PersonHit | null {
	if (!u.id || !UUID.test(u.id) || !u.displayName) return null;
	return {
		entraId: u.id.toLowerCase(),
		displayName: u.displayName.slice(0, 200),
		mail: (u.mail || u.userPrincipalName || '').slice(0, 200),
		department: (u.department ?? '').slice(0, 200)
	};
}

/** Treffer mit dem Anmeldename, den nur der Server braucht. */
type Found = PersonSearchResult & { upns: Map<string, string> };

async function searchLocal(q: string): Promise<Found> {
	const pattern = `%${escapeLike(q)}%`;
	const where = and(
		eq(accounts.enabled, true),
		or(ilike(accounts.displayName, pattern), ilike(accounts.userPrincipalName, pattern))
	);
	const db = getDb();
	const [rows, [{ n }]] = await Promise.all([
		db
			.select({
				entraId: accounts.entraId,
				displayName: accounts.displayName,
				mail: accounts.userPrincipalName,
				department: accounts.department
			})
			.from(accounts)
			.where(where)
			.orderBy(accounts.displayName)
			.limit(MAX_HITS),
		db
			.select({ n: sql<number>`count(*)::int` })
			.from(accounts)
			.where(where)
	]);
	return {
		hits: rows.map((r) => ({ ...r, department: r.department ?? '' })),
		total: n,
		source: 'local',
		upns: new Map(rows.map((r) => [r.entraId, r.mail]))
	};
}

async function find(query: string, get: GraphGet): Promise<Found> {
	const q = cleanQuery(query);
	if (q.length < MIN_QUERY) return { hits: [], total: 0, source: 'local', upns: new Map() };
	try {
		const body = (await get(graphUserSearch(q))) as {
			value?: GraphUser[];
			'@odata.count'?: number;
		};
		const users = (body.value ?? []).slice(0, MAX_HITS);
		const hits = users.map(toHit).filter((h): h is PersonHit => h !== null);
		const upns = new Map<string, string>();
		for (const u of users) {
			if (u.id && u.userPrincipalName) upns.set(u.id.toLowerCase(), u.userPrincipalName);
		}
		return {
			hits,
			total: Math.max(body['@odata.count'] ?? 0, hits.length),
			source: 'entra',
			upns
		};
	} catch {
		// Graph nicht eingerichtet oder gestört: mit den bekannten Konten weiterarbeiten
		return searchLocal(q);
	}
}

/** Sucht Personen nach Name, E-Mail oder Anmeldename. Unter zwei Zeichen: nichts. */
export async function searchPeople(
	query: string,
	get: GraphGet = graphGet
): Promise<PersonSearchResult> {
	const { hits, total, source } = await find(query, get);
	return { hits, total, source };
}

/** Legt das Konto zu einem Treffer an; ein bekanntes Konto behält seinen Anmeldenamen. */
async function upsertFromDirectory(hit: PersonHit, upn: string) {
	const [row] = await getDb()
		.insert(accounts)
		.values({
			entraId: hit.entraId,
			displayName: hit.displayName,
			userPrincipalName: upn || hit.mail || hit.entraId,
			department: hit.department || null
		})
		.onConflictDoUpdate({
			target: accounts.entraId,
			set: { displayName: hit.displayName, updatedAt: sql`now()` }
		})
		.returning({
			id: accounts.id,
			displayName: accounts.displayName,
			userPrincipalName: accounts.userPrincipalName,
			department: accounts.department,
			enabled: accounts.enabled
		});
	return row;
}

/**
 * Das Konto zu einer in der Suche gewählten Person. Ist es noch unbekannt, fragt fileshift
 * Entra selbst nach dieser Kennung: Dem Browser wird dabei nichts geglaubt außer der Kennung.
 */
export async function accountForEntraId(
	entraId: string,
	get: GraphGet = graphGet
): Promise<{ id: string; displayName: string } | null> {
	if (!UUID.test(entraId)) return null;
	const id = entraId.toLowerCase();
	const [known] = await getDb()
		.select({ id: accounts.id, displayName: accounts.displayName, enabled: accounts.enabled })
		.from(accounts)
		.where(eq(accounts.entraId, id))
		.limit(1);
	if (known) return known.enabled ? known : null;
	try {
		const user = (await get(
			`/users/${id}?$select=id,displayName,mail,userPrincipalName,department,accountEnabled`
		)) as GraphUser & { accountEnabled?: boolean };
		const hit = toHit(user);
		if (!hit || user.accountEnabled === false) return null;
		const row = await upsertFromDirectory(hit, user.userPrincipalName ?? '');
		return row.enabled ? row : null;
	} catch {
		return null;
	}
}

/**
 * Suche für die freie Eingabe eines Namens ohne Auswahl: Treffer als Konten, damit die
 * Auswahl „wen meinst du?“ mit ihnen weiterarbeiten kann.
 */
export async function searchPeopleAsAccounts(query: string, get: GraphGet = graphGet) {
	const { hits, source, upns } = await find(query, get);
	const out: {
		id: string;
		displayName: string;
		userPrincipalName: string;
		department: string | null;
	}[] = [];
	for (const hit of hits) {
		if (source === 'local') {
			const [row] = await getDb()
				.select({
					id: accounts.id,
					displayName: accounts.displayName,
					userPrincipalName: accounts.userPrincipalName,
					department: accounts.department
				})
				.from(accounts)
				.where(eq(accounts.entraId, hit.entraId))
				.limit(1);
			if (row) out.push(row);
		} else {
			const row = await upsertFromDirectory(hit, upns.get(hit.entraId) ?? '');
			if (row.enabled) out.push(row);
		}
	}
	return out;
}
