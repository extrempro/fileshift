import { error, fail } from '@sveltejs/kit';
import { HELP_STEPS } from '#lib/area-help.ts';
import { areaHelpRequests, requestStepHelp } from '#lib/server/area-view.ts';
import { canWorkInArea } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import { allowRequest, TOO_MANY_REQUESTS, validateRequestText } from '#lib/server/requests.ts';

const parseStep = (v: unknown): number | null => {
	const n = Number(v);
	return typeof v === 'string' && /^[0-5]$/.test(v) && (HELP_STEPS as readonly number[]).includes(n)
		? n
		: null;
};

export async function load({ params, url }) {
	return {
		requests: await areaHelpRequests(params.id),
		// Der Schritt, von dem aus die Seite geöffnet wurde, ist vorausgewählt
		step: parseStep(url.searchParams.get('schritt')) ?? 0
	};
}

export const actions = {
	/** Bitte um Hilfe zu einem Schritt oder allgemein; die IT antwortet unter „Rückfragen“. */
	senden: async ({ request, params, locals }) => {
		if (!isUuid(params.id) || !canWorkInArea(locals.principal, params.id)) {
			error(403, 'Kein Zugriff auf diesen Bereich.');
		}
		const form = await request.formData();
		const step = parseStep(form.get('step'));
		const text = String(form.get('text') ?? '');
		if (step === null) error(400, 'Unbekannter Schritt.');
		const problem = validateRequestText(text);
		if (problem) return fail(400, { error: problem, step, text: text.slice(0, 2000) });
		if (!allowRequest(locals.principal!.accountId)) {
			return fail(429, { error: TOO_MANY_REQUESTS, step, text: text.slice(0, 2000) });
		}
		const row = await requestStepHelp(params.id, step, text, locals.principal!.accountId);
		if (!row) error(400, 'Unbekannter Schritt.');
		await audit({
			accountId: locals.principal!.accountId,
			action: 'bereich.hilfe_erbeten',
			objectType: 'area',
			objectId: params.id,
			after: { requestId: row.id, step }
		});
		return {
			message: 'Deine Bitte ist bei der IT angekommen. Die Antwort erscheint auf dieser Seite.'
		};
	}
};
