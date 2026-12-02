import { redirect } from '@sveltejs/kit';

export function load({ locals, url }) {
	if (!locals.principal) redirect(303, `/anmelden?ziel=${encodeURIComponent(url.pathname)}`);
	if (locals.principal.areas.length === 0) redirect(303, '/kein-zugriff');
	return {
		user: { displayName: locals.principal.displayName },
		areas: locals.principal.areas,
		theme: locals.theme
	};
}
