import { error, fail, redirect } from '@sveltejs/kit';
import { areaOptions } from '#lib/server/areas.ts';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import {
	createMapping,
	findScannedFolder,
	mappingExists,
	mappingsOfSource,
	parseMappingForm
} from '#lib/server/mappings.ts';
import { loadPattern } from '#lib/server/provision-plan.ts';
import { isUuid } from '#lib/server/report.ts';
import { manualTeamName } from '#lib/server/suggest.ts';
import { listSources } from '#lib/server/sources.ts';

/** Quelle und Ordner aus der Adresse; der Ordner muss im letzten Scan vorkommen. */
async function target(url: URL) {
	const sourceId = url.searchParams.get('quelle');
	const path = (url.searchParams.get('pfad') ?? '')
		.trim()
		.replaceAll('\\', '/')
		.replace(/^\/+|\/+$/g, '');
	if (!isUuid(sourceId) || !path || path.length > 2000) error(400, 'Ungültiger Ordner.');
	const source = (await listSources()).find((s) => s.id === sourceId);
	if (!source) error(404, 'Quelle nicht gefunden.');
	const folder = await findScannedFolder(sourceId, path);
	return { source, path, folder, exists: await mappingExists(sourceId, path) };
}

export async function load({ url, locals }) {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	const t = await target(url);
	return {
		sourceName: t.source.name,
		path: t.path,
		folder: t.folder
			? {
					filesTotal: t.folder.filesTotal,
					bytesTotal: t.folder.bytesTotal,
					maxRel: t.folder.maxRel
				}
			: null,
		exists: t.exists,
		areas: await areaOptions(),
		// Vorschlag: das Team des zugeordneten Ordners darüber, sonst der Name des Ordners selbst
		suggestedTeam: manualTeamName(t.path, await mappingsOfSource(t.source.id), await loadPattern())
	};
}

export const actions = {
	default: async ({ request, url, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const t = await target(url);
		if (!t.folder) error(400, 'Diesen Ordner gibt es im letzten Scan nicht.');
		if (t.exists) error(409, 'Für diesen Ordner gibt es schon eine Zeile.');
		const { input, errors } = await parseMappingForm(await request.formData());
		if (Object.keys(errors).length > 0) return fail(400, { errors, values: input });
		const row = await createMapping(t.source.id, t.path, t.folder.inode, input);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'mapping.angelegt',
			objectType: 'mapping',
			objectId: row.id,
			after: { sourceId: t.source.id, sourcePath: t.path, ...input }
		});
		redirect(303, '/it/mapping');
	}
};
