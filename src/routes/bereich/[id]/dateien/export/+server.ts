import { error } from '@sveltejs/kit';
import { isAreaRule, isSpecialRule } from '#lib/findings.ts';
import { areaFindingsCsv } from '#lib/server/area-view.ts';
import { canWorkInArea } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';

/** Liste der offenen Funde des eigenen Bereichs als CSV. */
export async function GET({ params, url, locals }) {
	if (!isUuid(params.id) || !canWorkInArea(locals.principal, params.id)) {
		error(403, 'Kein Zugriff auf diesen Bereich.');
	}
	const rule = url.searchParams.get('art');
	if (rule !== null && !isAreaRule(rule) && !isSpecialRule(rule)) error(400, 'Unbekannte Art.');
	const { rows, csv } = await areaFindingsCsv(params.id, rule);
	await audit({
		accountId: locals.principal!.accountId,
		action: 'bereich.liste_exportiert',
		objectType: 'area',
		objectId: params.id,
		after: { rule, rows }
	});
	const name = `dateien${rule ? `-${rule.replaceAll('_', '-')}` : ''}.csv`;
	return new Response(csv, {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${name}"`,
			'Cache-Control': 'no-store'
		}
	});
}
