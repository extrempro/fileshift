import { accountForEntraId, searchPeopleAsAccounts } from '#lib/server/person-search.ts';
import { error, fail, redirect } from '@sveltejs/kit';
import {
	assignRole,
	deleteArea,
	getArea,
	listAreas,
	removeRole,
	updateArea,
	validateAreaName,
	type AreaRole
} from '#lib/server/areas.ts';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { listMappings } from '#lib/server/mappings.ts';
import { isUuid } from '#lib/server/report.ts';

export async function load({ params, locals }) {
	if (!isUuid(params.id)) error(404, 'Bereich nicht gefunden.');
	const area = await getArea(params.id);
	if (!area) error(404, 'Bereich nicht gefunden.');
	const mappings = (await listMappings()).filter((m) => m.areaId === area.id);
	return { area, mappings, isAdmin: isItAdmin(locals.principal) };
}

function guard(locals: App.Locals, id: string): string {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	if (!isUuid(id)) error(404, 'Bereich nicht gefunden.');
	return locals.principal!.accountId;
}

export const actions = {
	speichern: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		const shared = form.get('shared') === '1';
		const area = await getArea(params.id);
		if (!area) error(404, 'Bereich nicht gefunden.');
		let problem = validateAreaName(name);
		if (
			!problem &&
			(await listAreas()).some(
				(a) => a.id !== area.id && a.name.toLowerCase() === name.toLowerCase()
			)
		) {
			problem = 'Einen Bereich mit diesem Namen gibt es schon.';
		}
		if (!problem && !shared && area.people.filter((p) => p.role === 'owner').length > 1) {
			problem =
				'Der Bereich hat mehrere Verantwortliche. Entferne zuerst alle bis auf eine Person, bevor du „gemeinsam“ abwählst.';
		}
		if (problem) return fail(400, { saveError: problem });
		const result = await updateArea(params.id, name, shared);
		if (!result) error(404, 'Bereich nicht gefunden.');
		await audit({
			accountId: actor,
			action: 'bereich.geaendert',
			objectType: 'area',
			objectId: params.id,
			before: { name: result.before.name, shared: result.before.shared },
			after: { name, shared }
		});
		return { message: 'Der Bereich ist gespeichert.' };
	},

	zuweisen: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const form = await request.formData();
		const role: AreaRole = form.get('role') === 'deputy' ? 'deputy' : 'owner';
		const query = String(form.get('person') ?? '').trim();
		let accountId = form.get('accountId');
		let name = '';
		// In der Echtzeitsuche ausgewählt: Kennung aus Entra
		const picked = form.get('entraId');
		if (!isUuid(accountId) && isUuid(picked)) {
			const account = await accountForEntraId(picked as string);
			if (account) {
				accountId = account.id;
				name = account.displayName;
			}
		}
		if (!isUuid(accountId)) {
			// Ohne Auswahl: suchen. Ein Treffer wird direkt zugewiesen, mehrere stehen zur Wahl.
			const hits = await searchPeopleAsAccounts(query);
			if (hits.length === 0) {
				return fail(400, {
					assignError:
						query.length < 2
							? 'Bitte gib mindestens zwei Zeichen des Namens ein.'
							: 'Niemand gefunden. Es werden nur aktive Konten aus Entra gefunden; der Abgleich läuft bei jedem Scan.',
					query,
					role
				});
			}
			if (hits.length > 1) return fail(400, { candidates: hits, query, role });
			accountId = hits[0].id;
			name = hits[0].displayName;
		}
		const result = await assignRole(params.id, accountId as string, role);
		if (!result)
			return fail(400, {
				assignError: 'Dieses Konto gibt es nicht oder es ist deaktiviert.',
				query,
				role
			});
		await audit({
			accountId: actor,
			action: 'zustaendigkeit.zugewiesen',
			objectType: 'area',
			objectId: params.id,
			before: result.replaced.length > 0 ? { replacedOwners: result.replaced } : undefined,
			after: { accountId, role }
		});
		return {
			message:
				(name ? `${name} ist jetzt ` : 'Die Person ist jetzt ') +
				(role === 'owner' ? 'verantwortlich.' : 'Vertretung.') +
				(result.replaced.length > 0 ? ' Die bisher verantwortliche Person wurde abgelöst.' : '')
		};
	},

	entfernen: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const accountId = (await request.formData()).get('accountId');
		if (!isUuid(accountId)) error(400, 'Ungültige Person.');
		const row = await removeRole(params.id, accountId);
		if (!row) error(404, 'Zuweisung nicht gefunden.');
		await audit({
			accountId: actor,
			action: 'zustaendigkeit.entfernt',
			objectType: 'area',
			objectId: params.id,
			before: { accountId, role: row.role }
		});
		return { message: 'Die Zuweisung wurde entfernt.' };
	},

	loeschen: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		if ((await request.formData()).get('sicher') !== '1') {
			return fail(400, { deleteError: 'Bitte bestätige das Löschen mit dem Häkchen.' });
		}
		const row = await deleteArea(params.id);
		if (!row) error(404, 'Bereich nicht gefunden.');
		await audit({
			accountId: actor,
			action: 'bereich.geloescht',
			objectType: 'area',
			objectId: params.id,
			before: { name: row.name, shared: row.shared }
		});
		redirect(303, '/it/zustaendigkeiten');
	}
};
