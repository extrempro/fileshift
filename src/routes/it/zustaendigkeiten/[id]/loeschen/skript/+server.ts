import { error } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { purgeView } from '#lib/server/purge.ts';
import { isUuid } from '#lib/server/report.ts';

/** Das festgehaltene Löschskript für die NAS. Es enthält Pfade und einen Gruppennamen: nur für die IT-Verwaltung. */
export async function GET({ params, locals }) {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	const view = await purgeView(params.id);
	if (!view?.kept) error(409, 'Für diesen Bereich gibt es noch kein Löschskript.');
	await audit({
		accountId: locals.principal!.accountId,
		action: 'bereich.loeschen_skript_geladen',
		objectType: 'area',
		objectId: params.id,
		after: { token: view.kept.token, sha256: view.kept.hash }
	});
	return new Response(view.kept.script, {
		headers: {
			'Content-Type': 'text/x-shellscript; charset=utf-8',
			'Content-Disposition': `attachment; filename="fileshift-loeschen-${view.kept.token}.sh"`,
			'Cache-Control': 'no-store'
		}
	});
}
