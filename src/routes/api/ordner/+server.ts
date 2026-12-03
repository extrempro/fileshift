import { error, json } from '@sveltejs/kit';
import { canSeeIt } from '#lib/server/auth/access.ts';
import { isUuid } from '#lib/server/report.ts';
import { treeChildren } from '#lib/server/setup.ts';

/** Unterordner eines Ordners für den Baum auf „Bereiche einrichten“. Nur für die IT. */
export async function GET({ url, locals }) {
	if (!canSeeIt(locals.principal)) error(403, 'Kein Zugriff.');
	const sourceId = url.searchParams.get('quelle');
	const path = url.searchParams.get('pfad') ?? '';
	if (!isUuid(sourceId) || path.length === 0 || path.length > 4000) error(400, 'Ungültige Angabe.');
	const nodes = await treeChildren(sourceId, path);
	return json({ nodes: nodes ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
}
