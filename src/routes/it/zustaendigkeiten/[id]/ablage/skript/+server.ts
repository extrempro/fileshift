import { error } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import { moveState, scriptHash } from '#lib/server/share-move.ts';

/** Das festgehaltene Skript für die NAS. Es enthält Pfade und Kontonamen: nur für die IT-Verwaltung. */
export async function GET({ params, locals }) {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	const row = await moveState(params.id);
	if (!row?.script || !row.token) error(409, 'Für diesen Bereich gibt es noch kein Skript.');
	await audit({
		accountId: locals.principal!.accountId,
		action: 'bereich.ablage_skript_geladen',
		objectType: 'area',
		objectId: params.id,
		after: { token: row.token, sha256: scriptHash(row.script) }
	});
	return new Response(row.script, {
		headers: {
			'Content-Type': 'text/x-shellscript; charset=utf-8',
			'Content-Disposition': `attachment; filename="fileshift-ablage-${row.token}.sh"`,
			'Cache-Control': 'no-store'
		}
	});
}
