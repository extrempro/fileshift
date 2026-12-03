import { error, fail, redirect } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { isUuid } from '#lib/server/report.ts';
import { requestSourceDeletion, sourceUsage } from '#lib/server/source-delete.ts';

export async function load({ params, locals }) {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	if (!isUuid(params.id)) error(404, 'Quelle nicht gefunden.');
	const usage = await sourceUsage(params.id);
	if (!usage) error(404, 'Quelle nicht gefunden.');
	return {
		name: usage.source.name,
		uncPath: usage.source.uncPath,
		files: usage.files,
		findings: usage.findings,
		folders: usage.folders,
		mappings: usage.mappings,
		provisioned: usage.provisioned,
		pending: usage.pending
	};
}

export const actions = {
	default: async ({ request, params, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		if (!isUuid(params.id)) error(404, 'Quelle nicht gefunden.');
		const typed = String((await request.formData()).get('name') ?? '').slice(0, 200);
		const result = await requestSourceDeletion(params.id, typed, locals.principal!.accountId);
		if (result === 'not-found') error(404, 'Quelle nicht gefunden.');
		if (result === 'wrong-name') {
			return fail(400, {
				error: 'Der Name stimmt nicht. Tippe ihn genau so ein, wie er oben steht.'
			});
		}
		if (result === 'provisioned') {
			return fail(400, {
				error:
					'Zu dieser Quelle ist schon ein Team oder Kanal angelegt. Sie lässt sich nur pausieren.'
			});
		}
		redirect(303, '/it/quellen');
	}
};
