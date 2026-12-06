import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { keepPurgeScript, purgeView, submitPurgeResult } from '#lib/server/purge.ts';
import { isUuid } from '#lib/server/report.ts';
import { isPurgeMode } from '#lib/purge.ts';

export async function load({ params, locals }) {
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	const view = await purgeView(params.id);
	if (!view) error(404, 'Diesen Bereich gibt es nicht.');
	return {
		area: view.plan.area,
		doneAt: view.plan.doneAt,
		dueAt: view.plan.dueAt,
		step: view.step,
		state: view.state,
		kept: view.kept
			? {
					token: view.kept.token,
					count: view.kept.count,
					hash: view.kept.hash,
					stale: view.kept.stale
				}
			: null,
		problems: view.plan.problems,
		folders: view.plan.folders,
		isAdmin: isItAdmin(locals.principal)
	};
}

function guard(params: { id: string }, locals: App.Locals): string {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	return locals.principal!.accountId;
}

const MESSAGE = {
	probe: 'Der Probelauf passt. Jetzt löschen.',
	delete: 'Die alten Ordner sind gelöscht. Bitte noch prüfen.',
	check: 'Geprüft: Die alten Ordner sind weg.'
};

export const actions = {
	skript: async ({ params, locals }) => {
		const actor = guard(params, locals);
		const result = await keepPurgeScript(params.id, actor);
		if (!result.ok) return fail(400, { error: result.error, problems: [] });
		await audit({
			accountId: actor,
			action: 'bereich.loeschen_skript',
			objectType: 'area',
			objectId: params.id
		});
		return { message: 'Das Skript ist festgehalten. Lade es jetzt herunter.' };
	},

	ergebnis: async ({ request, params, locals }) => {
		const actor = guard(params, locals);
		const form = await request.formData();
		const mode = form.get('mode');
		if (!isPurgeMode(mode)) error(400, 'Unbekannter Schritt.');
		const result = await submitPurgeResult(
			params.id,
			mode,
			String(form.get('text') ?? '').slice(0, 20000),
			actor
		);
		if (!result.ok) return fail(400, { error: result.error, problems: result.problems ?? [] });
		await audit({
			accountId: actor,
			action: `bereich.loeschen_${mode}`,
			objectType: 'area',
			objectId: params.id,
			after: { mode }
		});
		return { message: MESSAGE[mode] };
	}
};
