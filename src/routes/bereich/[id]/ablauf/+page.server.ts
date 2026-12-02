/** „So läuft der Umzug“: beim ersten Besuch gezeigt, danach über den Link im Kopf. */
export function load({ cookies }) {
	// Merkt sich nur, dass die Seite gesehen wurde; keine Angabe zur Person
	cookies.set('fileshift-ablauf', '1', {
		path: '/bereich',
		httpOnly: true,
		sameSite: 'lax',
		secure: true,
		maxAge: 60 * 60 * 24 * 365
	});
	return {};
}
