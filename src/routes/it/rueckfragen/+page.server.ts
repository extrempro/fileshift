import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import {
	answerRequest,
	closeRequest,
	listRequests,
	validateRequestText
} from '#lib/server/requests.ts';

export async function load({ locals, url }) {
	const all = url.searchParams.get('alle') === '1';
	return {
		requests: await listRequests(all ? ['open', 'answered', 'closed'] : ['open', 'answered']),
		all,
		isAdmin: isItAdmin(locals.principal)
	};
}

export const actions = {
	antworten: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const id = form.get('id');
		const answer = String(form.get('answer') ?? '');
		if (!isUuid(id)) error(400, 'Ungültige Rückfrage.');
		const problem = validateRequestText(answer);
		if (problem)
			return fail(400, { answerError: problem, answerFor: id, answerText: answer.slice(0, 2000) });
		const row = await answerRequest(id, answer, locals.principal!.accountId);
		if (!row) error(404, 'Rückfrage nicht gefunden oder schon erledigt.');
		await audit({
			accountId: locals.principal!.accountId,
			action: 'rueckfrage.beantwortet',
			objectType: 'request',
			objectId: id
		});
		return {
			message:
				'Die Antwort ist gespeichert. Der Bereich sieht sie bei der betroffenen Zeile oder unter „Hilfe von der IT“.'
		};
	},

	erledigt: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const id = (await request.formData()).get('id');
		if (!isUuid(id)) error(400, 'Ungültige Rückfrage.');
		const row = await closeRequest(id);
		if (!row) error(404, 'Rückfrage nicht gefunden oder schon erledigt.');
		await audit({
			accountId: locals.principal!.accountId,
			action: 'rueckfrage.erledigt',
			objectType: 'request',
			objectId: id
		});
		return { message: 'Die Rückfrage ist erledigt.' };
	}
};
