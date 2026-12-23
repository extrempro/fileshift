/**
 * Plan für die Teams-Anlage (docs/spec.md, Abschnitt 10): was fileshift anlegen
 * würde und was schon existiert. Hier wird nur gelesen und gerechnet; angelegt
 * wird nichts.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { spaceKey } from '../access.ts';
import { DEFAULT_CHANNEL } from '../mapping.ts';
import { DEFAULT_PATTERN, matchesPattern, validatePattern } from '../naming.ts';
import { getDb } from './db/index.ts';
import {
	accessDecisions,
	accounts,
	areaRoles,
	areas,
	mappings,
	provisionedChannels,
	provisionedTeams
} from './db/schema.ts';
import { graphGet, type GraphGet } from './graph.ts';
import { getSetting, setSetting } from './settings.ts';

export const PRIVATE_CHANNEL_LIMIT = 30;

export interface PlanMapping {
	areaId: string | null;
	targetKind: string;
	teamName: string | null;
	channelName: string | null;
	channelType: string | null;
}

export interface PlanArea {
	id: string;
	name: string;
	released: boolean;
	/** Stand des Umzugs */
	phase: string;
	/** Konto-IDs der Verantwortlichen */
	owners: string[];
}

export interface PlanDecision {
	areaId: string;
	space: string;
	accountId: string;
	role: string;
}

export interface ExistingGroup {
	id: string;
	displayName: string;
	isTeam: boolean;
}

export interface PlanChannel {
	name: string;
	type: 'standard' | 'private' | 'shared';
	owners: number;
	/** Konto-IDs der Besitzer (nur private und geteilte Kanäle) */
	ownerIds: string[];
	/** Mitglieder, die am Stichtag freigeschaltet werden */
	later: number;
	/** Konto-IDs dieser Mitglieder */
	laterIds: string[];
}

export interface MemberTarget {
	/** „team“, „archive“ oder „channel:<Name in Kleinbuchstaben>“ */
	space: string;
	accountId: string;
}

/** Schlüssel, unter dem ein freigeschaltetes Mitglied gemerkt wird. */
export const memberKey = (t: MemberTarget) => `${t.space}|${t.accountId}`;

/**
 * Wer am Stichtag wo dazukommt. Wer in einen privaten Kanal soll, muss auch im Team
 * sein; solche Personen werden deshalb zuerst Mitglied des Teams.
 */
export function memberTargets(
	team: Pick<PlanTeam, 'kind' | 'owners' | 'laterIds' | 'channels'> & { adopted?: boolean }
) {
	// Übernommenes Team: Wer Mitglied ist, entscheidet nicht fileshift
	if (team.adopted) return [];
	if (team.kind === 'archive') {
		return team.laterIds.map((accountId) => ({ space: 'archive', accountId }));
	}
	const inTeam = new Set([...team.owners, ...team.laterIds]);
	const out: MemberTarget[] = team.laterIds.map((accountId) => ({ space: 'team', accountId }));
	for (const c of team.channels) {
		if (c.type !== 'private') continue;
		for (const id of [...c.ownerIds, ...c.laterIds]) {
			if (inTeam.has(id)) continue;
			inTeam.add(id);
			out.push({ space: 'team', accountId: id });
		}
	}
	for (const c of team.channels) {
		if (c.type === 'standard') continue;
		for (const accountId of c.laterIds) {
			out.push({ space: `channel:${c.name.trim().toLowerCase()}`, accountId });
		}
	}
	return out;
}

/** Ab diesem Stand des Umzugs dürfen Mitglieder freigeschaltet werden. */
export const ACTIVATION_PHASES = ['cutover', 'done'];

export type PlanAction = 'create' | 'exists' | 'check' | 'blocked' | 'provisioning' | 'ready';

export interface PlanTeam {
	name: string;
	kind: 'team' | 'archive';
	areas: string[];
	/** IDs der beteiligten Bereiche */
	areaIds: string[];
	/** Konto-IDs der künftigen Besitzer */
	owners: string[];
	later: number;
	/** Konto-IDs der Mitglieder, die am Stichtag dazukommen */
	laterIds: string[];
	/** Stand des Umzugs der beteiligten Bereiche */
	phases: string[];
	channels: PlanChannel[];
	/** Stand in Microsoft 365: null = nicht geprüft */
	existing: ExistingGroup[] | null;
	action: PlanAction;
	problems: string[];
	notes: string[];
	/** Vorhandenes Team, das fileshift übernommen hat (Besitzer und Mitglieder bleiben, wie sie sind) */
	adopted: boolean;
}

