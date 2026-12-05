/**
 * Bereichsansicht Schritt 4: alte Daten und Sonderfälle (docs/spec.md, Abschnitt 12).
 * Der Bereich entscheidet je Dateigruppe, was mit ihr geschieht, und legt fest, wer
 * an die Dateien darf, die in die neue Ablage außerhalb von Teams kommen.
 * Hier werden nur Entscheidungen gespeichert; angewendet werden sie später.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import {
	OLD_GROUP,
	SPECIAL_DECISION_ORDER,
	SPECIAL_RULES,
	SPECIAL_RULE_ORDER,
	type SpecialDecision,
	type SpecialRuleText
} from '../findings.ts';
import { areaAccess } from './area-access.ts';
import { areaScope } from './area-view.ts';
import { getDb } from './db/index.ts';
import {
	accounts,
	areaRoles,
	findings,
	folders,
	mappings,
	shareRights,
	specialDecisions
} from './db/schema.ts';
import { latestScanId } from './mappings.ts';

export const OLD_SHARE = 90;
const EXAMPLES = 6;
export const MAX_NOTE = 1000;

export interface SpecialGroup {
	key: string;
	text: SpecialRuleText;
	/** Regel der Funde, null beim Altbestand */
	rule: string | null;
	/** Betroffener Ordner beim Altbestand */
	folder: string | null;
	count: number;
	bytes: string | null;
	examples: string[];
	decision: SpecialDecision | '';
	note: string;
}

export type ShareRight = 'read' | 'change' | 'none';

export interface SharePerson {
	accountId: string;
	displayName: string;
	department: string | null;
	/** Ohne Konto im lokalen Verzeichnis sind keine Rechte auf dem Speicher möglich */
	possible: boolean;
	/** Verantwortliche und Vertretung haben immer Zugriff */
	fixed: boolean;
	suggested: ShareRight;
	right: ShareRight | '';
}

const isDecision = (v: string): v is SpecialDecision =>
	(SPECIAL_DECISION_ORDER as string[]).includes(v);

/** Dateigruppen des Bereichs mit Entscheidung. */
export async function specialGroups(
	areaId: string,
	opts: { lean?: boolean } = {}
): Promise<SpecialGroup[]> {
	const db = getDb();
	const scanId = await latestScanId();
	if (!scanId) return [];
	const base = and(
		eq(findings.scanId, scanId),
		await areaScope(areaId),
		eq(findings.status, 'open')
	);
	const [counts, decided, oldRows] = await Promise.all([
		db
			.select({
				rule: findings.rule,
				n: sql<number>`count(*)::int`,
				bytes: sql<string | null>`sum(("finding"."details"->>'bytes')::bigint)::text`
			})
			.from(findings)
			.where(and(base, inArray(findings.rule, SPECIAL_RULE_ORDER)))
			.groupBy(findings.rule),
		db.select().from(specialDecisions).where(eq(specialDecisions.areaId, areaId)),
		// Altbestand: zugeordnete Ordner des Bereichs, die seit 3 Jahren fast unverändert sind
		db
			.select({
				id: mappings.id,
				path: mappings.sourcePath,
				filesTotal: folders.filesTotal,
				bytesTotal: folders.bytesTotal
			})
			.from(mappings)
			.innerJoin(
				folders,
				and(
					eq(folders.scanId, scanId),
					eq(folders.sourceId, mappings.sourceId),
					eq(folders.path, mappings.sourcePath)
				)
			)
			.where(
				and(
					eq(mappings.areaId, areaId),
					sql`${mappings.targetKind} = 'team'`,
					sql`${folders.filesTotal} > 0`,
					sql`${folders.inactiveShare3y} > ${OLD_SHARE}`
				)
			)
			.orderBy(mappings.sourcePath)
	]);
	const byKey = new Map(decided.map((d) => [d.groupKey, d]));
	const stored = (key: string, options: SpecialDecision[]) => {
		const d = byKey.get(key);
		const decision = d && isDecision(d.decision) && options.includes(d.decision) ? d.decision : '';
		return { decision: decision as SpecialDecision | '', note: d?.note ?? '' };
	};

	const groups: SpecialGroup[] = [];
	for (const rule of SPECIAL_RULE_ORDER) {
		const c = counts.find((x) => x.rule === rule);
		if (!c) continue;
		const examples = opts.lean
			? []
			: await db
					.select({ path: findings.path })
					.from(findings)
					.where(and(base, eq(findings.rule, rule)))
					.orderBy(findings.path)
					.limit(EXAMPLES);
		const text = SPECIAL_RULES[rule];
		groups.push({
			key: rule,
			text,
			rule,
			folder: null,
			count: c.n,
			bytes: c.bytes,
			examples: examples.map((e) => e.path),
			...stored(rule, text.options)
		});
	}
	for (const o of oldRows) {
		const key = `old:${o.id}`;
		groups.push({
			key,
			text: OLD_GROUP,
			rule: null,
			folder: o.path,
			count: o.filesTotal,
			bytes: o.bytesTotal.toString(),
			examples: [],
			...stored(key, OLD_GROUP.options)
		});
	}
	return groups;
}

/**
 * Wer darf an die Dateien, die auf dem Speicher bleiben? Zur Wahl stehen die Personen,
 * die in Schritt 3 Zugriff bekommen, dazu Verantwortliche und Vertretung.
 */
