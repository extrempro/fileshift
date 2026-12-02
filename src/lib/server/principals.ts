/**
 * Kennungen (SIDs) aus den Ordnerrechten auflösen (docs/spec.md, Abschnitt 5).
 * Benutzer und Gruppen werden über Microsoft Graph gefunden: Für aus dem AD
 * synchronisierte Objekte kennt Entra die SID (onPremisesSecurityIdentifier).
 */
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { getDb } from './db/index.ts';
import { accounts, folders, principals, sources } from './db/schema.ts';
import { graphAll, type GraphGet } from './graph.ts';
import { isSid, type FolderAcl } from './scan/acl.ts';

export type PrincipalKind = 'user' | 'group' | 'wellknown' | 'local' | 'unknown';

const WELL_KNOWN: Record<string, string> = {
	'S-1-1-0': 'Jeder',
	'S-1-3-0': 'Ersteller-Besitzer',
	'S-1-3-1': 'Ersteller-Gruppe',
	'S-1-5-11': 'Authentifizierte Benutzer',
	'S-1-5-18': 'SYSTEM',
	'S-1-5-32-544': 'Administratoren (lokal)',
	'S-1-5-32-545': 'Benutzer (lokal)',
	'S-1-5-32-546': 'Gäste (lokal)'
};

/** Ordnet eine SID ohne Abfrage ein: bekannt, lokal oder aus der Domäne. */
export function classifySid(sid: string): { kind: PrincipalKind; name: string | null } | 'domain' {
	if (WELL_KNOWN[sid]) return { kind: 'wellknown', name: WELL_KNOWN[sid] };
	if (sid.startsWith('S-1-5-21-')) return 'domain';
	// z. B. S-1-22-… (Unix-Konten der NAS) oder weitere eingebaute Gruppen
	return { kind: 'local', name: null };
}

interface GraphUser {
	id: string;
	displayName?: string | null;
	userPrincipalName?: string | null;
	onPremisesSecurityIdentifier?: string | null;
	onPremisesSamAccountName?: string | null;
	department?: string | null;
	accountEnabled?: boolean | null;
}

const USER_FIELDS =
	'id,displayName,userPrincipalName,onPremisesSecurityIdentifier,onPremisesSamAccountName,department,accountEnabled';

/** Konto aus Graph anlegen bzw. aktualisieren (ohne die letzte Anmeldung zu ändern). */
async function upsertAccount(u: GraphUser): Promise<string> {
	const values = {
		entraId: u.id,
		displayName: (u.displayName ?? u.userPrincipalName ?? u.id).slice(0, 200),
		userPrincipalName: (u.userPrincipalName ?? '').slice(0, 320),
		onPremSid: u.onPremisesSecurityIdentifier ?? null,
		onPremSamAccountName: u.onPremisesSamAccountName ?? null,
		department: u.department ?? null,
		enabled: u.accountEnabled !== false
	};
	const [row] = await getDb()
		.insert(accounts)
		.values(values)
		.onConflictDoUpdate({
			target: accounts.entraId,
			set: { ...values, updatedAt: sql`now()` }
		})
		.returning({ id: accounts.id });
	return row.id;
}

async function save(
	sid: string,
	kind: PrincipalKind,
	name: string | null,
	accountId: string | null = null,
	members: string[] | null = null
) {
	const values = { sid, kind, name, accountId, members, resolvedAt: new Date() };
	await getDb()
		.insert(principals)
		.values(values)
		.onConflictDoUpdate({ target: principals.sid, set: values });
}

/** Löst eine SID der Domäne über Graph auf: erst Benutzer, dann Gruppe mit Mitgliedern. */
async function resolveDomainSid(sid: string, get: GraphGet) {
	const filter = encodeURIComponent(`onPremisesSecurityIdentifier eq '${sid}'`);
	const [user] = await graphAll<GraphUser>(
		get,
		`/users?$filter=${filter}&$select=${USER_FIELDS}&$count=true`,
		1
	);
	if (user) {
		await save(
			sid,
			'user',
			user.displayName ?? user.userPrincipalName ?? null,
			await upsertAccount(user)
		);
		return;
	}
	const [group] = await graphAll<{ id: string; displayName?: string | null }>(
		get,
		`/groups?$filter=${filter}&$select=id,displayName&$count=true`,
		1
	);
	if (group) {
		const members = await graphAll<GraphUser>(
			get,
			`/groups/${encodeURIComponent(group.id)}/transitiveMembers/microsoft.graph.user?$select=${USER_FIELDS}&$top=999`
		);
		const ids: string[] = [];
		for (const m of members) ids.push(await upsertAccount(m));
		await save(sid, 'group', group.displayName ?? null, null, ids);
		return;
	}
	// Gelöschtes Konto oder Gruppe, die nicht nach Entra synchronisiert wird
	await save(sid, 'unknown', null);
}

/** Alle SIDs, die in den gespeicherten Ordnerrechten eines Scans vorkommen. */
export async function sidsOfScan(scanId: string): Promise<string[]> {
	const rows = await getDb().execute(sql`
		select distinct e->>'sid' as sid
		from folder f, jsonb_array_elements(f.acl->'entries') e
		where f.scan_id = ${scanId} and jsonb_typeof(f.acl->'entries') = 'array'`);
	return rows.map((r) => String(r.sid)).filter(isSid);
}

export interface ResolveStats {
	total: number;
	resolved: number;
	unknown: number;
	errors: number;
	message?: string;
}

