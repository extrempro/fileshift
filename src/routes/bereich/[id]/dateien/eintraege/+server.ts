import { error, json } from '@sveltejs/kit';
import { AREA_RULES } from '#lib/findings.ts';
import { areaFolderItems } from '#lib/server/area-view.ts';
import { canWorkInArea } from '#lib/server/auth/access.ts';
import { isUuid } from '#lib/server/report.ts';
import { loadScanSettings } from '#lib/server/scan/config.ts';

/** Weitere Einträge eines Ordners für Schritt 2 („weitere zeigen“). Nur für den eigenen Bereich. */
export async function GET({ params, url, locals }) {
	if (!isUuid(params.id) || !canWorkInArea(locals.principal, params.id)) {
		error(403, 'Kein Zugriff auf diesen Bereich.');
	}
	const rule = url.searchParams.get('art') ?? '';
	const sourceId = url.searchParams.get('quelle');
	const folder = url.searchParams.get('ordner') ?? '';
	const offset = Number(url.searchParams.get('ab') ?? '0');
	if (!AREA_RULES[rule] || !isUuid(sourceId) || folder.length > 4000)
		error(400, 'Ungültige Angabe.');
	if (!Number.isInteger(offset) || offset < 0 || offset > 1_000_000)
		error(400, 'Ungültige Angabe.');
	// Die Grenze für den PC steht in den Einstellungen; nur diese Regel braucht sie
	const localLimit = rule === 'local_path_length' ? (await loadScanSettings()).maxLocalPath : 0;
	const items = await areaFolderItems(params.id, rule, sourceId, folder, offset, localLimit);
	return json({ items }, { headers: { 'Cache-Control': 'no-store' } });
}
