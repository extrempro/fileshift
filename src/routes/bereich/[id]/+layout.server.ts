import { error } from '@sveltejs/kit';
import { areaChecklist, releaseState } from '#lib/server/area-release.ts';
import { getArea } from '#lib/server/areas.ts';
import { areaRole } from '#lib/server/auth/access.ts';
import { loadHelpTexts } from '#lib/server/help-texts.ts';
import { isUuid } from '#lib/server/report.ts';
import { moveOfArea } from '#lib/server/move.ts';
import { cleanupPossible } from '#lib/server/baseline.ts';
import { myAreas } from '#lib/server/my-areas.ts';

export async function load({ params, locals }) {
	const role = areaRole(locals.principal, params.id);
	if (!isUuid(params.id) || !role) error(403, 'Kein Zugriff auf diesen Bereich.');
	const area = await getArea(params.id);
	if (!area) error(404, 'Bereich nicht gefunden.');
	const [state, move, checklist, help, cleanup] = await Promise.all([
		releaseState(params.id),
		moveOfArea(params.id),
		areaChecklist(params.id),
		loadHelpTexts(),
		cleanupPossible(params.id)
	]);
	// Wer mehrere Bereiche hat, sieht sie als Reiter: Stand je Bereich, dieser hier frisch
	const memberships = locals.principal?.areas ?? [];
	const mine =
		memberships.length > 1
			? await myAreas(memberships, {
					areaId: params.id,
					steps: checklist.steps.map((c) => c.ok)
				})
			: [];
	return {
		mine,
		/** Frist, Tag des Umzugs und Stand des Umzugs */
		move,

		help,
		/** Räumt die IT am Ziel auf, was seit der ersten Kopie gelöscht oder umbenannt wird? */
		cleanup,
		// Stand der Schritte für die Schrittleiste und „Als Nächstes“
		steps: checklist.steps.map((c) => ({ nr: c.nr, ok: c.ok, detail: c.detail, todo: c.todo })),
		ready: checklist.ready,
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
