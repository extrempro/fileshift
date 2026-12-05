import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import { pendingSourceDeletions } from '#lib/server/source-delete.ts';
import {
	createSource,
	listSources,
	setSourceActive,
	setSourceUserPath,
	sourcesRoot,
	validateSource
} from '#lib/server/sources.ts';

export async function load({ locals }) {
	const [list, deleting] = await Promise.all([listSources(), pendingSourceDeletions()]);
	return {
		sources: list.map((s) => ({ ...s, deleting: deleting.has(s.id) })),
		root: sourcesRoot(),
		isAdmin: isItAdmin(locals.principal)
	};
}

export const actions = {
	anlegen: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const input = {
			name: String(form.get('name') ?? '').trim(),
			uncPath: String(form.get('uncPath') ?? '').trim(),
			containerPath: String(form.get('containerPath') ?? '').trim()
		};
		const errors = validateSource(input);
		if (Object.keys(errors).length > 0) return fail(400, { errors, values: input });
		const row = await createSource(input);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'quelle.angelegt',
			objectType: 'source',
			objectId: row.id,
			after: input
		});
		return { message: `Die Quelle „${input.name}“ wurde angelegt.` };
	},

	/** Wie die Nutzer das Laufwerk im Explorer sehen: für „Pfad kopieren“ in der Bereichsansicht. */
	nutzerpfad: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const id = form.get('id');
		if (!isUuid(id)) error(400, 'Ungültige Quelle.');
		const value = String(form.get('userPath') ?? '').slice(0, 400);
		const result = await setSourceUserPath(id, value);
		if (!result) error(404, 'Quelle nicht gefunden.');
		if ('error' in result)
			return fail(400, { userPathFor: id, userPathError: result.error, userPathValue: value });
		await audit({
			accountId: locals.principal!.accountId,
			action: 'quelle.nutzerpfad_geaendert',
			objectType: 'source',
			objectId: id,
			before: { userPath: result.before },
			after: { userPath: result.after }
		});
		return {
			message: result.after
				? 'Gespeichert. Die Bereichsansicht bietet jetzt „Pfad kopieren“ für dieses Laufwerk.'
				: 'Gespeichert. Für dieses Laufwerk gibt es kein „Pfad kopieren“ mehr.'
		};
	},

	aktiv: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const id = form.get('id');
		if (!isUuid(id)) error(400, 'Ungültige Quelle.');
		const active = form.get('aktiv') === '1';
		const row = await setSourceActive(id, active);
		if (!row) error(404, 'Quelle nicht gefunden.');
		await audit({
			accountId: locals.principal!.accountId,
			action: active ? 'quelle.aktiviert' : 'quelle.deaktiviert',
			objectType: 'source',
			objectId: id
		});
		return {
			message: active
				? 'Die Quelle ist aktiv und wird beim nächsten Scan erfasst.'
				: 'Die Quelle ist pausiert und wird beim nächsten Scan ausgelassen.'
		};
	}
};
