import { error } from '@sveltejs/kit';
import { canSeeIt } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { exportFindings, parseFilters, scanState, toCsv } from '#lib/server/report.ts';

/** Export der gefilterten Funde als CSV, z. B. die Liste für eine Abteilung. */
export async function GET({ url, locals }) {
	if (!canSeeIt(locals.principal)) error(403, 'Kein Zugriff.');
	const state = await scanState();
	if (!state.latest) error(404, 'Es gibt noch keinen Scan.');
	const filters = parseFilters(url.searchParams);
	const rows = await exportFindings(state.latest.id, filters);
	await audit({
		accountId: locals.principal!.accountId,
		action: 'pruefbericht.export',
		after: { filters, rows: rows.length }
	});
	const name = `pruefbericht-${(filters.top ?? 'alle').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60)}.csv`;
	return new Response(toCsv(rows), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
			'Cache-Control': 'no-store'
		}
	});
}
