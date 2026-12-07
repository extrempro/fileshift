import { introFacts } from '#lib/server/intro.ts';

/** „So läuft der Umzug“: beim ersten Besuch gezeigt, danach über den Link im Kopf. */
export async function load({ cookies, params, parent }) {
	// Merkt sich nur, dass die Seite gesehen wurde; keine Angabe zur Person
	cookies.set('fileshift-ablauf', '1', {
		path: '/bereich',
		httpOnly: true,
		sameSite: 'lax',
		secure: true,
		maxAge: 60 * 60 * 24 * 365
	});
	// Erst wenn das Layout die Rechte geprüft hat (areaRole), wird etwas abgefragt
	await parent();
	return { facts: await introFacts(params.id) };
}
