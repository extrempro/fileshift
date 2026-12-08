import { areaExport } from '#lib/server/export-plan.ts';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { listAreas } from '#lib/server/areas.ts';
import { lastExports } from '#lib/server/export-diff.ts';

/** Alle Bereiche mit dem Stand ihres Exports: für eine gemeinsame Datei für Migration Manager. */
export async function load({ locals }) {
	const areas = await listAreas();
	const exported = await lastExports(areas.map((a) => a.id));
	const rows = [];
	for (const a of areas) {
		const plan = await areaExport(a.id);
		if (!plan) continue;
		rows.push({
			id: a.id,
			name: a.name,
			phase: plan.area.phase,
			folders: plan.rows.length,
			ready: plan.ready,
			/** Zuletzt exportiert; null, wenn noch nie */
			exportedAt: exported.get(a.id) ?? null,
			/** Warum der Bereich noch nicht exportiert werden kann */
			reason: plan.ready
				? ''
				: plan.rows.length === 0
					? 'kein Ordner zieht um'
					: (plan.storageProblem ?? plan.rows.find((r) => r.problems.length > 0)?.problems[0] ?? '')
		});
	}
	return { rows, isAdmin: isItAdmin(locals.principal) };
}
