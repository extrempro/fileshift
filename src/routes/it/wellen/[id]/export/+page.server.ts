import { error, fail } from '@sveltejs/kit';
import { validateLibraryName } from '#lib/migration-csv.ts';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { saveLibraryName, waveExport } from '#lib/server/export-plan.ts';
import { isUuid } from '#lib/server/report.ts';

/** So viele Einträge der Nacharbeit zeigt die Seite; alle stehen in der Liste. */
const SHOWN = 25;

export async function load({ params, locals }) {
	if (!isUuid(params.id)) error(404, 'Diese Welle gibt es nicht.');
	const plan = await waveExport(params.id);
	if (!plan) error(404, 'Diese Welle gibt es nicht.');
	return {
		plan: { ...plan, leftovers: plan.leftovers.slice(0, SHOWN) },
		leftoverCount: plan.leftovers.length,
		leftoverFolders: plan.leftovers.filter((l) => l.kind === 'folder').length,
		isAdmin: isItAdmin(locals.principal)
	};
}

export const actions = {
	bibliothek: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const name = String((await request.formData()).get('library') ?? '');
		const problem = validateLibraryName(name);
		if (problem) return fail(400, { libraryError: problem, library: name.slice(0, 120) });
		const change = await saveLibraryName(name, locals.principal!.accountId);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'export.bibliothek_geaendert',
			before: { library: change.before },
			after: { library: change.after }
		});
		return { message: 'Der Name der Bibliothek ist gespeichert.' };
	}
};
