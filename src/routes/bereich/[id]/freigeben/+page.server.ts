import { error, fail } from '@sveltejs/kit';
import {
	areaChecklist,
	releaseArea,
	releaseState,
	withdrawRelease
} from '#lib/server/area-release.ts';
import { canReleaseArea } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';

export async function load({ params, locals }) {
	const [checklist, state] = await Promise.all([areaChecklist(params.id), releaseState(params.id)]);
	const me = locals.principal!.accountId;
	return {
		checklist,
		owners: state.owners.map((o) => ({
			displayName: o.displayName,
			releasedAt: o.releasedAt,
			me: o.accountId === me
		})),
		/** Freigeben darf nur, wer verantwortlich ist */
		canRelease: canReleaseArea(locals.principal, params.id),
		mine: state.owners.find((o) => o.accountId === me)?.releasedAt ?? null
	};
}

/** Freigeben und Zurücknehmen nur für Verantwortliche, nicht für die Vertretung. */
function guard(locals: App.Locals, areaId: string): string {
	if (!isUuid(areaId) || !canReleaseArea(locals.principal, areaId)) {
		error(403, 'Freigeben kann nur, wer für den Bereich verantwortlich ist.');
	}
	return locals.principal!.accountId;
}

export const actions = {
	freigeben: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		if ((await request.formData()).get('bestaetigt') !== '1') {
			return fail(400, { error: 'Bitte bestätige die Freigabe mit dem Häkchen.' });
		}
		const result = await releaseArea(params.id, actor);
		if (result === 'not-owner')
			error(403, 'Freigeben kann nur, wer für den Bereich verantwortlich ist.');
		if (result === 'not-ready') {
			return fail(400, {
				error: 'Es sind noch nicht alle Schritte fertig. Schau in die Liste oben.'
			});
		}
		if (result === 'already') return { message: 'Du hast schon freigegeben.' };
		await audit({
			accountId: actor,
			action: 'bereich.freigegeben',
			objectType: 'area',
			objectId: params.id
		});
		return { message: 'Danke, deine Freigabe ist gespeichert.' };
	},

	zuruecknehmen: async ({ params, locals }) => {
		const actor = guard(locals, params.id);
		const result = await withdrawRelease(params.id, actor);
		if (result === 'not-owner') error(403, 'Das kann nur, wer für den Bereich verantwortlich ist.');
		if (result === 'too-late') {
			return fail(400, {
				error:
					'Die IT hat mit dem Anlegen schon begonnen. Die Freigabe lässt sich nicht mehr zurücknehmen; wende dich an die IT.'
			});
		}
		if (result === 'none') return { message: 'Es gab keine Freigabe von dir.' };
		await audit({
			accountId: actor,
			action: 'bereich.freigabe_zurueckgenommen',
			objectType: 'area',
			objectId: params.id
		});
		return {
			message: 'Deine Freigabe ist zurückgenommen. Die Entscheidungen lassen sich wieder ändern.'
		};
	}
};
