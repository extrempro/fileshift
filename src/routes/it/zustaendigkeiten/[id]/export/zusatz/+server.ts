import { error } from '@sveltejs/kit';
import { deltaCsv } from '#lib/export-diff.ts';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { isForeignNavigation } from '#lib/server/request-guard.ts';
import { audit } from '#lib/server/audit.ts';
import {
	exportChanges,
	exportCount,
	exportFileName,
	rememberExport,
	snapshotRowsOf
} from '#lib/server/export-diff.ts';
import { areaExport } from '#lib/server/export-plan.ts';
import { extendBaseline } from '#lib/server/baseline.ts';
import { isUuid } from '#lib/server/report.ts';

/**
 * Zusatzliste für Migration Manager: nur die Zeilen, die seit dem letzten Export neu sind oder ein
 * anderes Ziel haben. Danach gilt der Stand von heute als exportiert.
 */
export async function GET({ params, locals, url, request }) {
	// Der Download hält fest, was exportiert wurde: nur IT-Verwaltung, nur aus der Anwendung heraus
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	if (
		isForeignNavigation(
			request.headers.get('sec-fetch-site'),
			request.headers.get('referer'),
			url.origin
		)
	)
		error(403, 'Bitte lade die Liste über die Export-Seite herunter.');
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	const plan = await areaExport(params.id);
	if (!plan) error(404, 'Diesen Bereich gibt es nicht.');
	const changes = await exportChanges(params.id, plan);
	if (!changes?.snapshot) error(409, 'Es gibt noch keinen Export, mit dem sich vergleichen lässt.');
	if (!plan.ready) error(409, 'Der Export ist gesperrt, solange Zeilen nicht bereit sind.');
	if (!changes.deltaReady) error(409, 'Seit dem letzten Export ist keine Zeile neu oder geändert.');
	await audit({
		accountId: locals.principal!.accountId,
		action: 'bereich.export_zusatz',
		objectType: 'area',
		objectId: plan.area.id,
		after: {
			added: changes.diff.added.map((r) => r.source),
			changed: changes.diff.changed.map((c) => c.after.source),
			removed: changes.diff.removed.map((r) => r.source)
		}
	});
	const n = (await exportCount(plan.area.id)) + 1;
	await rememberExport(plan.area.id, snapshotRowsOf(plan), 'delta', locals.principal!.accountId);
	// Neue Zeilen kommen in die Dateiliste von der ersten Kopie
	await extendBaseline(plan.area.id);
	return new Response(deltaCsv(changes.diff), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(exportFileName(plan.area.name, n, 'delta'))}`,
			'Cache-Control': 'no-store'
		}
	});
}
