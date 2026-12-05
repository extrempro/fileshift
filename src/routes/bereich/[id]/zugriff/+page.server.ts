import { error, fail } from '@sveltejs/kit';
import {
	acceptSuggested,
	accessProgress,
	addAccessPerson,
	areaAccess,
	saveAccess
} from '#lib/server/area-access.ts';
import {
	accountForEntraId,
	allowPersonSearch,
	searchPeopleAsAccounts,
	TOO_MANY_SEARCHES
} from '#lib/server/person-search.ts';
import { canWorkInArea } from '#lib/server/auth/access.ts';
import { requireOpenArea } from '#lib/server/area-guard.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';

export async function load({ params }) {
	const spaces = await areaAccess(params.id);
	return { spaces, progress: accessProgress(spaces) };
}

/** Jede Aktion prüft die Zuweisung selbst, zusätzlich zur zentralen Prüfung. */
function guard(locals: App.Locals, areaId: string): string {
	if (!isUuid(areaId) || !canWorkInArea(locals.principal, areaId)) {
		error(403, 'Kein Zugriff auf diesen Bereich.');
	}
	return locals.principal!.accountId;
}

const spaceOf = (form: FormData) => String(form.get('space') ?? '').slice(0, 300);

export const actions = {
	speichern: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		await requireOpenArea(params.id);
		const form = await request.formData();
		const space = spaceOf(form);
		const choices = new Map<string, string>();
		for (const [name, value] of form) {
			if (name.startsWith('p_') && isUuid(name.slice(2)) && typeof value === 'string') {
				choices.set(name.slice(2), value);
			}
		}
		const changes = await saveAccess(params.id, space, choices, actor);
		if (!changes) error(400, 'Diesen Ort gibt es in deinem Bereich nicht.');
		if (changes.length > 0) {
			await audit({
				accountId: actor,
				action: 'zugriff.entschieden',
				objectType: 'area',
				objectId: params.id,
				after: { space, changes }
			});
		}
		return {
			space,
			message:
				changes.length === 0
					? 'Es hat sich nichts geändert.'
					: `Gespeichert: ${changes.length} ${changes.length === 1 ? 'Entscheidung' : 'Entscheidungen'}.`
		};
	},

	vorschlaege: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		await requireOpenArea(params.id);
		const space = spaceOf(await request.formData());
		const changes = await acceptSuggested(params.id, space, actor);
		if (!changes) error(400, 'Diesen Ort gibt es in deinem Bereich nicht.');
		if (changes.length > 0) {
			await audit({
				accountId: actor,
				action: 'zugriff.vorschlaege_uebernommen',
				objectType: 'area',
				objectId: params.id,
				after: { space, changes }
			});
		}
		return {
			space,
			message:
				changes.length === 0
					? 'Es war nichts mehr offen.'
					: `Vorschlag für ${changes.length} ${changes.length === 1 ? 'Person' : 'Personen'} übernommen. Du kannst jede Zeile noch ändern.`
		};
	},

	hinzufuegen: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		await requireOpenArea(params.id);
		const form = await request.formData();
		const space = spaceOf(form);
		const query = String(form.get('person') ?? '').trim();
		let accountId = form.get('accountId');
		// In der Echtzeitsuche ausgewählt: Kennung aus Entra
		const picked = form.get('entraId');
		if (!isUuid(accountId) && isUuid(picked)) {
			accountId = (await accountForEntraId(picked as string))?.id ?? null;
		}
		if (!isUuid(accountId)) {
			// Die Suche im Formular zählt zur selben Grenze wie die Echtzeitsuche
			if (!allowPersonSearch(actor))
				return fail(429, { space, query, addError: TOO_MANY_SEARCHES });
			const hits = await searchPeopleAsAccounts(query);
			if (hits.length === 0) {
				return fail(400, {
					space,
					query,
					addError:
						query.length < 2
							? 'Bitte gib mindestens zwei Zeichen des Namens ein.'
							: 'Niemand gefunden. Prüfe die Schreibweise oder frag die IT.'
				});
			}
			if (hits.length > 1) return fail(400, { space, query, candidates: hits });
			accountId = hits[0].id;
		}
		const result = await addAccessPerson(params.id, space, accountId as string, actor);
		if (result === 'no-space') error(400, 'Diesen Ort gibt es in deinem Bereich nicht.');
		if (result === 'no-account') {
			return fail(400, {
				space,
				query,
				addError: 'Dieses Konto gibt es nicht oder es ist deaktiviert.'
			});
		}
		if (result === 'exists') {
			return fail(400, { space, query, addError: 'Diese Person hat hier schon Zugriff.' });
		}
		await audit({
			accountId: actor,
			action: 'zugriff.person_hinzugefuegt',
			objectType: 'area',
			objectId: params.id,
			after: { space, accountId }
		});
		return { space, message: `${result.displayName} ist als Mitglied hinzugefügt.` };
	}
};
