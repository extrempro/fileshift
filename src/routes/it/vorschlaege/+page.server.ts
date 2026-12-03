import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import {
	applySuggestion,
	listSplitFolders,
	loadSuggestions,
	splitFolder,
	unsplitFolder
} from '#lib/server/suggestions.ts';

export async function load({ locals }) {
	const [suggestions, splits] = await Promise.all([loadSuggestions(), listSplitFolders()]);
	return { suggestions, splits, isAdmin: isItAdmin(locals.principal) };
}

/** Quelle und Pfad aus dem Formular, geprüft. */
function folderOf(form: FormData) {
	const sourceId = form.get('sourceId');
	const path = String(form.get('path') ?? '');
	if (!isUuid(sourceId) || !path || path.length > 2000) error(400, 'Ungültiger Ordner.');
	return { sourceId, path };
}

export const actions = {
	aufteilen: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const { sourceId, path } = folderOf(await request.formData());
		const result = await splitFolder(sourceId, path);
		if (result !== 'ok') {
			return fail(400, {
				error:
					result === 'empty'
						? 'Dieser Ordner hat keine Unterordner und lässt sich nicht aufteilen.'
						: result === 'mapped'
							? 'Dieser Ordner ist schon zugeordnet oder aufgeteilt.'
							: 'Diesen Ordner gibt es im letzten Scan nicht.'
			});
		}
		await audit({
			accountId: locals.principal!.accountId,
			action: 'ordner.aufgeteilt',
			objectType: 'source',
			objectId: sourceId,
			after: { path }
		});
		return {
			message: `„${path}“ ist jetzt ein Sammelordner. Die Vorschläge gelten für seine Unterordner.`
		};
	},

	aufheben: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const { sourceId, path } = folderOf(await request.formData());
		if (!(await unsplitFolder(sourceId, path))) error(404, 'Sammelordner nicht gefunden.');
		await audit({
			accountId: locals.principal!.accountId,
			action: 'ordner.aufteilung_aufgehoben',
			objectType: 'source',
			objectId: sourceId,
			before: { path }
		});
		return { message: `Die Aufteilung von „${path}“ ist aufgehoben.` };
	},

	uebernehmen: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const { sourceId, path } = folderOf(form);
		const owner = form.get('ownerId');
		const channelPaths = form
			.getAll('channel')
			.map(String)
			.filter((p) => p.length <= 2000)
			.slice(0, 200);
		const result = await applySuggestion(sourceId, path, {
			channelPaths,
			ownerId: isUuid(owner) ? owner : null
		});
		if (!result.ok) {
			return fail(400, {
				error:
					result.reason === 'team'
						? 'Ein Team oder Archiv mit diesem Namen gehört schon zu einem anderen Bereich. Ordne den Ordner selbst zu und wähle einen anderen Namen oder denselben Bereich.'
						: result.reason === 'review'
							? 'Für diesen Ordner gibt es keinen fertigen Vorschlag. Ordne ihn selbst zu.'
							: 'Für diesen Ordner gibt es keinen Vorschlag mehr. Vielleicht wurde er inzwischen zugeordnet.'
			});
		}
		await audit({
			accountId: locals.principal!.accountId,
			action: 'vorschlag.uebernommen',
			objectType: 'area',
			objectId: result.areaId,
			after: { sourceId, path, mappings: result.mappings, ownerId: result.ownerId }
		});
		return {
			applied: {
				areaId: result.areaId,
				areaName: result.areaName,
				mappings: result.mappings,
				owner: result.ownerId !== null
			}
		};
	}
};
