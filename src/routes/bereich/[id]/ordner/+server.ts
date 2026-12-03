import { error, json } from '@sveltejs/kit';
import { canWorkInArea } from '#lib/server/auth/access.ts';
import { isUuid } from '#lib/server/report.ts';
import { areaSubfolders } from '#lib/server/setup.ts';

/** Unterordner eines Ordners des Bereichs, zum Aufklappen in Schritt 1. Nur für Zuständige des Bereichs. */
export async function GET({ params, url, locals }) {
	if (!isUuid(params.id) || !canWorkInArea(locals.principal, params.id)) {
		error(403, 'Kein Zugriff auf diesen Bereich.');
	}
	const sourceId = url.searchParams.get('quelle');
	const path = url.searchParams.get('pfad') ?? '';
	if (!isUuid(sourceId) || path.length === 0 || path.length > 4000) error(400, 'Ungültige Angabe.');
	const nodes = await areaSubfolders(params.id, sourceId, path);
	if (nodes === null) error(403, 'Dieser Ordner gehört nicht zu deinem Bereich.');
	return json({ nodes }, { headers: { 'Cache-Control': 'no-store' } });
}
