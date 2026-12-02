import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import { applySuggestion, loadSuggestions } from '#lib/server/suggestions.ts';

export async function load({ locals }) {
	return { suggestions: await loadSuggestions(), isAdmin: isItAdmin(locals.principal) };
}

export const actions = {
	uebernehmen: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const sourceId = form.get('sourceId');
		const path = String(form.get('path') ?? '');
		if (!isUuid(sourceId) || !path || path.length > 2000) error(400, 'Ungültiger Ordner.');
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
					result.reason === 'review'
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
