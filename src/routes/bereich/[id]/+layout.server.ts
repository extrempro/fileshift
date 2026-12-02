import { error } from '@sveltejs/kit';
import { releaseState } from '#lib/server/area-release.ts';
import { getArea } from '#lib/server/areas.ts';
import { areaRole } from '#lib/server/auth/access.ts';
import { isUuid } from '#lib/server/report.ts';

export async function load({ params, locals }) {
	const role = areaRole(locals.principal, params.id);
	if (!isUuid(params.id) || !role) error(403, 'Kein Zugriff auf diesen Bereich.');
	const area = await getArea(params.id);
	if (!area) error(404, 'Bereich nicht gefunden.');
	const state = await releaseState(params.id);
	return {
		locked: state.locked,
		released: state.released,
		area: {
			id: area.id,
			name: area.name,
			shared: area.shared,
			// Namen der Zuständigen: Die Beteiligten sollen wissen, wer mitentscheidet
			people: area.people.map((p) => ({ displayName: p.displayName, role: p.role }))
		},
		role
	};
}
