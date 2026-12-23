/**
 * Teams-Anlage (docs/spec.md, Abschnitt 10). Legt ein einzelnes Team mit seinen
 * Kanälen an, zunächst nur mit Besitzern. Jeder Aufruf macht so weit weiter, wie
 * es gerade geht, und merkt sich den Stand; ein erneuter Aufruf setzt fort und
 * legt nichts doppelt an.
 *
 * Nötige Anwendungsberechtigungen: Team.Create, TeamMember.ReadWrite.All,
 * Channel.Create, Channel.ReadBasic.All; für Archive Group.Create. Optional
 * Files.Read.All, um die Adressen der Dateiordner zu lesen; ohne sie werden die
 * Adressen von Hand eingetragen.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { DEFAULT_CHANNEL, siteSlug } from '../mapping.ts';
import { joinFolders, splitFolderUrl } from '../migration-csv.ts';
import { getDb } from './db/index.ts';
import { accounts, mappings, provisionedChannels, provisionedTeams } from './db/schema.ts';
import { GraphError, graphClient, type GraphClient, type GraphGet } from './graph.ts';
import { lateAreas } from './late-change.ts';
import { adoptionProblems, computePlan, memberKey, type PlanChannel } from './provision-plan.ts';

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

/** Schreibt die Adresse der Bibliothek in die Mapping-Zeilen des Archivs. */
async function syncArchiveMappings(rowId: string, nameKey: string) {
	const db = getDb();
	const [library] = await db
		.select()
		.from(provisionedChannels)
		.where(eq(provisionedChannels.teamId, rowId))
		.limit(1);
	const rows = await db
		.select()
		.from(mappings)
		.where(
			and(eq(mappings.targetKind, 'archive'), sql`lower(trim(${mappings.teamName})) = ${nameKey}`)
		);
	for (const m of rows) {
		const url = library?.folderUrl ?? null;
		const status = m.status === 'released' ? 'provisioned' : m.status;
		if (url !== m.targetSiteUrl || status !== m.status) {
			await db.update(mappings).set({ targetSiteUrl: url, status }).where(eq(mappings.id, m.id));
		}
	}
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
		areaId: null,
		check: true,
		get: (url) => client.get(url) as ReturnType<GraphGet>
	});
	const team = plan.teams.find((t) => t.kind === 'team' && lower(t.name) === nameKey);
	if (!team) return fail('Dieses Team steht nicht im Plan.');
	let [row] = await db
		.select()
		.from(provisionedTeams)
		.where(and(eq(provisionedTeams.nameKey, nameKey), eq(provisionedTeams.kind, 'team')))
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

	// Übernommene Teams: nichts anlegen, niemanden eintragen; nur neue Zeilen und Adressen nachziehen
	if (row?.adopted) return adoptTeam(name, actor, client);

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

		// 3a. Besitzer privater Kanäle müssen im Team sein, bevor der Kanal entsteht
		const inTeam = new Set(teamOwners);
		const membersAdded = new Set(row.membersAdded);
		for (const c of team.channels) {
			if (c.type !== 'private') continue;
			for (const id of c.ownerIds) {
				if (inTeam.has(id) || !entraOf.has(id)) continue;
				inTeam.add(id);
				const key = memberKey({ space: 'team', accountId: id });
				if (membersAdded.has(key)) continue;
				try {
					await client.post(`/teams/${row.groupId}/members`, {
						...member(entraOf.get(id)!),
						roles: []
					});
				} catch (err) {
					if (!(err instanceof GraphError && err.status === 409)) {
						return await saveError(explain(err, 'TeamMember.ReadWrite.All'));
					}
				}
				membersAdded.add(key);
				await db
					.update(provisionedTeams)
					.set({ membersAdded: [...membersAdded] })
					.where(eq(provisionedTeams.id, row.id));
				steps.push(
					`Eine Person ist vorab Mitglied des Teams, weil sie den privaten Kanal „${c.name}“ besitzt.`
				);
			}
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

/** Name der Bibliothek eines Archivs in der Anzeige */
const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/**
 * Übernimmt ein vorhandenes Team, das fileshift nicht angelegt hat: merkt sich Team, Kanäle und
 * die Adressen der Dateiordner und setzt die Zeilen auf „bereitgestellt“. Angelegt oder geändert
 * wird in Microsoft 365 nichts (nur lesende Aufrufe). Voraussetzungen: genau ein Team mit dem
 * Namen, nur gewöhnliche Kanäle, die es dort schon gibt, jede Zeile mit Zielordner, und der
 * Zielordner darf am Ziel noch nicht existieren (soweit sich das lesen lässt).
 */
export async function adoptTeam(
	name: string,
	actor: string,
	client: GraphClient = graphClient
): Promise<AdvanceResult> {
	const db = getDb();
	const steps: string[] = [];
	const nameKey = lower(name);
	const fail = (error: string): AdvanceResult => ({ ok: false, steps, status: null, error });

	const plan = await computePlan({
		areaId: null,
		check: true,
		get: (url) => client.get(url) as ReturnType<GraphGet>
	});
	const team = plan.teams.find((t) => t.kind === 'team' && lower(t.name) === nameKey);
	if (!team) return fail('Dieses Team steht nicht im Plan.');
	if (!plan.checked) {
		return fail(
			`Der Bestand in Microsoft 365 ließ sich nicht prüfen (${plan.checkError ?? 'unbekannter Fehler'}). Ohne Prüfung wird nichts übernommen.`
		);
	}
	// Schon übernommen: Der Aufruf zieht nur neue Zeilen, Kanäle und fehlende Adressen nach
	const [known] = await db
		.select()
		.from(provisionedTeams)
		.where(and(eq(provisionedTeams.nameKey, nameKey), eq(provisionedTeams.kind, 'team')))
		.limit(1);
	if (known && !known.adopted) return fail('Dieses Team hat fileshift selbst angelegt.');
	if (!known && (team.action !== 'exists' || team.existing?.length !== 1)) {
		return fail(
			team.problems[0] ??
				'Übernehmen geht nur, wenn es in Microsoft 365 genau ein Team mit diesem Namen gibt.'
		);
	}
	const before = known
		? await db.select().from(provisionedChannels).where(eq(provisionedChannels.teamId, known.id))
		: [];
	const rows = await db
		.select()
		.from(mappings)
		.where(
			and(eq(mappings.targetKind, 'team'), sql`lower(trim(${mappings.teamName})) = ${nameKey}`)
		);
	const problems = adoptionProblems(rows);
	if (problems.length > 0) return fail(problems[0]);
	const groupId = known?.groupId ?? team.existing![0].id;

	try {
		// Kanäle: der erste des Teams und jeder geplante, den es dort schon gibt
		const channels: {
			/** Zeile in fileshift; null = neu */
			rowId: string | null;
			name: string;
			isPrimary: boolean;
			channelId: string;
			folderUrl: string | null;
		}[] = before
			.filter((c) => c.channelId)
			.map((c) => ({
				rowId: c.id,
				name: c.name,
				isPrimary: c.isPrimary,
				channelId: c.channelId!,
				folderUrl: c.folderUrl
			}));
		if (!channels.some((c) => c.isPrimary)) {
			const primary = (await client.get(
				`/teams/${groupId}/primaryChannel?$select=id,displayName`
			)) as { id?: string; displayName?: string } | null;
			if (!primary?.id) return fail('Der erste Kanal des Teams ließ sich nicht lesen.');
			channels.push({
				rowId: null,
				name: primary.displayName ?? DEFAULT_CHANNEL,
				isPrimary: true,
				channelId: primary.id,
				folderUrl: null
			});
		}
		for (const c of team.channels) {
			if (channels.some((x) => !x.isPrimary && lower(x.name) === lower(c.name))) continue;
			const res = (await client.get(
				`/teams/${groupId}/channels?$filter=${encodeURIComponent(`displayName eq '${quote(c.name)}'`)}&$select=id,displayName,membershipType`
			)) as { value?: { id: string; membershipType?: string }[] } | null;
			const hit = res?.value?.[0];
			if (!hit?.id) {
				return fail(
					`Den Kanal „${c.name}“ gibt es in diesem Team nicht. In einem übernommenen Team legt fileshift keine Kanäle an: Leg ihn in Teams an oder wähl einen vorhandenen.`
				);
			}
			if (hit.membershipType && hit.membershipType !== 'standard') {
				return fail(
					`Der Kanal „${c.name}“ ist in diesem Team privat oder geteilt. Übernommen werden nur gewöhnliche Kanäle.`
				);
			}
			channels.push({
				rowId: null,
				name: c.name,
				isPrimary: false,
				channelId: hit.id,
				folderUrl: null
			});
		}

		// Adressen der Dateiordner (braucht Files.Read.All; sonst von Hand)
		let denied = false;
		for (const c of channels) {
			if (denied) break;
			if (c.folderUrl) continue;
			try {
				const folder = (await client.get(
					`/teams/${groupId}/channels/${encodeURIComponent(c.channelId)}/filesFolder?$select=webUrl`
				)) as { webUrl?: string } | null;
				if (folder?.webUrl && isSharePointUrl(folder.webUrl)) c.folderUrl = folder.webUrl;
			} catch (err) {
				if (err instanceof GraphError && err.status === 403) denied = true;
				else if (!(err instanceof GraphError && err.status === 404)) throw err;
			}
		}

		// Gibt es einen Zielordner am Ziel schon? Dann mischte sich die Kopie mit Vorhandenem
		const taken: string[] = [];
		let unchecked = denied;
		const siteIds = new Map<string, string | null>();
		// Nur für Zeilen, die noch nicht bereitgestellt sind: Was schon kopiert wird, liegt dort zu Recht
		for (const m of rows.filter((r) => r.status === 'released')) {
			if (unchecked) break;
			const cName = lower(m.channelName ?? '');
			const isDefault = cName === '' || cName === lower(DEFAULT_CHANNEL);
			const channel = channels.find((c) => (isDefault ? c.isPrimary : lower(c.name) === cName));
			const address = channel?.folderUrl ? splitFolderUrl(channel.folderUrl) : null;
			if (!address) {
				unchecked = true;
				break;
			}
			try {
				if (!siteIds.has(address.site)) {
					const url = new URL(address.site);
					const site = (await client.get(`/sites/${url.hostname}:${url.pathname}?$select=id`)) as {
						id?: string;
					} | null;
					siteIds.set(address.site, site?.id ?? null);
				}
				const siteId = siteIds.get(address.site);
				if (!siteId) {
					unchecked = true;
					break;
				}
				const path = joinFolders(address.folder, m.targetFolder ?? '');
				await client.get(`/sites/${siteId}/drive/root:/${encodePath(path)}?$select=id`);
				taken.push(`${channel!.name}/${m.targetFolder}`);
			} catch (err) {
				if (err instanceof GraphError && err.status === 404) continue;
				unchecked = true;
			}
		}
		if (taken.length > 0) {
			return fail(
				`Am Ziel gibt es schon: ${taken.join(', ')}. Wähl für diese Zeilen einen anderen Zielordner, damit sich die Kopie nicht mit Vorhandenem mischt.`
			);
		}

		const row = await db.transaction(async (tx) => {
			const made =
				known ??
				(
					await tx
						.insert(provisionedTeams)
						.values({
							name: team.name,
							nameKey,
							groupId,
							status: 'ready',
							adopted: true,
							createdBy: actor
						})
						.returning()
				)[0];
			for (const c of channels) {
				if (c.rowId) {
					await tx
						.update(provisionedChannels)
						.set({ folderUrl: c.folderUrl })
						.where(eq(provisionedChannels.id, c.rowId));
				} else {
					await tx.insert(provisionedChannels).values({
						teamId: made.id,
						name: c.name,
						nameKey: lower(c.name),
						type: 'standard',
						isPrimary: c.isPrimary,
						channelId: c.channelId,
						folderUrl: c.folderUrl
					});
				}
			}
			return made;
		});
		await syncMappings(row.id, nameKey, true);
		steps.push(
			known
				? 'Zeilen, Kanäle und Adressen sind abgeglichen. In Microsoft 365 wurde nichts geändert.'
				: 'Das Team ist übernommen. In Microsoft 365 wurde nichts geändert.'
		);
		if (denied) {
			steps.push(
				'Die Adressen der Dateiordner ließen sich nicht lesen (dafür bräuchte die App Files.Read.All). Trag sie unten von Hand ein.'
			);
		}
		if (unchecked) {
			steps.push(
				'Ob es die Zielordner am Ziel schon gibt, ließ sich nicht prüfen. Sieh bitte in Teams nach, bevor du kopierst.'
			);
		} else if (rows.some((r) => r.status === 'released')) {
			steps.push('Die Zielordner gibt es am Ziel noch nicht.');
		}
		return { ok: true, steps, status: 'ready', error: null };
	} catch (err) {
		return fail(explain(err, 'Channel.ReadBasic.All'));
	}
}

/**
 * Nimmt die Übernahme zurück, solange noch nichts kopiert wird: Alle beteiligten Bereiche stehen
 * auf „Vorbereitung“. Die Zeilen gehen auf „freigegeben“ zurück und verlieren ihre Zieladresse.
 * In Microsoft 365 ändert sich nichts.
 */
export async function releaseAdoption(
	name: string
): Promise<{ ok: true } | { ok: false; error: string }> {
	const db = getDb();
	const nameKey = lower(name);
	const [row] = await db
		.select()
		.from(provisionedTeams)
		.where(and(eq(provisionedTeams.nameKey, nameKey), eq(provisionedTeams.kind, 'team')))
		.limit(1);
	if (!row?.adopted) return { ok: false, error: 'Dieses Team ist nicht übernommen.' };
	const rows = await db
		.select({ id: mappings.id, areaId: mappings.areaId })
		.from(mappings)
		.where(
			and(eq(mappings.targetKind, 'team'), sql`lower(trim(${mappings.teamName})) = ${nameKey}`)
		);
	const late = await lateAreas(rows.map((r) => r.areaId));
	if (late.length > 0) {
		return {
			ok: false,
			error: `Der Umzug von ${late.map((a) => `„${a.name}“`).join(', ')} hat schon begonnen. Die Übernahme lässt sich nicht mehr zurücknehmen.`
		};
	}
	await db.transaction(async (tx) => {
		if (rows.length > 0) {
			await tx
				.update(mappings)
				.set({ targetSiteUrl: null })
				.where(
					inArray(
						mappings.id,
						rows.map((r) => r.id)
					)
				);
			await tx
				.update(mappings)
				.set({ status: 'released' })
				.where(
					and(
						inArray(
							mappings.id,
							rows.map((r) => r.id)
						),
						eq(mappings.status, 'provisioned')
					)
				);
		}
		await tx.delete(provisionedTeams).where(eq(provisionedTeams.id, row.id));
	});
	return { ok: true };
}

export const ARCHIVE_LIBRARY = 'Dokumente';

/** Kurzname für die E-Mail-Adresse der Gruppe: nur ASCII, ohne Leer- und Sonderzeichen. */
export function mailNickname(name: string): string {
	return siteSlug(name).replace(/_/g, '-').slice(0, 60) || 'archiv';
}

/**
 * Legt ein Archiv an bzw. setzt die Anlage fort: eine Microsoft-365-Gruppe mit Site,
 * ohne Team, zunächst nur mit Besitzern. Nötig: Group.Create.
 */
export async function advanceArchive(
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
	const plan = await computePlan({
		areaId: null,
		check: true,
		get: (url) => client.get(url) as ReturnType<GraphGet>
	});
	const archive = plan.teams.find((t) => t.kind === 'archive' && lower(t.name) === nameKey);
	if (!archive) return fail('Dieses Archiv steht nicht im Plan.');
	let [row] = await db
		.select()
		.from(provisionedTeams)
		.where(and(eq(provisionedTeams.nameKey, nameKey), eq(provisionedTeams.kind, 'archive')))
		.limit(1);

	if (!row) {
		if (!plan.checked) {
			return fail(
				`Der Bestand in Microsoft 365 ließ sich nicht prüfen (${plan.checkError ?? 'unbekannter Fehler'}). Ohne Prüfung wird nichts angelegt.`
			);
		}
		if (archive.action !== 'create') {
			return fail(
				archive.problems[0] ??
					'Dieses Archiv kann gerade nicht angelegt werden. Sieh in der Vorschau nach, was im Weg steht.'
			);
		}
		const accountRows = archive.owners.length
			? await db
					.select({ id: accounts.id, entraId: accounts.entraId, enabled: accounts.enabled })
					.from(accounts)
					.where(inArray(accounts.id, archive.owners))
			: [];
		const owners = accountRows.filter((a) => a.enabled);
		// Ohne Besitzer entstünde eine Gruppe, die niemand mehr ändern kann
		if (owners.length === 0) return fail('Es gibt keinen Besitzer mit aktivem Konto.');
		let groupId: string | null;
		try {
			const res = await client.post('/groups', {
				displayName: archive.name,
				description: 'Archiv, angelegt von fileshift für den Umzug vom Laufwerk.',
				groupTypes: ['Unified'],
				mailEnabled: true,
				mailNickname: mailNickname(archive.name),
				securityEnabled: false,
				visibility: 'Private',
				'owners@odata.bind': owners.slice(0, 20).map((o) => `${GRAPH_URL}/users/${o.entraId}`)
			});
			groupId = (res.body as { id?: string } | null)?.id ?? null;
		} catch (err) {
			if (err instanceof GraphError && err.status === 400 && /mailNickname/i.test(err.message)) {
				return fail(
					`Die Kurzadresse „${mailNickname(archive.name)}“ ist in Microsoft 365 schon vergeben. Gib dem Archiv im Mapping einen anderen Namen.`
				);
			}
			return fail(explain(err, 'Group.Create'));
		}
		if (!groupId) {
			return fail(
				'Microsoft 365 hat das Anlegen angenommen, aber keine Kennung geliefert. Prüfe im Admin Center, ob die Gruppe entstanden ist, bevor du es erneut versuchst.'
			);
		}
		[row] = await db
			.insert(provisionedTeams)
			.values({
				name: archive.name,
				nameKey,
				kind: 'archive',
				groupId,
				status: 'ready',
				ownersAdded: owners.slice(0, 20).map((o) => o.id),
				createdBy: actor
			})
			.returning();
		await db.insert(provisionedChannels).values({
			teamId: row.id,
			name: ARCHIVE_LIBRARY,
			nameKey: lower(ARCHIVE_LIBRARY),
			type: 'library',
			isPrimary: true,
			channelId: 'library'
		});
		steps.push('Das Archiv ist angelegt. Microsoft 365 richtet die Site dazu ein.');
	}

	// Adresse der Bibliothek
	const [library] = await db
		.select()
		.from(provisionedChannels)
		.where(eq(provisionedChannels.teamId, row.id))
		.limit(1);
	if (library && !library.folderUrl) {
		try {
			const root = (await client.get(`/groups/${row.groupId}/drive/root?$select=webUrl`)) as {
				webUrl?: string;
			} | null;
			if (root?.webUrl && isSharePointUrl(root.webUrl)) {
				await db
					.update(provisionedChannels)
					.set({ folderUrl: root.webUrl })
					.where(eq(provisionedChannels.id, library.id));
				steps.push('Die Adresse der Bibliothek ist gelesen.');
			}
		} catch (err) {
			if (err instanceof GraphError && err.status === 403) {
				steps.push(
					'Die Adresse der Bibliothek ließ sich nicht lesen (dafür bräuchte die App Files.Read.All). Trag sie unten von Hand ein.'
				);
			} else if (err instanceof GraphError && err.status === 404) {
				steps.push(
					'Die Site des Archivs wird noch eingerichtet. Versuch es in ein paar Minuten mit „Erneut abgleichen“.'
				);
			} else {
				steps.push(`Die Adresse der Bibliothek ließ sich nicht lesen: ${explain(err, '')}`);
			}
		}
	}
	await db
		.update(provisionedTeams)
		.set({ error: null, updatedAt: new Date() })
		.where(eq(provisionedTeams.id, row.id));
	await syncArchiveMappings(row.id, nameKey);
	if (steps.length === 0) steps.push('Es war nichts mehr zu tun.');
	return { ok: true, steps, status: 'ready', error: null };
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
	if (team.kind === 'archive') await syncArchiveMappings(team.id, team.nameKey);
	else await syncMappings(team.id, team.nameKey, team.status === 'ready');
	return { team: team.name, channel: channel.name };
}
