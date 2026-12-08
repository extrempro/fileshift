import { error, fail, redirect } from '@sveltejs/kit';
import { areaOptions } from '#lib/server/areas.ts';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import {
	addFoldersToArea,
	areaSetup,
	createAreaFromFolders,
	dissolveArea,
	removeFolder,
	searchFolders,
	setFolderRole,
	treeRoots,
	type Pick
} from '#lib/server/setup.ts';
import {
	applySuggestion,
	loadSuggestions,
	splitFolder,
	unsplitFolder
} from '#lib/server/suggestions.ts';
import {
	isAddMode,
	isFolderRole,
	isPickRole,
	isTreeFilter,
	type AddMode,
	type TreeFilter
} from '#lib/setup.ts';

import { looseFiles } from '#lib/server/loose-files.ts';
export async function load({ url, locals }) {
	const chosen = url.searchParams.get('bereich');
	const zeige = url.searchParams.get('zeige');
	const show: TreeFilter = isTreeFilter(zeige) ? zeige : 'alle';
	const query = (url.searchParams.get('suche') ?? '').trim().slice(0, 80);
	// Ein Treffer der Suche: Der Baum klappt den Weg dorthin auf und zeigt den Ordner rechts
	const focus = parsePick(url.searchParams.get('ordner'));
	const [tree, areas, setup, hits, loose] = await Promise.all([
		treeRoots(),
		areaOptions(),
		isUuid(chosen) ? areaSetup(chosen) : null,
		query.length >= 2 ? searchFolders(query) : null,
		looseFiles()
	]);
	return {
		tree,
		areas,
		setup,
		show,
		query,
		hits,
		focus,
		loose,
		isAdmin: isItAdmin(locals.principal)
	};
}

const MAX_PICKS = 200;

/** Ein Ordner aus dem Formular: Kennung der Quelle (36 Zeichen), Schrägstrich, Pfad. */
function parsePick(value: unknown): Pick | null {
	if (typeof value !== 'string' || value.length < 38 || value.length > 4100) return null;
	const sourceId = value.slice(0, 36);
	const path = value.slice(37);
	return isUuid(sourceId) && value[36] === '/' && path.length > 0 ? { sourceId, path } : null;
}

function picksOf(form: FormData): Pick[] {
	return form
		.getAll('ordner')
		.slice(0, MAX_PICKS)
		.flatMap((value): Pick[] => {
			const pick = parsePick(value);
			if (!pick) return [];
			// Rolle, die beim Anhaken gewählt wurde; alles andere heißt „Vorschlag“
			const role = form.get(`rolle-${value}`);
			return [{ ...pick, role: isPickRole(role) ? role : null }];
		});
}

/** Was aus den angehakten Ordnern wird; ohne gültige Angabe gilt „ein Team für den Bereich“. */
function modeOf(form: FormData): AddMode {
	const v = form.get('als');
	return isAddMode(v) ? v : 'channels';
}

function admin(locals: App.Locals): string {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	return locals.principal!.accountId;
}

const to = (areaId: string) => `/it/einrichten?bereich=${areaId}`;

