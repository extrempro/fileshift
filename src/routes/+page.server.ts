import { redirect } from '@sveltejs/kit';
import { homePath } from '#lib/server/auth/access.ts';

export function load({ locals }) {
	if (locals.principal) redirect(303, homePath(locals.principal));
	return {};
}
