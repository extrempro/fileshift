import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import { keepLockScript, lockView, submitLockResult } from '#lib/server/write-lock.ts';
import { isLockMode } from '#lib/write-lock.ts';

export async function load({ params, locals }) {
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	const view = await lockView(params.id);
	if (!view) error(404, 'Diesen Bereich gibt es nicht.');
	return {
		area: view.plan.area,
		step: view.step,
		state: view.state,
		unlockedAt: view.unlockedAt,
		kept: view.kept,
		problems: view.plan.problems,
		folders: view.plan.folders,
		principal: view.plan.principal,
		entry: view.plan.entry,
		isAdmin: isItAdmin(locals.principal)
	};
}

function guard(params: { id: string }, locals: App.Locals): string {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	return locals.principal!.accountId;
}

const MESSAGE = {
	probe: 'Der Probelauf passt. Jetzt den Schreibschutz setzen.',
	lock: 'Der Schreibschutz ist gesetzt. Bitte noch prüfen.',
	check: 'Geprüft: Der Schreibschutz steht.',
	unlock: 'Der Schreibschutz ist aufgehoben.'
};

export const actions = {
	skript: async ({ params, locals }) => {
		const actor = guard(params, locals);
		const result = await keepLockScript(params.id, actor);
		if (!result.ok) return fail(400, { error: result.error, problems: [] });
		await audit({
			accountId: actor,
			action: 'bereich.schreibschutz_skript',
			objectType: 'area',
			objectId: params.id
		});
		return { message: 'Das Skript ist festgehalten. Lade es jetzt herunter.' };
	},

	ergebnis: async ({ request, params, locals }) => {
		const actor = guard(params, locals);
		const form = await request.formData();
		const mode = form.get('mode');
		if (!isLockMode(mode)) error(400, 'Unbekannter Schritt.');
		const result = await submitLockResult(
			params.id,
			mode,
			String(form.get('text') ?? '').slice(0, 20000),
			actor
		);
		if (!result.ok) return fail(400, { error: result.error, problems: result.problems ?? [] });
		await audit({
			accountId: actor,
			action: `bereich.schreibschutz_${mode}`,
			objectType: 'area',
			objectId: params.id,
			after: { mode }
		});
		return { message: MESSAGE[mode] };
	}
};