export async function sharePeople(areaId: string): Promise<SharePerson[]> {
	const db = getDb();
	const [spaces, roles, rights] = await Promise.all([
		areaAccess(areaId),
		db
			.select({ accountId: areaRoles.accountId })
			.from(areaRoles)
			.where(eq(areaRoles.areaId, areaId)),
		db.select().from(shareRights).where(eq(shareRights.areaId, areaId))
	]);
	const fixed = new Set(roles.map((r) => r.accountId));
	// Vorschlag aus dem bisherigen Recht: Wer nur lesen konnte, bekommt Lesen, sonst Ändern
	const suggested = new Map<string, ShareRight>();
	for (const s of spaces) {
		for (const p of s.people) {
			if (p.choice === '' || p.choice === 'none') continue;
			const right: ShareRight = p.readOnlyBefore ? 'read' : 'change';
			if (suggested.get(p.accountId) !== 'change') suggested.set(p.accountId, right);
		}
	}
	for (const id of fixed) suggested.set(id, 'change');
	const ids = [...suggested.keys()];
	if (ids.length === 0) return [];
	const rows = await db
		.select({
			id: accounts.id,
			displayName: accounts.displayName,
			department: accounts.department,
			onPremSid: accounts.onPremSid,
			enabled: accounts.enabled
		})
		.from(accounts)
		.where(inArray(accounts.id, ids));
	const stored = new Map(rights.map((r) => [r.accountId, r.right]));
	return rows
		.filter((a) => a.enabled)
		.map((a): SharePerson => {
			const isFixed = fixed.has(a.id);
			const right = stored.get(a.id);
			return {
				accountId: a.id,
				displayName: a.displayName,
				department: a.department,
				possible: !!a.onPremSid,
				fixed: isFixed,
				suggested: suggested.get(a.id) ?? 'read',
				right: isFixed
					? 'change'
					: right === 'read' || right === 'change' || right === 'none'
						? right
						: ''
			};
		})
		.sort((a, b) => a.displayName.localeCompare(b.displayName, 'de'));
}

/**
 * Alles für Schritt 4. Die Rechte sind nur gefragt, wenn etwas in die neue Ablage kommt:
 * durch eine Entscheidung des Bereichs oder weil die IT einen ganzen Ordner dorthin zugeordnet hat.
 */
/** `lean`: ohne Beispielpfade je Gruppe (für Checkliste und Übersicht). */
export async function areaSpecial(areaId: string, opts: { lean?: boolean } = {}) {
	const groups = await specialGroups(areaId, opts);
	const keeps = groups.some((g) => g.decision === 'keep_nas') || (await hasShareFolders(areaId));
	const people = keeps ? await sharePeople(areaId) : [];
	const pendingGroups = groups.filter((g) => g.decision === '').length;
	const pendingRights = people.filter((p) => p.possible && p.right === '').length;
	return {
		groups,
		keeps,
		people,
		progress: {
			groups: groups.length,
			pendingGroups,
			pendingRights,
			done: pendingGroups === 0 && pendingRights === 0
		}
	};
}

/** Hat die IT einen ganzen Ordner des Bereichs der neuen Ablage zugeordnet? */
export async function hasShareFolders(areaId: string): Promise<boolean> {
	const [row] = await getDb()
		.select({ id: mappings.id })
		.from(mappings)
		.where(and(eq(mappings.areaId, areaId), eq(mappings.targetKind, 'nas')))
		.limit(1);
	return !!row;
}

export type SaveResult = 'ok' | 'unknown' | 'invalid';

/** Speichert die Entscheidung für eine Dateigruppe des Bereichs. */
export async function saveSpecialDecision(
	areaId: string,
	key: string,
	decision: string,
	note: string,
	actor: string
): Promise<{ result: SaveResult; before?: string }> {
	const group = (await specialGroups(areaId)).find((g) => g.key === key);
	if (!group) return { result: 'unknown' };
	if (!isDecision(decision) || !group.text.options.includes(decision)) return { result: 'invalid' };
	const text = note.trim().slice(0, MAX_NOTE);

	const values = { decision, note: text || null, decidedBy: actor, decidedAt: new Date() };
	await getDb()
		.insert(specialDecisions)
		.values({ areaId, groupKey: key, ...values })
		.onConflictDoUpdate({
			target: [specialDecisions.areaId, specialDecisions.groupKey],
			set: values
		});
	return { result: 'ok', before: group.decision };
}

/** Übernimmt für alle offenen Gruppen den Vorschlag. */
export async function acceptSpecialSuggestions(areaId: string, actor: string) {
	const done: { key: string; decision: SpecialDecision }[] = [];
	for (const g of await specialGroups(areaId)) {
		if (g.decision !== '') continue;
		await saveSpecialDecision(areaId, g.key, g.text.suggested, '', actor);
		done.push({ key: g.key, decision: g.text.suggested });
	}
	return done;
}

/** Speichert die Rechte auf dem Speicher. Es zählen nur Personen, die zur Wahl stehen. */
export async function saveShareRights(areaId: string, choices: Map<string, string>) {
	const db = getDb();
	const changes: { accountId: string; from: string; to: string }[] = [];
	for (const p of await sharePeople(areaId)) {
		if (p.fixed || !p.possible) continue;
		const to = choices.get(p.accountId);
		if (to === undefined || to === p.right) continue;
		if (to === '') {
			await db
				.delete(shareRights)
				.where(and(eq(shareRights.areaId, areaId), eq(shareRights.accountId, p.accountId)));
		} else if (to === 'read' || to === 'change' || to === 'none') {
			await db
				.insert(shareRights)
				.values({ areaId, accountId: p.accountId, right: to })
				.onConflictDoUpdate({
					target: [shareRights.areaId, shareRights.accountId],
					set: { right: to, appliedAt: null }
				});
		} else continue;
		changes.push({ accountId: p.accountId, from: p.right, to });
	}
	return changes;
}