export const actions = {
	/** Neuer Bereich aus den angehakten Ordnern. */
	neu: async ({ request, locals }) => {
		const actor = admin(locals);
		const form = await request.formData();
		const name = String(form.get('name') ?? '');
		const picks = picksOf(form);
		const mode = modeOf(form);
		const result = await createAreaFromFolders(name, picks, mode);
		if (!result.ok) return fail(400, { error: result.error, name: name.slice(0, 80) });
		await audit({
			accountId: actor,
			action: 'bereich.aus_ordnern_angelegt',
			objectType: 'area',
			objectId: result.areaId,
			after: {
				name: name.trim(),
				mode,
				folders: picks.map((p) => (p.role ? `${p.path} (${p.role})` : p.path)).slice(0, 50)
			}
		});
		redirect(303, to(result.areaId));
	},

	/** Angehakte Ordner in einen bestehenden Bereich aufnehmen. */
	hinzu: async ({ request, locals }) => {
		const actor = admin(locals);
		const form = await request.formData();
		const areaId = form.get('areaId');
		if (!isUuid(areaId)) return fail(400, { error: 'Bitte wähle einen Bereich.' });
		const picks = picksOf(form);
		const mode = modeOf(form);
		const result = await addFoldersToArea(areaId, picks, mode);
		if (!result.ok) return fail(400, { error: result.error });
		await audit({
			accountId: actor,
			action: 'bereich.ordner_aufgenommen',
			objectType: 'area',
			objectId: areaId,
			after: {
				mode,
				folders: picks.map((p) => (p.role ? `${p.path} (${p.role})` : p.path)).slice(0, 50)
			}
		});
		redirect(303, to(areaId));
	},

	/** Rolle eines Ordners im Bereich ändern. */
	rolle: async ({ request, locals }) => {
		const actor = admin(locals);
		const form = await request.formData();
		// Der Knopf am Ordner nennt Bereich und Zuordnung; die Felder tragen die Zuordnung im Namen
		const [areaId, mappingId] = String(form.get('rolle') ?? '').split('/');
		const role = form.get(`role-${mappingId}`);
		if (!isUuid(areaId) || !isUuid(mappingId) || !isFolderRole(role))
			error(400, 'Ungültige Angabe.');
		const result = await setFolderRole(areaId, mappingId, role, {
			team: String(form.get(`team-${mappingId}`) ?? '').slice(0, 200),
			channel: String(form.get(`channel-${mappingId}`) ?? '').slice(0, 200)
		});
		if (!result.ok) return fail(400, { roleFor: mappingId, roleError: result.error });
		await audit({
			accountId: actor,
			action: result.after ? 'mapping.geaendert' : 'mapping.geloescht',
			objectType: 'mapping',
			objectId: mappingId,
			before: result.before,
			after: result.after ?? undefined
		});
		return { message: 'Die Rolle ist gespeichert.' };
	},

	/** Zuordnung eines Ordners zurücknehmen: Er steht danach wieder ohne Bereich da. */
	aufheben: async ({ request, locals }) => {
		const actor = admin(locals);
		const mappingId = (await request.formData()).get('aufheben');
		if (!isUuid(mappingId)) error(400, 'Ungültige Angabe.');
		const result = await removeFolder(mappingId);
		if (!result.ok) return fail(400, { error: result.error });
		await audit({
			accountId: actor,
			action: 'mapping.geloescht',
			objectType: 'mapping',
			objectId: mappingId,
			before: { ...result.before, path: result.path }
		});
		return { message: `Die Zuordnung von „${result.path}“ ist aufgehoben.` };
	},

	/** Bereich auflösen: alle Zuordnungen und der Bereich selbst. */
	aufloesen: async ({ request, locals }) => {
		const actor = admin(locals);
		const form = await request.formData();
		const areaId = form.get('areaId');
		if (!isUuid(areaId)) error(400, 'Ungültige Angabe.');
		if (form.get('sicher') !== '1')
			return fail(400, { error: 'Bitte bestätige das Auflösen mit dem Häkchen.' });
		const result = await dissolveArea(areaId);
		if (!result.ok) return fail(400, { error: result.error });
		await audit({
			accountId: actor,
			action: 'bereich.aufgeloest',
			objectType: 'area',
			objectId: areaId,
			before: { name: result.name, folders: result.folders.slice(0, 50) }
		});
		redirect(303, '/it/einrichten');
	},

	/** Fertigen Vorschlag für einen Ordner übernehmen: Bereich, Team und private Kanäle. */
	vorschlag: async ({ request, locals }) => {
		const actor = admin(locals);
		const pick = parsePick((await request.formData()).get('vorschlag'));
		if (!pick) error(400, 'Ungültige Angabe.');
		const s = (await loadSuggestions()).find(
			(x) => x.sourceId === pick.sourceId && x.path === pick.path
		);
		const result = await applySuggestion(pick.sourceId, pick.path, {
			channelPaths: s?.channels.map((c) => c.path) ?? [],
			ownerId: null
		});
		if (!result.ok) {
			return fail(400, {
				error:
					result.reason === 'team'
						? 'Ein Team oder Archiv mit diesem Namen gehört schon zu einem anderen Bereich. Hake den Ordner an und lege den Bereich selbst an.'
						: 'Für diesen Ordner gibt es keinen fertigen Vorschlag (mehr). Hake ihn an und lege den Bereich selbst an.'
			});
		}
		await audit({
			accountId: actor,
			action: 'vorschlag.uebernommen',
			objectType: 'area',
			objectId: result.areaId,
			after: { path: pick.path, mappings: result.mappings }
		});
		redirect(303, to(result.areaId));
	},

	/** Ordner als Sammelordner behandeln: Zugeordnet werden dann die Ordner darunter. */
	sammel: async ({ request, locals }) => {
		const actor = admin(locals);
		const pick = parsePick((await request.formData()).get('sammel'));
		if (!pick) error(400, 'Ungültige Angabe.');
		const result = await splitFolder(pick.sourceId, pick.path);
		if (result !== 'ok') {
			return fail(400, {
				error:
					result === 'mapped'
						? 'Dieser Ordner ist schon zugeordnet. Nimm ihn zuerst aus seinem Bereich.'
						: result === 'empty'
							? 'Dieser Ordner hat keine Unterordner.'
							: 'Diesen Ordner gibt es im letzten Scan nicht mehr.'
			});
		}
		await audit({ accountId: actor, action: 'ordner.aufgeteilt', after: { path: pick.path } });
		return {
			message: 'Der Ordner ist jetzt ein Sammelordner: Zugeordnet werden die Ordner darunter.'
		};
	},

	/** Sammelordner wieder als gewöhnlichen Ordner behandeln. */
	einzeln: async ({ request, locals }) => {
		const actor = admin(locals);
		const pick = parsePick((await request.formData()).get('sammel'));
		if (!pick) error(400, 'Ungültige Angabe.');
		if (!(await unsplitFolder(pick.sourceId, pick.path)))
			return fail(400, { error: 'Dieser Ordner war kein Sammelordner.' });
		await audit({
			accountId: actor,
			action: 'ordner.aufteilung_aufgehoben',
			after: { path: pick.path }
		});
		return { message: 'Der Ordner ist kein Sammelordner mehr.' };
	}
};
