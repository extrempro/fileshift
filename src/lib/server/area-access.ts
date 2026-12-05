/**
 * Bereichsansicht Schritt 3: Zugriff bestätigen (docs/spec.md, Abschnitt 9).
 * Je Team, Kanal und Archiv des Bereichs: wer bisher Zugriff hatte und was der
 * Bereich dazu entscheidet. Alle Funktionen arbeiten nur im angegebenen Bereich.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import {
	rolesFor,
	spaceKey,
	spaceTitle,
	type AccessChoice,
	type AccessRole,
	type SpaceKind
} from '../access.ts';
import { candidatesFrom, majorityDepartment, suggestRole } from './access-suggest.ts';
import { startsWith } from './db/paths.ts';
import { getDb } from './db/index.ts';
import {
	accessDecisions,
	accounts,
	areaRoles,
	folders,
	mappings,
	principals
} from './db/schema.ts';
import { latestScanId } from './mappings.ts';
import { isUuid } from './report.ts';
import type { FolderAcl } from './scan/acl.ts';

const hasEntries = (acl: unknown): acl is FolderAcl =>
	!!acl && Array.isArray((acl as FolderAcl).entries);

/** Wie viele Ordner mit eigenen Rechten je Raum genannt werden */
const DEVIATING_SHOWN = 8;

export interface AccessPerson {
	accountId: string;
	displayName: string;
	department: string | null;
	enabled: boolean;
	/** Woher der bisherige Zugriff kommt; leer bei Personen, die der Bereich hinzugefügt hat */
	origins: string[];
	/** Vom Bereich hinzugefügt oder früher berechtigt, heute nicht mehr in den Rechten */
	extra: 'added' | 'former' | null;
	otherDepartment: boolean;
	/** Konnte bisher nur lesen: Als Mitglied darf die Person künftig auch ändern */
	readOnlyBefore: boolean;
	suggested: AccessRole | 'none';
	/** Entscheidung des Bereichs: Rolle, „kein Zugriff“ oder noch offen */
	choice: AccessChoice;
}

export interface AccessSpace {
	key: string;
	kind: SpaceKind;
	title: string;
	/** Bisherige Ordner, die in diesen Raum umziehen */
	folders: string[];
	everyone: boolean;
	withoutAccount: number;
	/** Die Rechte der Ordner sind (noch) nicht bekannt */
	rightsUnknown: boolean;
	people: AccessPerson[];
	pending: number;
	owners: number;
	roles: AccessRole[];
	/** Unterordner mit eigenen Rechten: In Teams gelten die Rechte des Raums */
	deviating: { paths: string[]; count: number };
}

function kindOf(m: { targetKind: string; channelType: string | null }): SpaceKind {
	if (m.targetKind === 'archive') return 'archive';
	if (m.channelType === 'private') return 'private';
	if (m.channelType === 'shared') return 'shared';
	return 'team';
}

/** Rechte eines Ordners: eigene, sonst die des nächsten Ordners darüber mit gespeicherten Rechten. */
async function effectiveAcl(
	scanId: string,
	sourceId: string,
	path: string
): Promise<FolderAcl | null> {
	const parts = path.split('/');
	const chain = parts.map((_, i) => parts.slice(0, i + 1).join('/'));
	const rows = await getDb()
		.select({ path: folders.path, acl: folders.acl })
		.from(folders)
		.where(
			and(eq(folders.scanId, scanId), eq(folders.sourceId, sourceId), inArray(folders.path, chain))
		);
	const usable = rows
		.filter((r) => hasEntries(r.acl))
		.sort((a, b) => b.path.length - a.path.length);
	return (usable[0]?.acl as FolderAcl | undefined) ?? null;
}

/** Unterordner mit eigenen Rechten unterhalb der Zeile, die zu keiner tieferen Zeile gehören. */
async function deviatingFolders(scanId: string, sourceId: string, path: string) {
	const rows = await getDb()
		.select({ path: folders.path })
		.from(folders)
		.where(
			and(
				eq(folders.scanId, scanId),
				eq(folders.sourceId, sourceId),
				startsWith('folder', `${path}/`),
				sql`("folder"."acl"->>'explicit')::boolean`,
				sql`not exists (select 1 from mapping d where d.source_id = "folder"."source_id"
					and length(d.source_path) > ${path.length}
					and ("folder"."path" = d.source_path
						or left("folder"."path", length(d.source_path) + 1) = d.source_path || '/'))`
			)
		)
		.orderBy(folders.path)
		.limit(200);
	return rows.map((r) => r.path);
}

