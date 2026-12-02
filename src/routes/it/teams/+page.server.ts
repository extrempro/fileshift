import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { getDb } from '#lib/server/db/index.ts';
import { waves } from '#lib/server/db/schema.ts';
import { loadPlan, savePattern } from '#lib/server/provision-plan.ts';
import { isUuid } from '#lib/server/report.ts';
import { validatePattern } from '#lib/naming.ts';

export async function load({ locals, url }) {
	const wave = url.searchParams.get('welle');
	const waveId = isUuid(wave) ? wave : null;
	const check = url.searchParams.get('pruefen') === '1';
	const [plan, waveList] = await Promise.all([
		loadPlan({ waveId, check }),
		getDb().select({ id: waves.id, name: waves.name }).from(waves).orderBy(waves.name)
	]);
	if (check) {
		await audit({
			accountId: locals.principal!.accountId,
			action: 'teams.plan_geprueft',
			after: { waveId, teams: plan.teams.length, ok: plan.checked }
		});
	}
	return { plan, waves: waveList, waveId, isAdmin: isItAdmin(locals.principal) };
}

export const actions = {
	muster: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const pattern = String((await request.formData()).get('pattern') ?? '').slice(0, 200);
		const problem = validatePattern(pattern);
		if (problem) return fail(400, { patternError: problem, pattern });
		const result = await savePattern(pattern, locals.principal!.accountId);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'teams.namensmuster',
			objectType: 'setting',
			objectId: 'teams.naming',
			before: { pattern: result.before },
			after: { pattern: result.after }
		});
		return {
			message:
				'Das Namensmuster ist gespeichert. Es gilt für neue Vorschläge und für die Prüfung hier.'
		};
	}
};
