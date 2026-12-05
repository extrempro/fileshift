import { redirect } from '@sveltejs/kit';
import { byUrgency } from '#lib/my-areas.ts';
import { myAreas } from '#lib/server/my-areas.ts';

/** Mit nur einem Bereich geht es direkt hinein; sonst die Übersicht mit dem Stand je Bereich. */
export async function load({ locals }) {
	const areas = locals.principal?.areas ?? [];
	if (areas.length === 1) redirect(303, `/bereich/${areas[0].areaId}`);
	return { mine: byUrgency(await myAreas(areas)) };
}
