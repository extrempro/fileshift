import { error, fail } from '@sveltejs/kit';
import {
	acceptSpecialSuggestions,
	areaSpecial,
	saveShareRights,
	saveSpecialDecision
} from '#lib/server/area-special.ts';
import { canWorkInArea } from '#lib/server/auth/access.ts';
import { requireOpenArea } from '#lib/server/area-guard.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';

export async function load({ params }) {
	return { special: await areaSpecial(params.id) };
}

/** Jede Aktion prüft die Zuweisung selbst, zusätzlich zur zentralen Prüfung. */
function guard(locals: App.Locals, areaId: string): string {
	if (!isUuid(areaId) || !canWorkInArea(locals.principal, areaId)) {
		error(403, 'Kein Zugriff auf diesen Bereich.');
	}
	return locals.principal!.accountId;
}

export const actions = {
	entscheiden: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		await requireOpenArea(params.id);
		const form = await request.formData();
		const key = String(form.get('key') ?? '').slice(0, 100);
		const decision = String(form.get('decision') ?? '');
		const note = String(form.get('note') ?? '');
		const { result, before } = await saveSpecialDecision(params.id, key, decision, note, actor);
		if (result === 'unknown') error(400, 'Diese Gruppe gibt es in deinem Bereich nicht (mehr).');
		if (result !== 'ok') {
			return fail(400, {
				key,
				note: note.slice(0, 1000),
				error:
					result === 'note'
						? 'Bitte schreib kurz dazu, wohin die Dateien sollen oder was du brauchst.'
						: 'Bitte wähle eine der Möglichkeiten.'
			});
		}
		await audit({
			accountId: actor,
			action: 'sonderfall.entschieden',
			objectType: 'area',
			objectId: params.id,
			before: { key, decision: before },
			after: { key, decision }
		});
		return { key, message: 'Gespeichert.' };
	},

	vorschlaege: async ({ params, locals }) => {
		const actor = guard(locals, params.id);
		await requireOpenArea(params.id);
		const done = await acceptSpecialSuggestions(params.id, actor);
		if (done.length > 0) {
			await audit({
				accountId: actor,
				action: 'sonderfall.vorschlaege_uebernommen',
				objectType: 'area',
				objectId: params.id,
				after: { decisions: done }
			});
		}
		return {
			top: true,
			message:
				done.length === 0
					? 'Es gab keinen Vorschlag mehr zu übernehmen.'
					: `Vorschlag für ${done.length} ${done.length === 1 ? 'Gruppe' : 'Gruppen'} übernommen. Du kannst jede noch ändern.`
		};
	},

	rechte: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		await requireOpenArea(params.id);
		const form = await request.formData();
		const choices = new Map<string, string>();
		for (const [name, value] of form) {
			if (name.startsWith('r_') && isUuid(name.slice(2)) && typeof value === 'string') {
				choices.set(name.slice(2), value);
			}
		}
		const changes = await saveShareRights(params.id, choices);
		if (changes.length > 0) {
			await audit({
				accountId: actor,
				action: 'sonderdaten.rechte_festgelegt',
				objectType: 'area',
				objectId: params.id,
				after: { changes }
			});
		}
		return {
			rights: true,
			message:
				changes.length === 0
					? 'Es hat sich nichts geändert.'
					: `Gespeichert: ${changes.length} ${changes.length === 1 ? 'Person' : 'Personen'}.`
		};
	}
};
