import { error } from '@sveltejs/kit';
import { canSeeIt } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { migrationCsv, waveExport } from '#lib/server/export-plan.ts';
import { isUuid } from '#lib/server/report.ts';

const fileName = (wave: string, kind: string) =>
	`${kind}-${wave.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60)}.csv`;

/** Datei für den Massen-Upload in Migration Manager; gesperrt, solange etwas offen ist. */
export async function GET({ params, locals }) {
	if (!canSeeIt(locals.principal)) error(403, 'Kein Zugriff.');
	if (!isUuid(params.id)) error(404, 'Diese Welle gibt es nicht.');
	const plan = await waveExport(params.id);
	if (!plan) error(404, 'Diese Welle gibt es nicht.');
	if (!plan.ready) error(409, 'Der Export ist gesperrt, solange Zeilen nicht bereit sind.');
	await audit({
		accountId: locals.principal!.accountId,
		action: 'welle.export',
		objectType: 'wave',
		objectId: plan.wave.id,
		after: { rows: plan.rows.length, library: plan.library }
	});
	return new Response(migrationCsv(plan), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName(plan.wave.name, 'migration-manager'))}`,
			'Cache-Control': 'no-store'
		}
	});
}