const lower = (s: string) => s.trim().toLowerCase();

/** Baut den Plan aus Mapping, Bereichen und den Entscheidungen aus Schritt 3. */
export function buildPlan(input: {
	mappings: PlanMapping[];
	areas: PlanArea[];
	decisions: PlanDecision[];
	pattern: string;
	/** Gruppen aus Microsoft 365 mit passendem Namen; null = nicht geprüft */
	existing: ExistingGroup[] | null;
	/** Von fileshift schon Angelegtes: „team:<name>“ bzw. „archive:<name>“ in Kleinbuchstaben → Stand */
	provisioned?: Map<string, string>;
	/** Davon nur übernommen (gleiche Schlüssel) */
	adopted?: Set<string>;
}): PlanTeam[] {
	const areaById = new Map(input.areas.map((a) => [a.id, a]));
	const groups = new Map<string, { name: string; kind: 'team' | 'archive'; rows: PlanMapping[] }>();
	for (const m of input.mappings) {
		if (m.targetKind === 'nas' || !m.teamName || !m.areaId || !areaById.has(m.areaId)) continue;
		const kind = m.targetKind === 'archive' ? 'archive' : 'team';
		const key = `${kind}:${lower(m.teamName)}`;
		const g = groups.get(key) ?? { name: m.teamName.trim(), kind, rows: [] };
		g.rows.push(m);
		groups.set(key, g);
	}
	const peopleIn = (areaIds: string[], space: string, roles: string[]) =>
		new Set(
			input.decisions
				.filter((d) => areaIds.includes(d.areaId) && d.space === space && roles.includes(d.role))
				.map((d) => d.accountId)
		);

	return [...groups.values()]
		.map((g): PlanTeam => {
			const areaIds = [...new Set(g.rows.map((m) => m.areaId!))];
			const ownAreas = areaIds.map((id) => areaById.get(id)!);
			const problems: string[] = [];
			const notes: string[] = [];
			const space = spaceKey(g.kind, g.name);

			// Besitzer: laut Schritt 3, dazu die Verantwortlichen der Bereiche
			const owners = peopleIn(areaIds, space, ['owner']);
			for (const a of ownAreas) for (const o of a.owners) owners.add(o);
			const later = peopleIn(areaIds, space, ['member']);
			for (const o of owners) later.delete(o);

			const channels: PlanChannel[] = [];
			if (g.kind === 'team') {
				const seen = new Set<string>();
				for (const m of g.rows) {
					const type = (m.channelType ?? 'standard') as PlanChannel['type'];
					const name = (m.channelName ?? '').trim() || DEFAULT_CHANNEL;
					const key = lower(name);
					if (seen.has(key)) continue;
					seen.add(key);
					if (type === 'standard') {
						if (key !== lower(DEFAULT_CHANNEL))
							channels.push({ name, type, owners: 0, ownerIds: [], later: 0, laterIds: [] });
						continue;
					}
					const cSpace = spaceKey(type, g.name, name);
					const cOwners = peopleIn(areaIds, cSpace, ['owner']);
					const cLater = peopleIn(areaIds, cSpace, ['member']);
					for (const o of cOwners) cLater.delete(o);
					if (cOwners.size === 0) {
						problems.push(
							`Der ${type === 'private' ? 'private' : 'geteilte'} Kanal „${name}“ hat keinen Besitzer.`
						);
					}
					channels.push({
						name,
						type,
						owners: cOwners.size,
						ownerIds: [...cOwners],
						later: cLater.size,
						laterIds: [...cLater]
					});
				}
				channels.sort((a, b) => a.name.localeCompare(b.name, 'de'));
				const privates = channels.filter((c) => c.type === 'private').length;
				if (privates > PRIVATE_CHANNEL_LIMIT) {
					problems.push(
						`${privates} private Kanäle: Ein Team kann höchstens ${PRIVATE_CHANNEL_LIMIT} haben.`
					);
				}
			}

			const open = ownAreas.filter((a) => !a.released);
			if (open.length > 0) {
				problems.push(
					`Noch nicht freigegeben: ${open.map((a) => a.name).join(', ')}. Angelegt wird erst nach der Freigabe.`
				);
			}
			if (owners.size === 0)
				problems.push('Es gibt keinen Besitzer. Ein Team braucht mindestens einen.');
			if (g.kind === 'team' && !matchesPattern(input.pattern, g.name)) {
				problems.push(`Der Name passt nicht zum Namensmuster „${input.pattern}“.`);
			}
			if (ownAreas.length > 1) {
				notes.push(
					'Mehrere Bereiche ziehen in dieses Team. Ihre Entscheidungen werden zusammengeführt.'
				);
			}
			if (g.kind === 'archive') {
				notes.push('Archiv: Microsoft-365-Gruppe mit Site, ohne Team.');
			}

			const existing =
				input.existing === null
					? null
					: input.existing.filter((e) => lower(e.displayName) === lower(g.name));
			let action: PlanAction = problems.length > 0 ? 'blocked' : 'create';
			const own = input.provisioned?.get(`${g.kind}:${lower(g.name)}`);
			const adopted = !!own && !!input.adopted?.has(`${g.kind}:${lower(g.name)}`);
			if (adopted) {
				notes.push(
					'Übernommen: Dieses Team gab es schon. Besitzer, Mitglieder und Kanäle fasst fileshift hier nicht an; wer Mitglied ist, sieht die Daten ab der ersten Kopie.'
				);
			}
			if (own) {
				// Von fileshift angelegt oder übernommen: kein Abgleich mit gleichnamigen Gruppen nötig
				action = own === 'ready' ? 'ready' : 'provisioning';
			} else if (existing && existing.length > 1) {
				action = 'blocked';
				problems.push(
					`In Microsoft 365 gibt es ${existing.length} Gruppen mit diesem Namen. Bitte von Hand klären.`
				);
			} else if (existing && existing.length === 1) {
				const hit = existing[0];
				if (g.kind === 'team' && hit.isTeam) {
					if (action !== 'blocked') action = 'exists';
					notes.push(
						'Ein Team mit diesem Namen gibt es schon. Prüfe, ob es das richtige ist; es würde nicht neu angelegt.'
					);
				} else if (g.kind === 'archive' && !hit.isTeam) {
					if (action !== 'blocked') action = 'exists';
					notes.push(
						'Eine Gruppe mit diesem Namen gibt es schon. Prüfe, ob sie die richtige ist; sie würde nicht neu angelegt.'
					);
				} else {
					action = 'blocked';
					problems.push(
						hit.isTeam
							? 'Es gibt schon ein Team mit diesem Namen, geplant ist aber ein Archiv ohne Team.'
							: 'Es gibt schon eine Gruppe mit diesem Namen, aber ohne Team. Bitte von Hand klären.'
					);
				}
			} else if (existing === null && action === 'create') {
				action = 'check';
			}
			return {
				name: g.name,
				kind: g.kind,
				areas: ownAreas.map((a) => a.name).sort((a, b) => a.localeCompare(b, 'de')),
				areaIds,
				owners: [...owners],
				later: later.size,
				laterIds: [...later],
				phases: ownAreas.map((a) => a.phase),
				channels,
				existing,
				action,
				problems,
				notes,
				adopted
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/**
 * Was dagegen spricht, ein vorhandenes Team zu übernehmen (Zeilen: alle, die in dieses Team
 * ziehen). In ein vorhandenes Team zieht jeder Ordner in einen eigenen Unterordner, damit sich
 * nichts mit dem mischt, was dort schon liegt; Kanäle legt fileshift dort nicht an.
 */
export function adoptionProblems(
	rows: { channelType: string | null; targetFolder: string | null }[]
): string[] {
	const problems: string[] = [];
	if (rows.length === 0) problems.push('In dieses Team zieht keine Zeile.');
	if (rows.some((r) => (r.channelType ?? 'standard') !== 'standard'))
		problems.push(
			'Private und geteilte Kanäle gehen nur in Teams, die fileshift selbst anlegt. Wähl für diese Zeilen einen gewöhnlichen Kanal oder ein eigenes Team.'
		);
	const bare = rows.filter((r) => !(r.targetFolder ?? '').trim()).length;
	if (bare > 0)
		problems.push(
			`${bare === 1 ? 'Eine Zeile hat' : `${bare} Zeilen haben`} keinen Zielordner. In ein vorhandenes Team zieht jeder Ordner in einen eigenen Unterordner: Wähl „Ordner in einem Kanal“ und gib einen Zielordner an.`
		);
	return problems;
}

/** Namensmuster aus den Einstellungen. */
export async function loadPattern(): Promise<string> {
	const stored = await getSetting<{ pattern?: unknown } | null>('teams.naming', null);
	const pattern = typeof stored?.pattern === 'string' ? stored.pattern : DEFAULT_PATTERN;
	return validatePattern(pattern) === null ? pattern.trim() : DEFAULT_PATTERN;
}

export async function savePattern(pattern: string, accountId: string) {
	const before = await loadPattern();
	await setSetting('teams.naming', { pattern: pattern.trim() }, accountId);
	return { before, after: pattern.trim() };
}

interface GraphGroup {
	id: string;
	displayName?: string | null;
	resourceProvisioningOptions?: string[] | null;
}

/** Sucht in Microsoft 365 Gruppen mit genau diesen Namen (nur lesend). */
export async function findGroupsByName(
	names: string[],
	get: GraphGet = graphGet
): Promise<ExistingGroup[]> {
	const out: ExistingGroup[] = [];
	for (const name of [...new Set(names.map((n) => n.trim()))].slice(0, 200)) {
		const filter = `displayName eq '${name.replaceAll("'", "''")}'`;
		const page = await get(
			`/groups?$filter=${encodeURIComponent(filter)}&$select=id,displayName,resourceProvisioningOptions&$top=10`
		);
		for (const g of (page.value ?? []) as GraphGroup[]) {
			out.push({
				id: g.id,
				displayName: g.displayName ?? name,
				isTeam: (g.resourceProvisioningOptions ?? []).includes('Team')
			});
		}
	}
	return out;
}

/**
 * Berechnet den Plan, auf Wunsch nur für einen Bereich. Mit check wird in Microsoft 365
 * nachgesehen, was schon existiert; schlägt das fehl, bleibt der Plan ungeprüft.
 */
export async function computePlan(opts: { areaId: string | null; check: boolean; get?: GraphGet }) {
	const db = getDb();
	const [areaRows, ownerRows, mappingRows, pattern, ownRows] = await Promise.all([
		db
			.select({
				id: areas.id,
				name: areas.name,
				releaseStatus: areas.releaseStatus,
				phase: areas.phase
			})
			.from(areas),
		db
			.select({ areaId: areaRoles.areaId, accountId: areaRoles.accountId })
			.from(areaRoles)
			.where(eq(areaRoles.role, 'owner')),
		db
			.select({
				areaId: mappings.areaId,
				targetKind: mappings.targetKind,
				teamName: mappings.teamName,
				channelName: mappings.channelName,
				channelType: mappings.channelType
			})
			.from(mappings)
			.where(sql`${mappings.targetKind} <> 'nas'`),
		loadPattern(),
		db
			.select({
				nameKey: provisionedTeams.nameKey,
				kind: provisionedTeams.kind,
				status: provisionedTeams.status,
				adopted: provisionedTeams.adopted
			})
			.from(provisionedTeams)
	]);
	const provisioned = new Map(ownRows.map((r) => [`${r.kind}:${r.nameKey}`, r.status]));
	const adopted = new Set(ownRows.filter((r) => r.adopted).map((r) => `${r.kind}:${r.nameKey}`));
	const planAreas: PlanArea[] = areaRows
		.filter((a) => opts.areaId === null || a.id === opts.areaId)
		.map((a) => ({
			id: a.id,
			name: a.name,
			released: a.releaseStatus === 'released',
			phase: a.phase,
			owners: ownerRows.filter((o) => o.areaId === a.id).map((o) => o.accountId)
		}));
	const areaIds = planAreas.map((a) => a.id);
	const decisions = areaIds.length
		? await db
				.select({
					areaId: accessDecisions.areaId,
					space: accessDecisions.space,
					accountId: accessDecisions.accountId,
					role: accessDecisions.role
				})
				.from(accessDecisions)
				.where(
					and(inArray(accessDecisions.areaId, areaIds), eq(accessDecisions.decision, 'accept'))
				)
		: [];

	let existing: ExistingGroup[] | null = null;
	let checkError: string | null = null;
	if (opts.check) {
		const names = buildPlan({
			mappings: mappingRows,
			areas: planAreas,
			decisions,
			pattern,
			existing: null,
			provisioned,
			adopted
		}).map((t) => t.name);
		try {
			existing = await findGroupsByName(names, opts.get);
		} catch (err) {
			checkError = err instanceof Error ? err.message : String(err);
		}
	}
	const teams = buildPlan({
		mappings: mappingRows,
		areas: planAreas,
		decisions,
		pattern,
		existing,
		provisioned,
		adopted
	});
	return { pattern, checked: existing !== null, checkError, teams };
}

/** Plan für die Anzeige: mit Namen der Besitzer und dem Stand angelegter Teams. */
export async function loadPlan(opts: { areaId: string | null; check: boolean; get?: GraphGet }) {
	const db = getDb();
	const plan = await computePlan(opts);
	const ownerIds = [...new Set(plan.teams.flatMap((t) => t.owners))];
	const [names, ownTeams, ownChannels] = await Promise.all([
		ownerIds.length
			? db
					.select({ id: accounts.id, displayName: accounts.displayName })
					.from(accounts)
					.where(inArray(accounts.id, ownerIds))
			: [],
		db.select().from(provisionedTeams),
		db.select().from(provisionedChannels).orderBy(provisionedChannels.name)
	]);
	// Für vorhandene Teams: Was spricht gegen das Übernehmen?
	const existingNames = plan.teams
		.filter((t) => t.kind === 'team' && t.action === 'exists')
		.map((t) => lower(t.name));
	const adoptRows = existingNames.length
		? await db
				.select({
					teamName: mappings.teamName,
					channelType: mappings.channelType,
					targetFolder: mappings.targetFolder
				})
				.from(mappings)
				.where(
					and(
						eq(mappings.targetKind, 'team'),
						inArray(sql`lower(trim(${mappings.teamName}))`, existingNames)
					)
				)
		: [];
	const nameOf = new Map(names.map((n) => [n.id, n.displayName]));
	return {
		pattern: plan.pattern,
		checked: plan.checked,
		checkError: plan.checkError,
		teams: plan.teams.map((t) => {
			const own = ownTeams.find((o) => o.kind === t.kind && o.nameKey === lower(t.name));
			const targets = memberTargets(t);
			const added = new Set(own?.membersAdded ?? []);
			const atCutover = t.phases.length > 0 && t.phases.every((p) => ACTIVATION_PHASES.includes(p));
			return {
				...t,
				laterIds: undefined,
				phases: undefined,
				/** Vorhandenes Team: lässt es sich übernehmen, und was spricht dagegen? */
				adoption:
					t.kind === 'team' && t.action === 'exists'
						? {
								problems: adoptionProblems(
									adoptRows.filter((r) => lower(r.teamName ?? '') === lower(t.name))
								)
							}
						: null,
				/** Freischalten der Mitglieder am Stichtag */
				activation: {
					total: targets.length,
					done: targets.filter((x) => added.has(memberKey(x))).length,
					allowed: own?.status === 'ready' && atCutover,
					atCutover
				},
				owners: t.owners
					.map((id) => nameOf.get(id) ?? 'unbekannt')
					.sort((a, b) => a.localeCompare(b, 'de')),
				channels: t.channels.map((c) => ({
					name: c.name,
					type: c.type,
					owners: c.owners,
					later: c.later
				})),
				existing: t.existing?.length ?? null,
				/** Stand in Microsoft 365, wenn fileshift das Team angelegt hat */
				provisioned: own
					? {
							status: own.status,
							error: own.error,
							channels: ownChannels
								.filter((c) => c.teamId === own.id)
								.map((c) => ({
									id: c.id,
									name: c.name,
									type: c.type,
									isPrimary: c.isPrimary,
									pending: c.channelId === null,
									folderUrl: c.folderUrl
								}))
						}
					: null
			};
		})
	};
}
