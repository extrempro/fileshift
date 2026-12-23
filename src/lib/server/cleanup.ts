/**
 * Nacharbeit am Ziel (docs/spec.md, Abschnitt 11): Was Migration Manager mitkopiert hat,
 * obwohl es nicht an dieses Ziel gehört, wird dort wieder entfernt – nach Bestätigung
 * durch die IT, nur in Sites, die fileshift selbst angelegt hat, und nie dort, wo auch
 * das Ziel einer anderen Zeile liegt. Entferntes landet im Papierkorb der Site.
 *
 * Berechtigung: Schreibzugriff auf die Site, entweder `Sites.Selected` mit Schreibrecht
 * auf die betroffenen Sites oder `Files.ReadWrite.All`.
 */
import { eq, isNotNull } from 'drizzle-orm';
import { isUnder, splitFolderUrl } from '../migration-csv.ts';
import { getDb } from './db/index.ts';
import { provisionedChannels, provisionedTeams } from './db/schema.ts';
import { areaExport, type Leftover } from './export-plan.ts';
import { GraphError, graphClient, type GraphClient } from './graph.ts';

/** Erst ab dem Tag des Umzugs: Vorher kopieren weitere Läufe Entferntes wieder mit. */
export const CLEANUP_PHASES = ['cutover', 'done'];
/** So viele Einträge bearbeitet ein Durchgang; der nächste macht weiter. */
export const CLEANUP_BATCH = 200;

export type CleanupState =
	| 'found' // liegt am Ziel und kann entfernt werden
	| 'deleted'
	| 'missing' // liegt (noch) nicht am Ziel
	| 'conflict' // überschneidet sich mit dem Ziel einer anderen Zeile
	| 'foreign' // Site wurde nicht von fileshift angelegt
	| 'error'
	| 'later'; // in diesem Durchgang nicht mehr drangekommen

export interface CleanupItem {
	path: string;
	kind: Leftover['kind'];
	reason: string;
	site: string;
	targetPath: string;
	state: CleanupState;
	detail: string;
}

export interface CleanupResult {
	ok: boolean;
	error: string | null;
	items: CleanupItem[];
	counts: Record<CleanupState, number>;
}

const encodePath = (path: string) =>
	path.split('/').filter(Boolean).map(encodeURIComponent).join('/');

function explain(err: unknown): string {
	if (err instanceof GraphError && err.status === 403) {
		return 'Microsoft 365 hat den Zugriff abgelehnt. Die App braucht Schreibzugriff auf diese Site (Sites.Selected mit Schreibrecht für die Site oder Files.ReadWrite.All).';
	}
	return err instanceof Error ? err.message : String(err);
}

/**
 * Sieht nach, was von der Nacharbeit am Ziel liegt, und entfernt es auf Wunsch.
 * mode „check“ ändert nichts.
 */
