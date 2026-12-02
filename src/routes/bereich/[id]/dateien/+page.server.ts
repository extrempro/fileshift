import { error, fail } from '@sveltejs/kit';
import { AREA_RULES } from '#lib/findings.ts';
import { areaFindingGroups, areaHelpRequests, requestHelp } from '#lib/server/area-view.ts';
import { canWorkInArea } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import { validateRequestText } from '#lib/server/requests.ts';

export async function load({ params }) {
	const [findings, help] = await Promise.all([
		areaFindingGroups(params.id),
		areaHelpRequests(params.id)
	]);
	return { findings, help };
}

export const actions = {
	hilfe: async ({ request, params, locals }) => {
		if (!isUuid(params.id) || !canWorkInArea(locals.principal, params.id)) {
			error(403, 'Kein Zugriff auf diesen Bereich.');
		}
		const form = await request.formData();
		const rule = String(form.get('rule') ?? '');
		const text = String(form.get('text') ?? '');
		if (!AREA_RULES[rule]) error(400, 'Unbekannte Art.');
		const problem = validateRequestText(text);
		if (problem)
			return fail(400, { helpError: problem, helpFor: rule, helpText: text.slice(0, 2000) });
		const row = await requestHelp(params.id, rule, text, locals.principal!.accountId);
		if (!row) error(400, 'Unbekannte Art.');
		await audit({
			accountId: locals.principal!.accountId,
			action: 'bereich.hilfe_erbeten',
			objectType: 'area',
			objectId: params.id,
			after: { requestId: row.id, rule }
		});
		return { message: 'Deine Bitte ist bei der IT angekommen. Die Antwort erscheint hier.' };
	}
};
