/**
 * Teams-Anlage (docs/spec.md, Abschnitt 10). Legt ein einzelnes Team mit seinen
 * Kanälen an, zunächst nur mit Besitzern. Jeder Aufruf macht so weit weiter, wie
 * es gerade geht, und merkt sich den Stand; ein erneuter Aufruf setzt fort und
 * legt nichts doppelt an.
 *
 * Nötige Anwendungsberechtigungen: Team.Create, TeamMember.ReadWrite.All,
 * Channel.Create, Channel.ReadBasic.All. Optional Files.Read.All, um die Adressen
 * der Dateiordner zu lesen; ohne sie werden die Adressen von Hand eingetragen.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { DEFAULT_CHANNEL } from '../mapping.ts';
import { getDb } from './db/index.ts';
import { accounts, mappings, provisionedChannels, provisionedTeams } from './db/schema.ts';
import { GraphError, graphClient, type GraphClient, type GraphGet } from './graph.ts';
import { computePlan, type PlanChannel } from './provision-plan.ts';

const GRAPH_URL = 'https://graph.microsoft.com/v1.0';
const lower = (s: string) => s.trim().toLowerCase();
const quote = (s: string) => s.replaceAll("'", "''");

export interface AdvanceResult {
	ok: boolean;
	/** Was in diesem Lauf geschehen ist, in einfachen Sätzen */
	steps: string[];
	status: string | null;
	error: string | null;
}

/** Welche Berechtigung zu einem Schritt gehört, für verständliche Fehlermeldungen. */
function explain(err: unknown, permission: string): string {
	if (err instanceof GraphError && err.status === 403) {
		return `Microsoft 365 hat den Zugriff abgelehnt. Vermutlich fehlt der App die Berechtigung ${permission} (mit Admin-Zustimmung).`;
	}
	return err instanceof Error ? err.message : String(err);
}

const member = (entraId: string) => ({
	'@odata.type': '#microsoft.graph.aadUserConversationMember',
	roles: ['owner'],
	'user@odata.bind': `${GRAPH_URL}/users('${entraId}')`
});

/** ID des Teams aus der Antwort auf „Team anlegen“: Content-Location: /teams('<id>') */
export function teamIdFrom(header: string | null): string | null {
	const m = /\/teams\('([0-9a-fA-F-]{36})'\)/.exec(header ?? '');
	return m ? m[1].toLowerCase() : null;
}

/** Schreibt die Adressen der Dateiordner in die Mapping-Zeilen des Teams. */
async function syncMappings(teamRowId: string, nameKey: string, ready: boolean) {
	const db = getDb();
	const channels = await db
		.select()
		.from(provisionedChannels)
		.where(eq(provisionedChannels.teamId, teamRowId));
	const rows = await db
		.select()
		.from(mappings)
		.where(
			and(eq(mappings.targetKind, 'team'), sql`lower(trim(${mappings.teamName})) = ${nameKey}`)
		);
	for (const m of rows) {
		const name = lower(m.channelName ?? '');
		const isDefault =
			(m.channelType ?? 'standard') === 'standard' &&
			(name === '' || name === lower(DEFAULT_CHANNEL));
		const channel = channels.find((c) => (isDefault ? c.isPrimary : c.nameKey === name));
		const url = channel?.folderUrl ?? null;
		const status =
			ready && channel?.channelId && m.status === 'released' ? 'provisioned' : m.status;
		if (url !== m.targetSiteUrl || status !== m.status) {
			await db.update(mappings).set({ targetSiteUrl: url, status }).where(eq(mappings.id, m.id));
		}
	}
}

/**
 * Legt das Team mit diesem Namen an bzw. setzt die Anlage fort.
 * Angelegt wird nur, was der Plan als „würde angelegt“ zeigt.
 */