export async function cleanupArea(
	areaId: string,
	mode: 'check' | 'delete',
	client: GraphClient = graphClient
): Promise<CleanupResult | null> {
	const plan = await areaExport(areaId);
	if (!plan) return null;
	const counts: Record<CleanupState, number> = {
		found: 0,
		deleted: 0,
		missing: 0,
		conflict: 0,
		foreign: 0,
		error: 0,
		later: 0
	};
	const result: CleanupResult = { ok: true, error: null, items: [], counts };
	if (mode === 'delete' && !CLEANUP_PHASES.includes(plan.area.phase)) {
		return {
			...result,
			ok: false,
			error: 'Entfernt wird erst am Tag des Umzugs, nach dem letzten Lauf und der neuen Ablage.'
		};
	}

	// Nur Sites, deren Adresse an einem von fileshift angelegten Kanal oder Archiv hängt
	const known = await getDb()
		.select({ folderUrl: provisionedChannels.folderUrl, adopted: provisionedTeams.adopted })
		.from(provisionedChannels)
		.innerJoin(provisionedTeams, eq(provisionedTeams.id, provisionedChannels.teamId))
		.where(isNotNull(provisionedChannels.folderUrl));
	const siteOf = (k: { folderUrl: string | null }) =>
		splitFolderUrl(k.folderUrl ?? '')?.site.toLowerCase();
	const ownSites = new Set(known.map(siteOf).filter(Boolean));
	// Übernommene Teams: Dort liegt auch Fremdes. Entfernt wird nur innerhalb der Zielordner
	const adoptedSites = new Set(
		known
			.filter((k) => k.adopted)
			.map(siteOf)
			.filter(Boolean)
	);
	const insideTarget = (site: string, targetPath: string) =>
		plan.rows.some(
			(r) =>
				r.site.toLowerCase() === site.toLowerCase() &&
				r.folder !== '' &&
				targetPath.toLowerCase() !== r.folder.toLowerCase() &&
				isUnder(targetPath.toLowerCase(), r.folder.toLowerCase())
		);

	const siteIds = new Map<string, string | null>();
	const siteId = async (site: string): Promise<string | null> => {
		if (siteIds.has(site)) return siteIds.get(site)!;
		const url = new URL(site);
		const res = (await client.get(`/sites/${url.hostname}:${url.pathname}?$select=id`)) as {
			id?: string;
		} | null;
		const id = res?.id ?? null;
		siteIds.set(site, id);
		return id;
	};

	let calls = 0;
	for (const l of plan.leftovers) {
		const item: CleanupItem = {
			path: l.path,
			kind: l.kind,
			reason: l.reason,
			site: l.site,
			targetPath: l.targetPath,
			state: 'missing',
			detail: ''
		};
		result.items.push(item);
		const set = (state: CleanupState, detail = '') => {
			item.state = state;
			item.detail = detail;
			counts[state]++;
		};
		if (!l.site || !l.targetPath) {
			set('error', 'Das Ziel ist noch nicht bekannt.');
			continue;
		}
		if (l.conflict) {
			set(
				'conflict',
				'An dieser Stelle liegt auch das Ziel einer anderen Zeile. Bitte von Hand prüfen.'
			);
			continue;
		}
		if (!ownSites.has(l.site.toLowerCase())) {
			set('foreign', 'Diese Site hat fileshift nicht angelegt.');
			continue;
		}
		if (adoptedSites.has(l.site.toLowerCase()) && !insideTarget(l.site, l.targetPath)) {
			set(
				'foreign',
				'Dieses Team gab es schon. fileshift entfernt dort nur innerhalb der Zielordner; bitte von Hand prüfen.'
			);
			continue;
		}
		if (calls >= CLEANUP_BATCH) {
			set('later');
			continue;
		}
		calls++;
		try {
			const id = await siteId(l.site);
			if (!id) {
				set('error', 'Die Site ließ sich nicht finden.');
				continue;
			}
			let found: { id?: string; name?: string; folder?: { childCount?: number } } | null;
			try {
				found = (await client.get(
					`/sites/${id}/drive/root:/${encodePath(l.targetPath)}?$select=id,name,folder`
				)) as typeof found;
			} catch (err) {
				if (err instanceof GraphError && err.status === 404) {
					set('missing');
					continue;
				}
				throw err;
			}
			// Ein Ordner wird nur als Ordner entfernt, eine Datei nur als Datei
			if (!found?.id || (l.kind === 'folder') !== !!found.folder) {
				set('error', 'Am Ziel liegt dort etwas anderes als erwartet. Bitte von Hand prüfen.');
				continue;
			}
			const size =
				l.kind === 'folder' ? `${found.folder?.childCount ?? 0} Einträge direkt darin` : '';
			if (mode === 'check') {
				set('found', size);
				continue;
			}
			await client.delete(`/sites/${id}/drive/items/${encodeURIComponent(found.id)}`);
			set('deleted', size);
		} catch (err) {
			const message = explain(err);
			set('error', message);
			// Fehlt die Berechtigung, scheitert auch alles Weitere in dieser Site
			if (err instanceof GraphError && err.status === 403) {
				result.ok = false;
				result.error = message;
				break;
			}
		}
	}
	return result;
}
