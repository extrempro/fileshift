/**
 * Vorschläge für Mapping und Zuständigkeiten aus Scan und Berechtigungen
 * (docs/spec.md, Abschnitt 8). Reine Funktionen: Die Daten kommen von außen.
 * Alles ist Vorschlag; übernommen wird nur, was die IT bestätigt.
 */
import { DEFAULT_PATTERN, applyPattern } from '../naming.ts';
import type { FolderAcl } from './scan/acl.ts';

export interface SuggestFolder {
	sourceId: string;
	sourceName: string;
	path: string;
	filesTotal: number;
	bytesTotal: string;
	inactiveShare3y: number | null;
	acl: FolderAcl | null;
	/** Zahl der Ordner darunter */
	subfolders?: number;
	/** Hinweise aus dem Laden, z. B. zu nicht gelesenen Rechten */
	notes?: string[];
}

export interface SuggestPrincipal {
	sid: string;
	kind: string;
	name: string | null;
	accountId: string | null;
	members: string[] | null;
}

export interface SuggestAccount {
	id: string;
	displayName: string;
	department: string | null;
	enabled: boolean;
}

export interface ChannelSuggestion {
	path: string;
	name: string;
	persons: number;
	filesTotal: number;
}

export interface OwnerCandidate {
	accountId: string;
	displayName: string;
	department: string | null;
	reason: string;
}

export type SuggestionKind = 'team' | 'archive' | 'review';

export interface Suggestion {
	sourceId: string;
	sourceName: string;
	path: string;
	filesTotal: number;
	bytesTotal: string;
	/** Hat Unterordner und lässt sich aufteilen */
	splittable: boolean;
	kind: SuggestionKind;
	/** Name des Teams bzw. der Archiv-Site */
	teamName: string;
	/** Gemeinsamer Bereich (Transferordner mehrerer Abteilungen) */
	shared: boolean;
	/** Personen mit Zugriff, null wenn alle oder unbekannt */
	persons: number | null;
	departments: { name: string; persons: number }[];
	channels: ChannelSuggestion[];
	owners: OwnerCandidate[];
	hints: string[];
}

export const ARCHIVE_SHARE = 90;
export const LIBRARY_FILE_LIMIT = 300_000;
export const PRIVATE_CHANNEL_LIMIT = 30;
const MAX_OWNERS = 6;
/** Gruppen mit Schreibrecht zählen für Zuständige nur, wenn sie so klein sind */
const SMALL_GROUP = 5;

/** „Jeder“ und „Authentifizierte Benutzer“ */
export const EVERYONE = new Set(['S-1-1-0', 'S-1-5-11']);
/** Domänen-Benutzer: alle Konten der Domäne */
export const isDomainUsers = (sid: string) => /^S-1-5-21-.+-513$/.test(sid);
/** Administratoren und System: sagen nichts über die fachliche Nutzung */
export const isAdminSid = (sid: string) =>
	sid === 'S-1-5-18' || sid === 'S-1-5-32-544' || /^S-1-5-21-.+-(500|512|519)$/.test(sid);

interface Access {
	everyone: boolean;
	/** Konto-IDs mit Zugriff */
	all: Set<string>;
	/** Es gibt Einträge, die sich niemandem zuordnen lassen */
	unresolved: boolean;
}

function accessOf(acl: FolderAcl, bySid: Map<string, SuggestPrincipal>): Access {
	const out: Access = { everyone: false, all: new Set(), unresolved: false };
	for (const e of acl.entries) {
		if (e.type !== 'allow' || e.right === 'other' || isAdminSid(e.sid)) continue;
		if (EVERYONE.has(e.sid) || isDomainUsers(e.sid)) {
			out.everyone = true;
			continue;
		}
		const p = bySid.get(e.sid);
		if (p?.kind === 'user' && p.accountId) out.all.add(p.accountId);
		else if (p?.kind === 'group') for (const m of p.members ?? []) out.all.add(m);
		else if (p?.kind !== 'wellknown') out.unresolved = true;
	}
	return out;
}