export async function advanceTeam(
	name: string,
	actor: string,
	client: GraphClient = graphClient
): Promise<AdvanceResult> {
	const db = getDb();
	const steps: string[] = [];
	const nameKey = lower(name);
	const fail = (error: string, status: string | null = null): AdvanceResult => ({
		ok: false,
		steps,
		status,
		error
	});

	// Frischer Plan mit Abgleich gegen Microsoft 365
	const plan = await computePlan({
		waveId: null,
		check: true,
		get: (url) => client.get(url) as ReturnType<GraphGet>
	});
	const team = plan.teams.find((t) => t.kind === 'team' && lower(t.name) === nameKey);
	if (!team) return fail('Dieses Team steht nicht im Plan.');
	let [row] = await db
		.select()
		.from(provisionedTeams)
		.where(eq(provisionedTeams.nameKey, nameKey))
		.limit(1);

	// Entra-IDs der Besitzer
	const ownerAccountIds = [
		...new Set([...team.owners, ...team.channels.flatMap((c) => c.ownerIds)])
	];
	const accountRows = ownerAccountIds.length
		? await db
				.select({ id: accounts.id, entraId: accounts.entraId, enabled: accounts.enabled })
				.from(accounts)
				.where(inArray(accounts.id, ownerAccountIds))
		: [];
	const entraOf = new Map(accountRows.filter((a) => a.enabled).map((a) => [a.id, a.entraId]));
	const teamOwners = team.owners.filter((id) => entraOf.has(id));

	const saveError = async (message: string) => {
		if (row) {
			await db
				.update(provisionedTeams)
				.set({ error: message, updatedAt: new Date() })
				.where(eq(provisionedTeams.id, row.id));
		}
		return fail(message, row?.status ?? null);
	};

	// 1. Team anlegen
	if (!row) {
		if (!plan.checked) {
			return fail(
				`Der Bestand in Microsoft 365 ließ sich nicht prüfen (${plan.checkError ?? 'unbekannter Fehler'}). Ohne Prüfung wird nichts angelegt.`
			);
		}
		if (team.action !== 'create') {
			return fail(
				team.problems[0] ??
					'Dieses Team kann gerade nicht angelegt werden. Sieh in der Vorschau nach, was im Weg steht.'
			);
		}
		if (teamOwners.length === 0) return fail('Es gibt keinen Besitzer mit aktivem Konto.');
		let groupId: string | null;
		try {
			const res = await client.post('/teams', {
				'template@odata.bind': `${GRAPH_URL}/teamsTemplates('standard')`,
				displayName: team.name,
				description: 'Angelegt von fileshift für den Umzug vom Laufwerk.',
				visibility: 'Private',
				// Mit Anwendungsberechtigung genau eine Person beim Anlegen; weitere folgen danach
				members: [member(entraOf.get(teamOwners[0])!)]
			});
			groupId = teamIdFrom(res.contentLocation) ?? teamIdFrom(res.location);
		} catch (err) {
			return fail(explain(err, 'Team.Create'));
		}
		if (!groupId) {
			return fail(
				'Microsoft 365 hat das Anlegen angenommen, aber keine Kennung geliefert. Prüfe in Teams, ob das Team entstanden ist, bevor du es erneut versuchst.'
			);
		}
		[row] = await db
			.insert(provisionedTeams)
			.values({ name: team.name, nameKey, groupId, ownersAdded: [teamOwners[0]], createdBy: actor })
			.returning();
		steps.push('Das Team ist in Auftrag gegeben. Microsoft 365 richtet es ein.');
	}

	try {
		// 2. Warten, bis das Team eingerichtet ist
		if (row.status === 'creating') {
			let isTeam = false;
			try {
				const g = (await client.get(
					`/groups/${row.groupId}?$select=id,resourceProvisioningOptions`
				)) as { resourceProvisioningOptions?: string[] } | null;
				isTeam = (g?.resourceProvisioningOptions ?? []).includes('Team');
			} catch (err) {
				// 404: die Gruppe ist noch nicht überall bekannt
				if (!(err instanceof GraphError && err.status === 404)) throw err;
			}
			if (!isTeam) {
				steps.push(
					'Microsoft 365 richtet das Team noch ein. Versuch es in ein paar Minuten mit „Fortsetzen“ erneut.'
				);
				await db
					.update(provisionedTeams)
					.set({ error: null, updatedAt: new Date() })
					.where(eq(provisionedTeams.id, row.id));
				return { ok: true, steps, status: 'creating', error: null };
			}
			await db
				.update(provisionedTeams)
				.set({ status: 'created', updatedAt: new Date() })
				.where(eq(provisionedTeams.id, row.id));
			row = { ...row, status: 'created' };
			steps.push('Das Team ist eingerichtet.');
		}

		// 3. Weitere Besitzer
		const added = new Set(row.ownersAdded);
		for (const id of teamOwners) {
			if (added.has(id)) continue;
			try {
				await client.post(`/teams/${row.groupId}/members`, member(entraOf.get(id)!));
			} catch (err) {
				// 409: ist schon Mitglied
				if (!(err instanceof GraphError && err.status === 409)) {
					return await saveError(explain(err, 'TeamMember.ReadWrite.All'));
				}
			}
			added.add(id);
			await db
				.update(provisionedTeams)
				.set({ ownersAdded: [...added] })
				.where(eq(provisionedTeams.id, row.id));
			steps.push('Ein weiterer Besitzer ist eingetragen.');
		}

		// 4. Kanäle
		let channels = await db
			.select()
			.from(provisionedChannels)
			.where(eq(provisionedChannels.teamId, row.id));
		if (!channels.some((c) => c.isPrimary)) {
			let primary: { id?: string; displayName?: string };
			try {
				primary = (await client.get(
					`/teams/${row.groupId}/primaryChannel?$select=id,displayName`
				)) as typeof primary;
			} catch (err) {
				return await saveError(explain(err, 'Channel.ReadBasic.All'));
			}
			if (!primary?.id) return await saveError('Der erste Kanal des Teams ließ sich nicht lesen.');
			const displayName = primary.displayName ?? DEFAULT_CHANNEL;
			await db.insert(provisionedChannels).values({
				teamId: row.id,
				name: displayName,
				nameKey: lower(displayName),
				type: 'standard',
				isPrimary: true,
				channelId: primary.id
			});
		}
		const findChannelId = async (displayName: string) => {
			const res = (await client.get(
				`/teams/${row.groupId}/channels?$filter=${encodeURIComponent(`displayName eq '${quote(displayName)}'`)}&$select=id,displayName`
			)) as { value?: { id: string }[] } | null;
			return res?.value?.[0]?.id ?? null;
		};
		for (const c of team.channels as PlanChannel[]) {
			channels = await db
				.select()
				.from(provisionedChannels)
				.where(eq(provisionedChannels.teamId, row.id));
			const key = lower(c.name);
			const known = channels.find((x) => x.nameKey === key && !x.isPrimary);
			if (known?.channelId) continue;
			let channelId: string | null = null;
			if (known) {
				// geteilter Kanal, der noch eingerichtet wurde
				channelId = await findChannelId(c.name);
			} else {
				const owners = c.ownerIds
					.filter((id) => entraOf.has(id))
					.map((id) => member(entraOf.get(id)!));
				if (c.type !== 'standard' && owners.length === 0) {
					return await saveError(`Der Kanal „${c.name}“ hat keinen Besitzer mit aktivem Konto.`);
				}
				try {
					const res = await client.post(`/teams/${row.groupId}/channels`, {
						displayName: c.name,
						membershipType: c.type,
						// Geteilte Kanäle nehmen beim Anlegen nur eine Person
						...(c.type === 'standard'
							? {}
							: { members: c.type === 'shared' ? owners.slice(0, 1) : owners })
					});
					channelId = (res.body as { id?: string } | null)?.id ?? null;
				} catch (err) {
					// Name schon vergeben: den vorhandenen Kanal übernehmen (das Team gehört fileshift)
					if (err instanceof GraphError && (err.status === 409 || /exist/i.test(err.message))) {
						channelId = await findChannelId(c.name);
						if (!channelId) return await saveError(explain(err, 'Channel.Create'));
					} else {
						return await saveError(explain(err, 'Channel.Create'));
					}
				}
			}
			if (known) {
				if (channelId) {
					await db
						.update(provisionedChannels)
						.set({ channelId })
						.where(eq(provisionedChannels.id, known.id));
				}
			} else {
				await db
					.insert(provisionedChannels)
					.values({ teamId: row.id, name: c.name, nameKey: key, type: c.type, channelId });
			}
			steps.push(
				channelId
					? `Der Kanal „${c.name}“ ist angelegt.`
					: `Der Kanal „${c.name}“ wird von Microsoft 365 noch eingerichtet.`
			);
		}

		// 5. Adressen der Dateiordner
		channels = await db
			.select()
			.from(provisionedChannels)
			.where(eq(provisionedChannels.teamId, row.id));
		let denied = false;
		for (const c of channels) {
			if (c.folderUrl || !c.channelId || denied) continue;
			try {
				const folder = (await client.get(
					`/teams/${row.groupId}/channels/${encodeURIComponent(c.channelId)}/filesFolder?$select=webUrl`
				)) as { webUrl?: string } | null;
				if (folder?.webUrl && isSharePointUrl(folder.webUrl)) {
					await db
						.update(provisionedChannels)
						.set({ folderUrl: folder.webUrl })
						.where(eq(provisionedChannels.id, c.id));
					steps.push(`Die Adresse des Ordners von „${c.name}“ ist gelesen.`);
				}
			} catch (err) {
				if (err instanceof GraphError && err.status === 403) denied = true;
				// 404 und Ähnliches: Der Ordner ist noch nicht eingerichtet; später erneut
			}
		}
		if (denied) {
			steps.push(
				'Die Adressen der Dateiordner ließen sich nicht lesen (dafür bräuchte die App Files.Read.All). Trag sie unten von Hand ein.'
			);
		}

		// 6. Abschluss
		channels = await db
			.select()
			.from(provisionedChannels)
			.where(eq(provisionedChannels.teamId, row.id));
		const allThere = team.channels.every((c) =>
			channels.some((x) => x.nameKey === lower(c.name) && !x.isPrimary && x.channelId)
		);
		const status = allThere ? 'ready' : 'created';
		await db
			.update(provisionedTeams)
			.set({ status, error: null, updatedAt: new Date() })
			.where(eq(provisionedTeams.id, row.id));
		await syncMappings(row.id, nameKey, allThere);
		if (allThere && row.status !== 'ready') steps.push('Team und Kanäle sind fertig angelegt.');
		if (steps.length === 0) steps.push('Es war nichts mehr zu tun.');
		return { ok: true, steps, status, error: null };
	} catch (err) {
		return await saveError(explain(err, 'GroupMember.Read.All oder Channel.ReadBasic.All'));
	}
}

/** Adresse eines Dateiordners in SharePoint: https://<name>.sharepoint.com/… */
export function isSharePointUrl(value: string): boolean {
	if (value.length > 800) return false;
	try {
		const url = new URL(value);
		return (
			url.protocol === 'https:' &&
			/^[a-z0-9-]+\.sharepoint\.com$/i.test(url.hostname) &&
			url.pathname.length > 1
		);
	} catch {
		return false;
	}
}

/** Trägt die Adresse eines Dateiordners von Hand ein (wenn fileshift sie nicht lesen darf). */
export async function setFolderUrl(channelRowId: string, url: string) {
	const db = getDb();
	const value = url.trim();
	if (value !== '' && !isSharePointUrl(value)) return 'invalid' as const;
	const [channel] = await db
		.update(provisionedChannels)
		.set({ folderUrl: value || null })
		.where(eq(provisionedChannels.id, channelRowId))
		.returning();
	if (!channel) return 'unknown' as const;
	const [team] = await db
		.select()
		.from(provisionedTeams)
		.where(eq(provisionedTeams.id, channel.teamId))
		.limit(1);
	await syncMappings(team.id, team.nameKey, team.status === 'ready');
	return { team: team.name, channel: channel.name };
}
