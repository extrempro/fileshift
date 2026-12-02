import { error, fail, redirect } from '@sveltejs/kit';
import { byPerson, createArea, listAreas, validateAreaName } from '#lib/server/areas.ts';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';

export async function load({ locals, url }) {
	const areas = await listAreas();
	return {
		areas,
		persons: byPerson(areas),
		view: url.searchParams.get('sicht') === 'person' ? ('person' as const) : ('area' as const),
		isAdmin: isItAdmin(locals.principal)
	};
}

export const actions = {
	anlegen: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		const shared = form.get('shared') === '1';
		let problem = validateAreaName(name);
		if (!problem && (await listAreas()).some((a) => a.name.toLowerCase() === name.toLowerCase())) {
			problem = 'Einen Bereich mit diesem Namen gibt es schon.';
		}
		if (problem) return fail(400, { error: problem, values: { name, shared } });
		const row = await createArea(name, shared);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'bereich.angelegt',
			objectType: 'area',
			objectId: row.id,
			after: { name, shared }
		});
		redirect(303, `/it/zustaendigkeiten/${row.id}`);
	}
};