/**
 * Löst die SIDs eines Scans auf. Bereits aufgelöste werden nach `maxAgeMs`
 * erneut abgefragt (Mitglieder von Gruppen ändern sich), nicht gefundene bei jedem Lauf.
 */
export async function resolvePrincipals(
	scanId: string,
	get: GraphGet,
	maxAgeMs = 20 * 60 * 60 * 1000
): Promise<ResolveStats> {
	const db = getDb();
	const sids = await sidsOfScan(scanId);
	const stats: ResolveStats = { total: sids.length, resolved: 0, unknown: 0, errors: 0 };
	if (sids.length === 0) return stats;
	const known = await db.select().from(principals).where(inArray(principals.sid, sids));
	const fresh = new Set(
		known
			// Nicht gefundene Kennungen bei jedem Scan neu abfragen: Sie können inzwischen
			// nach Entra synchronisiert worden sein.
			.filter((p) => p.kind !== 'unknown')
			.filter((p) => p.resolvedAt && Date.now() - p.resolvedAt.getTime() < maxAgeMs)
			.map((p) => p.sid)
	);
	for (const sid of sids) {
		if (fresh.has(sid)) continue;
		const cls = classifySid(sid);
		try {
			if (cls === 'domain') await resolveDomainSid(sid, get);
			else await save(sid, cls.kind, cls.name);
			stats.resolved++;
		} catch (err) {
			stats.errors++;
			stats.message ??= err instanceof Error ? err.message : String(err);
			// Rechte fehlen oder Graph nicht erreichbar: nicht für jede SID erneut versuchen
			if (stats.errors >= 3) break;
		}
	}
	const [{ n }] = await db
		.select({ n: sql<number>`count(*)::int` })
		.from(principals)
		.where(and(inArray(principals.sid, sids), eq(principals.kind, 'unknown')));
	stats.unknown = n;
	return stats;
}

// ---------------------------------------------------------------------------
// Abfragen für die Ansicht „Berechtigungen“
// ---------------------------------------------------------------------------

export const ACL_PAGE_SIZE = 50;

export interface AclView {
	sid: string;
	name: string;
	kind: PrincipalKind;
	type: 'allow' | 'deny';
	right: string;
	inherited: boolean;
	/** Zahl der Personen (bei Gruppen die Mitglieder, auch verschachtelt) */
	persons: number | null;
}

/** Ordner mit gespeicherten Rechten, mit aufgelösten Namen. */
export async function listFolderAcls(
	scanId: string,
	f: { sourceId?: string; top?: string; onlyExplicit?: boolean },
	page = 1
) {
	const db = getDb();
	const cond = [
		eq(folders.scanId, scanId),
		isNotNull(folders.acl),
		sql`jsonb_typeof(${folders.acl}->'entries') = 'array'`
	];
	if (f.sourceId) cond.push(eq(folders.sourceId, f.sourceId));
	if (f.top) cond.push(sql`split_part(${folders.path}, '/', 1) = ${f.top}`);
	if (f.onlyExplicit)
		cond.push(sql`(${folders.acl}->>'explicit')::boolean and ${folders.depth} > 1`);
	const where = and(...cond);
	const [{ n }] = await db
		.select({ n: sql<number>`count(*)::int` })
		.from(folders)
		.where(where);
	const rows = await db
		.select({
			id: folders.id,
			path: folders.path,
			depth: folders.depth,
			acl: folders.acl,
			sourceName: sources.name
		})
		.from(folders)
		.innerJoin(sources, eq(sources.id, folders.sourceId))
		.where(where)
		.orderBy(sources.name, folders.path)
		.limit(ACL_PAGE_SIZE)
		.offset((Math.max(1, page) - 1) * ACL_PAGE_SIZE);

	const sids = [...new Set(rows.flatMap((r) => (r.acl as FolderAcl).entries.map((e) => e.sid)))];
	const known = sids.length
		? await db.select().from(principals).where(inArray(principals.sid, sids))
		: [];
	const bySid = new Map(known.map((p) => [p.sid, p]));
	return {
		total: n,
		pages: Math.max(1, Math.ceil(n / ACL_PAGE_SIZE)),
		rows: rows.map((r) => {
			const acl = r.acl as FolderAcl;
			return {
				id: r.id,
				path: r.path,
				depth: r.depth,
				sourceName: r.sourceName,
				explicit: acl.explicit,
				protected: acl.protected,
				entries: acl.entries.map((e): AclView => {
					const p = bySid.get(e.sid);
					const kind = (p?.kind ?? 'unknown') as PrincipalKind;
					return {
						sid: e.sid,
						name: p?.name ?? e.sid,
						kind,
						type: e.type,
						right: e.right,
						inherited: e.inherited,
						persons: kind === 'user' ? 1 : kind === 'group' ? (p?.members?.length ?? 0) : null
					};
				})
			};
		})
	};
}

/** Kennungen aus den Rechten, die sich nicht zuordnen lassen. */
export async function unresolvedPrincipals(scanId: string) {
	const sids = await sidsOfScan(scanId);
	if (sids.length === 0) return { unknown: [], pending: 0 };
	const known = await getDb().select().from(principals).where(inArray(principals.sid, sids));
	const seen = new Set(known.map((p) => p.sid));
	return {
		unknown: known
			.filter((p) => p.kind === 'unknown' || p.kind === 'local')
			.map((p) => ({ sid: p.sid, kind: p.kind })),
		/** noch gar nicht abgefragt (z. B. Graph nicht eingerichtet) */
		pending: sids.filter((s) => !seen.has(s)).length
	};
}
