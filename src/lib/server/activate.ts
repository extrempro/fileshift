/**
 * Mitglieder am Stichtag freischalten (docs/spec.md, Abschnitt 10): Bis dahin haben nur
 * Besitzer Zugriff, damit nicht parallel in Teams und auf dem Laufwerk gearbeitet wird.
 *
 * Nötige Anwendungsberechtigungen: TeamMember.ReadWrite.All (Team),
 * ChannelMember.ReadWrite.All (private und geteilte Kanäle), GroupMember.ReadWrite.All (Archive).
 * Jeder Aufruf macht weiter, wo der letzte aufgehört hat, und trägt niemanden doppelt ein.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { getDb } from './db/index.ts';
import { accounts, provisionedChannels, provisionedTeams } from './db/schema.ts';
import { GraphError, graphClient, type GraphClient } from './graph.ts';
import { cutoverWait } from './move-checklist.ts';
import {
	ACTIVATION_PHASES,
	computePlan,
	memberKey,
	memberTargets,
	type MemberTarget
} from './provision-plan.ts';

const GRAPH_URL = 'https://graph.microsoft.com/v1.0';
const lower = (s: string) => s.trim().toLowerCase();

export interface ActivateResult {
	ok: boolean;
	added: number;
	/** Schon eingetragen oder in einem früheren Lauf erledigt */
	already: number;
	/** Deaktivierte Konten: werden nicht eingetragen */
	skipped: number;
	total: number;
	error: string | null;
	/** Die Reihenfolge am Umzugstag ist noch nicht eingehalten: der Grund (dann ist nichts passiert) */
	waiting?: string;
}

/**
 * Warum die Mitglieder eines Teams oder Archivs noch warten sollten: Die Nacharbeit am Ziel ist in
 * einem der Bereiche nicht erledigt. null, wenn nichts dagegen spricht.
 */
export async function activationWait(areaIds: string[]): Promise<string | null> {
	for (const id of areaIds) {
		const wait = await cutoverWait(id, 'members');
		if (wait) return wait;
	}
	return null;
}

const PERMISSION: Record<string, string> = {
	team: 'TeamMember.ReadWrite.All',
	archive: 'GroupMember.ReadWrite.All',
	channel: 'ChannelMember.ReadWrite.All'
};

const teamMember = (entraId: string) => ({
	'@odata.type': '#microsoft.graph.aadUserConversationMember',
	roles: [],
	'user@odata.bind': `${GRAPH_URL}/users('${entraId}')`
});

/** Ist die Person laut Graph schon eingetragen? */
function alreadyThere(err: unknown): boolean {
	return (
		err instanceof GraphError &&
		(err.status === 409 || (err.status === 400 && /already exist/i.test(err.message)))
	);
}

/** Schaltet die Mitglieder eines Teams oder Archivs frei, das fileshift angelegt hat. */
export async function activateMembers(
	name: string,
	kind: 'team' | 'archive',
	client: GraphClient = graphClient,
	/** Die IT-Verwaltung übergeht die Reihenfolge am Umzugstag bewusst (mit Grund im Verlauf) */
	opts: { skipOrder?: boolean } = {}
): Promise<ActivateResult> {
	const db = getDb();
	const result: ActivateResult = {
		ok: false,
		added: 0,
		already: 0,
		skipped: 0,
		total: 0,
		error: null
	};
	const fail = (error: string): ActivateResult => ({ ...result, error });

	const [row] = await db
		.select()
		.from(provisionedTeams)
		.where(and(eq(provisionedTeams.nameKey, lower(name)), eq(provisionedTeams.kind, kind)))
		.limit(1);
	if (!row) return fail('fileshift hat das noch nicht angelegt.');
	if (row.adopted)
		return fail(
			'Dieses Team gab es schon; fileshift hat es nur übernommen. Wer Mitglied ist, verwaltest du in Teams.'
		);
	if (row.status !== 'ready') return fail('Team und Kanäle sind noch nicht fertig angelegt.');

	const plan = await computePlan({ areaId: null, check: false });
	const team = plan.teams.find((t) => t.kind === kind && lower(t.name) === row.nameKey);
	if (!team) return fail('Das steht nicht mehr im Plan.');

	// Erst am Tag des Umzugs: Der Bereich muss so weit sein
	const atCutover =
		team.phases.length > 0 && team.phases.every((p) => ACTIVATION_PHASES.includes(p));
	if (!atCutover) {
		return fail(
			'Mitglieder werden erst am Tag des Umzugs freigeschaltet. Setz den Stand des Bereichs auf „Tag des Umzugs“.'
		);
	}

	if (!opts.skipOrder) {
		const wait = await activationWait(team.areaIds);
		if (wait) return { ...fail(wait), waiting: wait };
	}

	const targets = memberTargets(team);
	result.total = targets.length;
	const ids = [...new Set(targets.map((t) => t.accountId))];
	const accountRows = ids.length
		? await db
				.select({ id: accounts.id, entraId: accounts.entraId, enabled: accounts.enabled })
				.from(accounts)
				.where(inArray(accounts.id, ids))
		: [];
	const accountOf = new Map(accountRows.map((a) => [a.id, a]));
	const channels = await db
		.select()
		.from(provisionedChannels)
		.where(eq(provisionedChannels.teamId, row.id));

	const added = new Set(row.membersAdded);
	const remember = async (t: MemberTarget) => {
		added.add(memberKey(t));
		await db
			.update(provisionedTeams)
			.set({ membersAdded: [...added], updatedAt: new Date() })
			.where(eq(provisionedTeams.id, row.id));
	};

	for (const t of targets) {
		if (added.has(memberKey(t))) {
			result.already++;
			continue;
		}
		const account = accountOf.get(t.accountId);
		if (!account?.enabled) {
			result.skipped++;
			continue;
		}
		const spaceKind = t.space.startsWith('channel:') ? 'channel' : t.space;
		try {
			if (t.space === 'team') {
				await client.post(`/teams/${row.groupId}/members`, teamMember(account.entraId));
			} else if (t.space === 'archive') {
				await client.post(`/groups/${row.groupId}/members/$ref`, {
					'@odata.id': `${GRAPH_URL}/directoryObjects/${account.entraId}`
				});
			} else {
				const channel = channels.find((c) => `channel:${c.nameKey}` === t.space && !c.isPrimary);
				if (!channel?.channelId) {
					return fail(`Der Kanal „${t.space.slice(8)}“ ist noch nicht angelegt.`);
				}
				await client.post(
					`/teams/${row.groupId}/channels/${encodeURIComponent(channel.channelId)}/members`,
					teamMember(account.entraId)
				);
			}
			result.added++;
		} catch (err) {
			if (alreadyThere(err)) {
				result.already++;
			} else {
				const message =
					err instanceof GraphError && err.status === 403
						? `Microsoft 365 hat den Zugriff abgelehnt. Vermutlich fehlt der App die Berechtigung ${PERMISSION[spaceKind]} (mit Admin-Zustimmung).`
						: err instanceof Error
							? err.message
							: String(err);
				await db
					.update(provisionedTeams)
					.set({ error: message, updatedAt: new Date() })
					.where(eq(provisionedTeams.id, row.id));
				return fail(message);
			}
		}
		await remember(t);
	}
	await db
		.update(provisionedTeams)
		.set({ error: null, updatedAt: new Date() })
		.where(eq(provisionedTeams.id, row.id));
	return { ...result, ok: true };
}
