import { error, redirect } from '@sveltejs/kit';
import { canSeeIt, isItAdmin } from '#lib/server/auth/access.ts';
import { unmappedTopFolders } from '#lib/server/mappings.ts';
import { openRequestCount } from '#lib/server/requests.ts';

export async function load({ locals, url, cookies }) {
	if (!locals.principal) redirect(303, `/anmelden?ziel=${encodeURIComponent(url.pathname)}`);
	if (!canSeeIt(locals.principal)) error(403, 'Kein Zugriff auf die IT-Ansichten.');
	const [openRequests, unmapped] = await Promise.all([openRequestCount(), unmappedTopFolders()]);
	return {
		user: { displayName: locals.principal.displayName },
		isAdmin: isItAdmin(locals.principal),
		// Zähler im Menü: wo wartet etwas?
		openRequests,
		openFolders: unmapped.length,
		theme: locals.theme,
		// Menü eingeklappt? Reine Anzeige-Vorliebe, vom Browser gesetzt (siehe +layout.svelte)
		menuCollapsed: cookies.get('fileshift-menue') === 'zu'
	};
}
