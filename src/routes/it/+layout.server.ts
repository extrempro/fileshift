import { error, redirect } from '@sveltejs/kit';
import { canSeeIt, isItAdmin } from '#lib/server/auth/access.ts';
import { openRequestCount } from '#lib/server/requests.ts';

export async function load({ locals, url }) {
	if (!locals.principal) redirect(303, `/anmelden?ziel=${encodeURIComponent(url.pathname)}`);
	if (!canSeeIt(locals.principal)) error(403, 'Kein Zugriff auf die IT-Ansichten.');
	return {
		user: { displayName: locals.principal.displayName },
		isAdmin: isItAdmin(locals.principal),
		openRequests: await openRequestCount(),
		theme: locals.theme
	};
}
