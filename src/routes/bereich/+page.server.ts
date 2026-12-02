import { redirect } from '@sveltejs/kit';

/** Mit nur einem Bereich geht es direkt hinein. */
export function load({ locals }) {
	const areas = locals.principal?.areas ?? [];
	if (areas.length === 1) redirect(303, `/bereich/${areas[0].areaId}`);
	return {};
}
