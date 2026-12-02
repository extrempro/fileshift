import { error, redirect } from '@sveltejs/kit';
import { canSeeIt, isItAdmin } from '#lib/server/auth/access.ts';

export function load({ locals, url }) {
	if (!locals.principal) redirect(303, `/anmelden?ziel=${encodeURIComponent(url.pathname)}`);
	if (!canSeeIt(locals.principal)) error(403, 'Kein Zugriff auf die IT-Ansichten.');
	return {
		user: { displayName: locals.principal.displayName },
		isAdmin: isItAdmin(locals.principal),
		theme: locals.theme
	};
}
