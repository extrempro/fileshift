import { error } from '@sveltejs/kit';
import { deltaCsv } from '#lib/export-diff.ts';
import { canSeeIt } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { exportChanges, rememberExport, snapshotRowsOf } from '#lib/server/export-diff.ts';
import { areaExport } from '#lib/server/export-plan.ts';
import { isUuid } from '#lib/server/report.ts';

const fileName = (area: string) =>
	`migration-manager-zusatz-${area.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60)}.csv`;

/**
 * Zusatzliste für Migration Manager: nur die Zeilen, die seit dem letzten Export neu sind oder ein
 * anderes Ziel haben. Danach gilt der Stand von heute als exportiert.
 */
export async function GET({ params, locals }) {
	if (!canSeeIt(locals.principal)) error(403, 'Kein Zugriff.');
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
	await rememberExport(plan.area.id, snapshotRowsOf(plan), 'delta', locals.principal!.accountId);
	return new Response(deltaCsv(changes.diff), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName(plan.area.name))}`,
			'Cache-Control': 'no-store'
		}
	});
}
