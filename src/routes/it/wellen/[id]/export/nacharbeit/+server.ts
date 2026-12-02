import { error } from '@sveltejs/kit';
import { canSeeIt } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { leftoversCsv, waveExport } from '#lib/server/export-plan.ts';
import { isUuid } from '#lib/server/report.ts';

/** Liste: Was Migration Manager mitkopiert, obwohl es nicht an dieses Ziel gehört. */
export async function GET({ params, locals }) {
	if (!canSeeIt(locals.principal)) error(403, 'Kein Zugriff.');
	if (!isUuid(params.id)) error(404, 'Diese Welle gibt es nicht.');
	const plan = await waveExport(params.id);
	if (!plan) error(404, 'Diese Welle gibt es nicht.');
	await audit({
		accountId: locals.principal!.accountId,
		action: 'welle.nacharbeit_export',
		objectType: 'wave',
		objectId: plan.wave.id,
		after: { rows: plan.leftovers.length }
	});
	const name = `nacharbeit-${plan.wave.name.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60)}.csv`;
	return new Response(leftoversCsv(plan), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
			'Cache-Control': 'no-store'
		}
	});
}