/** Schritt 3: alle Räume des Bereichs mit Personen, Vorschlag und Entscheidung. */
export async function areaAccess(
	areaId: string,
	// lean: ohne die Liste der Unterordner mit eigenen Rechten (für Checkliste und Übersicht)
	opts: { lean?: boolean } = {}
): Promise<AccessSpace[]> {
	const db = getDb();
	const scanId = await latestScanId();
	const rows = await db
		.select()
		.from(mappings)
		.where(and(eq(mappings.areaId, areaId), sql`${mappings.targetKind} <> 'nas'`))
		.orderBy(mappings.sourcePath);

	// Räume bilden: Team (Standardkanäle), private und geteilte Kanäle, Archiv
	const spaces = new Map<
		string,
		{ kind: SpaceKind; team: string; channel: string; rows: typeof rows }
	>();
	for (const m of rows) {
		const kind = kindOf(m);
		const team = m.teamName ?? '';
		const channel = kind === 'private' || kind === 'shared' ? (m.channelName ?? '') : '';
		const key = spaceKey(kind, team, channel);
		const s = spaces.get(key) ?? { kind, team, channel, rows: [] };
		s.rows.push(m);
		spaces.set(key, s);
	}

	const [decisions, ownerRows] = await Promise.all([
		db.select().from(accessDecisions).where(eq(accessDecisions.areaId, areaId)),
		db
			.select({ accountId: areaRoles.accountId })
			.from(areaRoles)
			.where(and(eq(areaRoles.areaId, areaId), eq(areaRoles.role, 'owner')))
	]);
	const areaOwners = new Set(ownerRows.map((o) => o.accountId));

	// Rechte je Raum laden
	const prepared = [];
	for (const [key, s] of spaces) {
		const acls: FolderAcl[] = [];
		const deviating: string[] = [];
		if (scanId) {
			for (const m of s.rows) {
				const acl = await effectiveAcl(scanId, m.sourceId, m.sourcePath);
				if (acl) acls.push(acl);
				if (!opts.lean)
					deviating.push(...(await deviatingFolders(scanId, m.sourceId, m.sourcePath)));
			}
		}
		prepared.push({ key, s, acls, deviating });
	}
	const sids = [
		...new Set(prepared.flatMap((p) => p.acls.flatMap((a) => a.entries.map((e) => e.sid))))
	];
	const principalRows = sids.length
		? await db
				.select({
					sid: principals.sid,
					kind: principals.kind,
					name: principals.name,
					accountId: principals.accountId,
					members: principals.members,
					unmatchedMembers: principals.unmatchedMembers
				})
				.from(principals)
				.where(inArray(principals.sid, sids))
		: [];

	const built = prepared.map((p) => ({ ...p, candidates: candidatesFrom(p.acls, principalRows) }));
	// Nur gültige Kennungen abfragen: Mitgliederlisten sind Text und könnten Unsinn enthalten
	const accountIds = [
		...new Set([
			...built.flatMap((b) => [...b.candidates.people.keys()]),
			...decisions.map((d) => d.accountId)
		])
	].filter(isUuid);
	const accountRows = accountIds.length
		? await db
				.select({
					id: accounts.id,
					displayName: accounts.displayName,
					department: accounts.department,
					enabled: accounts.enabled
				})
				.from(accounts)
				.where(inArray(accounts.id, accountIds))
		: [];
	const accountById = new Map(accountRows.map((a) => [a.id, a]));

	const order: Record<SpaceKind, number> = { team: 0, private: 1, shared: 2, archive: 3 };
	return built
		.map(({ key, s, acls, deviating, candidates }): AccessSpace => {
			const roles = rolesFor(s.kind);
			const own = decisions.filter((d) => d.space === key);
			const ids = new Set([...candidates.people.keys(), ...own.map((d) => d.accountId)]);
			const major = majorityDepartment(
				[...candidates.people.keys()].map((id) => accountById.get(id)?.department ?? null)
			);
			const people: AccessPerson[] = [];
			for (const id of ids) {
				const account = accountById.get(id);
				if (!account) continue;
				const c = candidates.people.get(id);
				const d = own.find((x) => x.accountId === id);
				const added = (d?.origin as { added?: boolean } | undefined)?.added === true;
				const choice: AccessChoice =
					d?.decision === 'accept'
						? roles.includes(d.role as AccessRole)
							? (d.role as AccessRole)
							: // Rolle, die es hier nicht (mehr) gibt: neu entscheiden
								''
						: d?.decision === 'reject'
							? 'none'
							: '';
				people.push({
					accountId: id,
					displayName: account.displayName,
					department: account.department,
					enabled: account.enabled,
					origins: c?.origins ?? [],
					extra: c ? null : added ? 'added' : 'former',
					otherDepartment: !!major && !!account.department && account.department.trim() !== major,
					readOnlyBefore: c?.right === 'read',
					suggested: suggestRole(c?.right ?? 'change', {
						enabled: account.enabled,
						isAreaOwner: areaOwners.has(id),
						ownerAllowed: roles.includes('owner')
					}),
					choice
				});
			}
			people.sort((a, b) => a.displayName.localeCompare(b.displayName, 'de'));
			return {
				key,
				kind: s.kind,
				title: spaceTitle(s.kind, s.team, s.channel),
				folders: s.rows.map((m) => m.sourcePath),
				everyone: candidates.everyone,
				withoutAccount: candidates.withoutAccount,
				rightsUnknown: acls.length === 0,
				people,
				pending: people.filter((p) => p.choice === '').length,
				owners: people.filter((p) => p.choice === 'owner').length,
				roles,
				deviating: { paths: deviating.slice(0, DEVIATING_SHOWN), count: deviating.length }
			};
		})
		.sort((a, b) => order[a.kind] - order[b.kind] || a.title.localeCompare(b.title, 'de'));
}