const CHANNEL_BAD = /[~#%&*{}+/\\:<>?|'"]/g;

/** Macht aus einem Ordnernamen einen gültigen Kanalnamen. */
export function channelNameFrom(folderName: string): string {
	const name = folderName
		.replace(CHANNEL_BAD, ' ')
		.replace(/\s+/g, ' ')
		.replace(/^[_.\s]+|[.\s]+$/g, '')
		.slice(0, 50)
		.trim();
	return name || 'Kanal';
}

/** Macht aus einem Ordnernamen einen Namen für Team oder Archiv-Site. */
export function teamNameFrom(folderName: string): string {
	const name = folderName.replace(/\s+/g, ' ').trim().slice(0, 120);
	return /[A-Za-z0-9]/.test(name.normalize('NFKD')) ? name : `Team ${name}`.trim();
}

/**
 * Vorschlag für den Teamnamen beim Zuordnen von Hand: Liegt der Ordner in einem schon
 * zugeordneten Ordner, gehört er in dessen Team. Sonst heißt das Team wie der Ordner selbst,
 * nicht wie ein Sammelordner darüber.
 */
export function manualTeamName(
	path: string,
	rows: { sourcePath: string; targetKind: string; teamName: string | null }[],
	pattern: string
): string {
	let parent: (typeof rows)[number] | null = null;
	for (const r of rows) {
		if (r.targetKind === 'nas' || !r.teamName || !path.startsWith(r.sourcePath + '/')) continue;
		if (!parent || r.sourcePath.length > parent.sourcePath.length) parent = r;
	}
	if (parent?.teamName) return parent.teamName;
	return applyPattern(pattern, teamNameFrom(path.split('/').pop() ?? path));
}

function unique(name: string, taken: Set<string>): string {
	let candidate = name;
	for (let i = 2; taken.has(candidate.toLowerCase()); i++) {
		const suffix = ` ${i}`;
		candidate = name.slice(0, 50 - suffix.length) + suffix;
	}
	taken.add(candidate.toLowerCase());
	return candidate;
}

function ownerCandidates(
	acl: FolderAcl,
	bySid: Map<string, SuggestPrincipal>,
	accounts: Map<string, SuggestAccount>
): OwnerCandidate[] {
	// Rang: Vollzugriff direkt, Vollzugriff über Gruppe, Schreibrecht direkt, Schreibrecht über kleine Gruppe
	const ranked = new Map<string, { rank: number; reason: string }>();
	const add = (accountId: string, rank: number, reason: string) => {
		const account = accounts.get(accountId);
		if (!account?.enabled) return;
		const old = ranked.get(accountId);
		if (!old || rank < old.rank) ranked.set(accountId, { rank, reason });
	};
	for (const e of acl.entries) {
		if (e.type !== 'allow' || isAdminSid(e.sid)) continue;
		if (e.right !== 'full' && e.right !== 'change') continue;
		const p = bySid.get(e.sid);
		const full = e.right === 'full';
		if (p?.kind === 'user' && p.accountId) {
			add(
				p.accountId,
				full ? 0 : 2,
				full ? 'Vollzugriff, direkt eingetragen' : 'Schreibrecht, direkt eingetragen'
			);
		} else if (p?.kind === 'group' && !isDomainUsers(e.sid)) {
			const members = p.members ?? [];
			const group = p.name ?? 'eine Gruppe';
			if (full) for (const m of members) add(m, 1, `Vollzugriff über „${group}“`);
			else if (members.length <= SMALL_GROUP)
				for (const m of members) add(m, 3, `Schreibrecht über „${group}“`);
		}
	}
	return [...ranked.entries()]
		.map(([accountId, r]) => ({ accountId, ...r, account: accounts.get(accountId)! }))
		.sort(
			(a, b) => a.rank - b.rank || a.account.displayName.localeCompare(b.account.displayName, 'de')
		)
		.slice(0, MAX_OWNERS)
		.map((c) => ({
			accountId: c.accountId,
			displayName: c.account.displayName,
			department: c.account.department,
			reason: c.reason
		}));
}

function departmentsOf(ids: Set<string>, accounts: Map<string, SuggestAccount>) {
	const count = new Map<string, number>();
	let withDepartment = 0;
	for (const id of ids) {
		const d = accounts.get(id)?.department?.trim();
		if (!d) continue;
		withDepartment++;
		count.set(d, (count.get(d) ?? 0) + 1);
	}
	// Abteilungen mit Gewicht: mindestens 2 Personen und 15 % der Personen mit Abteilung
	return [...count.entries()]
		.filter(([, n]) => n >= 2 && n / withDepartment >= 0.15)
		.map(([name, persons]) => ({ name, persons }))
		.sort((a, b) => b.persons - a.persons || a.name.localeCompare(b.name, 'de'));
}

const isSubset = (a: Set<string>, b: Set<string>) => [...a].every((x) => b.has(x));

/**
 * Baut je Ordner einen Vorschlag (oberste Ebene oder direkt unter einem Sammelordner).
 * subfolders: Ordner darunter mit eigenen Rechten (Vererbung unterbrochen oder ergänzt).
 */
export function buildSuggestions(
	tops: SuggestFolder[],
	subfolders: SuggestFolder[],
	principals: SuggestPrincipal[],
	accountList: SuggestAccount[],
	/** Namensmuster für Teams, z. B. „ABT-{name}“ */
	pattern: string = DEFAULT_PATTERN
): Suggestion[] {
	const bySid = new Map(principals.map((p) => [p.sid, p]));
	const accounts = new Map(accountList.map((a) => [a.id, a]));

	return tops.map((top): Suggestion => {
		const hints: string[] = [...(top.notes ?? [])];
		const base = {
			sourceId: top.sourceId,
			sourceName: top.sourceName,
			path: top.path,
			filesTotal: top.filesTotal,
			bytesTotal: top.bytesTotal,
			splittable: (top.subfolders ?? 0) > 0
		};
		const folderName = top.path.split('/').pop() ?? top.path;
		const plainName = teamNameFrom(folderName);
		// Teams folgen dem Namensmuster, Archive behalten den Ordnernamen
		const teamName = applyPattern(pattern, plainName);
		const old =
			top.filesTotal > 0 && top.inactiveShare3y !== null && top.inactiveShare3y > ARCHIVE_SHARE;

		if (!top.acl) {
			hints.push(
				'Die Rechte dieses Ordners wurden nicht gelesen. Der Vorschlag beruht nur auf dem Namen.'
			);
			if (old) hints.push(`${top.inactiveShare3y} % der Dateien sind seit 3 Jahren unverändert.`);
			return {
				...base,
				kind: old ? 'archive' : 'team',
				teamName: old ? `${plainName} Archiv`.slice(0, 120) : teamName,
				shared: false,
				persons: null,
				departments: [],
				channels: [],
				owners: [],
				hints
			};
		}

		const access = accessOf(top.acl, bySid);
		const departments = access.everyone ? [] : departmentsOf(access.all, accounts);
		const owners = ownerCandidates(top.acl, bySid, accounts);
		if (access.unresolved) {
			hints.push(
				'Einige Einträge in den Rechten lassen sich niemandem zuordnen (siehe Berechtigungen).'
			);
		}
		if (top.acl.entries.some((e) => e.type === 'deny')) {
			hints.push('Es gibt Verweigern-Einträge. Teams kennt das nicht; bitte von Hand prüfen.');
		}

		// Transferordner für alle: kein fertiger Vorschlag
		if (access.everyone || departments.length > 3) {
			hints.push(
				access.everyone
					? 'Alle haben Zugriff. Für einen Transferordner für alle: aufräumen, Inhalte den Abteilungen zuordnen, den Rest archivieren.'
					: `${departments.length} Abteilungen haben Zugriff. Aufräumen, Inhalte den Abteilungen zuordnen, den Rest archivieren.`
			);
			if (old) hints.push(`${top.inactiveShare3y} % der Dateien sind seit 3 Jahren unverändert.`);
			return {
				...base,
				kind: 'review',
				teamName,
				shared: false,
				persons: access.everyone ? null : access.all.size,
				departments,
				channels: [],
				owners,
				hints
			};
		}

		const own = subfolders
			.filter((f) => f.sourceId === top.sourceId && f.path.startsWith(top.path + '/') && f.acl)
			.sort((a, b) => a.path.localeCompare(b.path));

		if (old) {
			hints.push(
				`${top.inactiveShare3y} % der Dateien sind seit 3 Jahren unverändert: Archiv-Site ohne Team.`
			);
			if (own.length > 0) {
				hints.push(
					`${own.length} Unterordner haben eigene Rechte. Eine Archiv-Site hat keine Kanäle; bitte prüfen, ob das Archiv für alle Berechtigten lesbar sein darf.`
				);
			}
			return {
				...base,
				kind: 'archive',
				teamName: `${plainName} Archiv`.slice(0, 120),
				shared: false,
				persons: access.all.size,
				departments,
				channels: [],
				owners,
				hints
			};
		}

		// Unterordner mit engeren Rechten werden private Kanäle
		const channels: ChannelSuggestion[] = [];
		const taken = new Set<string>(['allgemein', 'general']);
		let other = 0;
		let nested = 0;
		for (const sub of own) {
			const a = accessOf(sub.acl!, bySid);
			if (a.everyone || a.all.size === 0) {
				other++;
				continue;
			}
			const narrower = isSubset(a.all, access.all) && a.all.size < access.all.size;
			const same = isSubset(a.all, access.all) && a.all.size === access.all.size;
			if (same) continue;
			if (!narrower) {
				other++;
				continue;
			}
			if (channels.some((c) => sub.path.startsWith(c.path + '/'))) {
				nested++;
				continue;
			}
			channels.push({
				path: sub.path,
				name: unique(channelNameFrom(sub.path.split('/').pop() ?? ''), taken),
				persons: a.all.size,
				filesTotal: sub.filesTotal
			});
		}
		if (other > 0) {
			hints.push(
				`${other} Unterordner haben Rechte für Personen ohne Zugriff auf „${top.path}“ oder nicht zuordenbare Rechte. Dafür gibt es keinen Vorschlag; bitte in den Berechtigungen prüfen.`
			);
		}
		if (nested > 0) {
			hints.push(
				`${nested} Ordner mit eigenen Rechten liegen in einem vorgeschlagenen privaten Kanal. Kanäle lassen sich nicht schachteln; bitte prüfen.`
			);
		}
		if (channels.length > PRIVATE_CHANNEL_LIMIT) {
			hints.push(
				`Ein Team kann höchstens ${PRIVATE_CHANNEL_LIMIT} private Kanäle haben. Vorgeschlagen sind ${channels.length}; bitte zusammenfassen.`
			);
		}
		const shared = departments.length >= 2;
		if (shared) {
			hints.push(
				`Transferordner: ${departments.map((d) => d.name).join(', ')} haben Zugriff. Vorschlag: eigenes Team als gemeinsamer Bereich; ein geteilter Kanal in einem bestehenden Team ist die Alternative.`
			);
		}
		const library = top.filesTotal - channels.reduce((n, c) => n + c.filesTotal, 0);
		if (library > LIBRARY_FILE_LIMIT) {
			hints.push(
				`Die Bibliothek des Teams bekäme rund ${library.toLocaleString('de-DE')} Dateien. Über ${LIBRARY_FILE_LIMIT.toLocaleString('de-DE')} wird SharePoint träge; bitte aufteilen.`
			);
		}
		if (owners.length === 0) {
			hints.push(
				'Niemand mit Vollzugriff oder direktem Schreibrecht gefunden. Verantwortliche bitte selbst wählen.'
			);
		}
		return {
			...base,
			kind: 'team',
			teamName,
			shared,
			persons: access.all.size,
			departments,
			channels,
			owners,
			hints
		};
	});
}
