/**
 * Wer hatte bisher Zugriff? Leitet aus den Rechten der Ordner die Personen ab
 * (docs/spec.md, Abschnitt 9, Bereichsansicht Schritt 3). Reine Funktionen.
 */
import { RIGHT_LABEL, type AccessRole } from '../access.ts';
import type { FolderAcl, Right } from './scan/acl.ts';
import { EVERYONE, isAdminSid, isDomainUsers, type SuggestPrincipal } from './suggest.ts';

export interface PrincipalWithUnmatched extends SuggestPrincipal {
	unmatchedMembers?: number;
}

export interface Candidate {
	accountId: string;
	/** Höchstes bisheriges Recht */
	right: Right;
	/** Woher der Zugriff kommt, z. B. „über ‚Finanzen‘ (Ändern)“ */
	origins: string[];
}

export interface Candidates {
	people: Map<string, Candidate>;
	/** Bisher hatten alle Zugriff (Jeder, Authentifizierte Benutzer, Domänen-Benutzer) */
	everyone: boolean;
	/** Personen in Gruppen ohne Konto in Microsoft 365 */
	withoutAccount: number;
}

const RANK: Record<string, number> = { full: 3, change: 2, read: 1, other: 0 };

/** Personen mit Zugriff aus den Rechten eines oder mehrerer Ordner. */
export function candidatesFrom(
	acls: FolderAcl[],
	principals: PrincipalWithUnmatched[]
): Candidates {
	const bySid = new Map(principals.map((p) => [p.sid, p]));
	const out: Candidates = { people: new Map(), everyone: false, withoutAccount: 0 };
	const counted = new Set<string>();
	const add = (accountId: string, right: Right, origin: string) => {
		const c = out.people.get(accountId) ?? { accountId, right, origins: [] };
		if (RANK[right] > RANK[c.right]) c.right = right;
		if (!c.origins.includes(origin)) c.origins.push(origin);
		out.people.set(accountId, c);
	};
	for (const acl of acls) {
		for (const e of acl.entries) {
			if (e.type !== 'allow' || e.right === 'other' || isAdminSid(e.sid)) continue;
			if (EVERYONE.has(e.sid) || isDomainUsers(e.sid)) {
				out.everyone = true;
				continue;
			}
			const p = bySid.get(e.sid);
			const label = RIGHT_LABEL[e.right] ?? e.right;
			if (p?.kind === 'user' && p.accountId) {
				add(p.accountId, e.right, `direkt eingetragen (${label})`);
			} else if (p?.kind === 'group') {
				for (const m of p.members ?? [])
					add(m, e.right, `über „${p.name ?? 'eine Gruppe'}“ (${label})`);
				if (!counted.has(e.sid)) {
					counted.add(e.sid);
					out.withoutAccount += p.unmatchedMembers ?? 0;
				}
			}
		}
	}
	return out;
}

/** Vorschlag für die Rolle: Verantwortliche des Bereichs werden Besitzer. */
export function suggestRole(
	right: Right,
	opts: { enabled: boolean; isAreaOwner: boolean; ownerAllowed: boolean }
): AccessRole | 'none' {
	if (!opts.enabled) return 'none';
	if (opts.isAreaOwner && opts.ownerAllowed) return 'owner';
	// Wer bisher nur lesen konnte, wird als Mitglied vorgeschlagen; die Ansicht weist darauf hin
	void right;
	return 'member';
}

/** Abteilung der Mehrheit (über die Hälfte der Personen mit Abteilung), sonst null. */
export function majorityDepartment(departments: (string | null)[]): string | null {
	const count = new Map<string, number>();
	let total = 0;
	for (const d of departments) {
		const name = d?.trim();
		if (!name) continue;
		total++;
		count.set(name, (count.get(name) ?? 0) + 1);
	}
	for (const [name, n] of count) if (n * 2 > total) return name;
	return null;
}