/** Fortschritt in Schritt 3. */
export function accessProgress(spaces: AccessSpace[]) {
	const pending = spaces.reduce((n, s) => n + s.pending, 0);
	const people = spaces.reduce((n, s) => n + s.people.length, 0);
	/** Teams und Kanäle brauchen mindestens eine Besitzerin oder einen Besitzer */
	const withoutOwner = spaces.filter((s) => s.roles.includes('owner') && s.owners === 0).length;
	return {
		pending,
		decided: people - pending,
		people,
		withoutOwner,
		done: spaces.length > 0 && pending === 0 && withoutOwner === 0
	};
}

export interface AccessChange {
	accountId: string;
	from: AccessChoice;
	to: AccessChoice;
}

async function write(
	areaId: string,
	key: string,
	p: AccessPerson,
	to: AccessChoice,
	actor: string
) {
	const db = getDb();
	const where = and(
		eq(accessDecisions.areaId, areaId),
		eq(accessDecisions.space, key),
		eq(accessDecisions.accountId, p.accountId)
	);
	// Hinzugefügte Personen ohne Zugriff verschwinden wieder; offene Vorschläge brauchen keine Zeile
	if ((to === 'none' || to === '') && p.extra === 'added')
		return db.delete(accessDecisions).where(where);
	if (to === '' && p.extra === null) return db.delete(accessDecisions).where(where);
	const values = {
		role: to === 'none' || to === '' ? 'member' : to,
		decision: to === '' ? 'pending' : to === 'none' ? 'reject' : 'accept',
		decidedBy: actor,
		decidedAt: new Date()
	};
	return db
		.insert(accessDecisions)
		.values({
			areaId,
			space: key,
			accountId: p.accountId,
			origin: { origins: p.origins },
			...values
		})
		.onConflictDoUpdate({
			target: [accessDecisions.areaId, accessDecisions.space, accessDecisions.accountId],
			set: values
		});
}

/**
 * Speichert die Auswahl für einen Raum. Es zählen nur Personen, die in diesem Raum
 * zur Wahl stehen, und nur Rollen, die es dort gibt. Gibt die Änderungen zurück,
 * oder null, wenn es den Raum im Bereich nicht gibt.
 */
export async function saveAccess(
	areaId: string,
	key: string,
	choices: Map<string, string>,
	actor: string
): Promise<AccessChange[] | null> {
	const space = (await areaAccess(areaId)).find((s) => s.key === key);
	if (!space) return null;
	const changes: AccessChange[] = [];
	for (const p of space.people) {
		const raw = choices.get(p.accountId);
		if (raw === undefined) continue;
		const to: AccessChoice | null =
			raw === '' || raw === 'none'
				? raw
				: space.roles.includes(raw as AccessRole)
					? (raw as AccessRole)
					: null;
		if (to === null || to === p.choice) continue;
		await write(areaId, key, p, to, actor);
		changes.push({ accountId: p.accountId, from: p.choice, to });
	}
	return changes;
}

/** Übernimmt für alle noch offenen Personen eines Raums den Vorschlag. */
export async function acceptSuggested(areaId: string, key: string, actor: string) {
	const space = (await areaAccess(areaId)).find((s) => s.key === key);
	if (!space) return null;
	const changes: AccessChange[] = [];
	for (const p of space.people) {
		if (p.choice !== '') continue;
		await write(areaId, key, p, p.suggested, actor);
		changes.push({ accountId: p.accountId, from: '', to: p.suggested });
	}
	return changes;
}

/** Fügt eine Person hinzu, die bisher keinen Zugriff hatte (als Mitglied). */
export async function addAccessPerson(
	areaId: string,
	key: string,
	accountId: string,
	actor: string
) {
	const db = getDb();
	const space = (await areaAccess(areaId)).find((s) => s.key === key);
	if (!space) return 'no-space' as const;
	const [account] = await db
		.select({ enabled: accounts.enabled, displayName: accounts.displayName })
		.from(accounts)
		.where(eq(accounts.id, accountId))
		.limit(1);
	if (!account?.enabled) return 'no-account' as const;
	const existing = space.people.find((p) => p.accountId === accountId);
	if (existing && existing.choice !== '' && existing.choice !== 'none') return 'exists' as const;
	if (existing) {
		await write(areaId, key, existing, 'member', actor);
	} else {
		await db.insert(accessDecisions).values({
			areaId,
			space: key,
			accountId,
			role: 'member',
			decision: 'accept',
			origin: { added: true },
			decidedBy: actor,
			decidedAt: new Date()
		});
	}
	return { displayName: account.displayName };
}
